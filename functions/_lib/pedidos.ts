export type ImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface ValidatedPhoto {
  bytes: Uint8Array;
  contentType: ImageMimeType;
  sizeBytes: number;
}

export interface NewOrder {
  id: string;
  name: string;
  contact: string;
  colorType: 'colorido' | 'unica';
  color: string | null;
  dimensionType: 'comprimento' | 'altura';
  dimensionCm: number;
  deadline: string;
  description: string | null;
  privacyConsentAt: string;
  status: 'Novo';
  photos: Array<{
    objectKey: string;
    contentType: ImageMimeType;
    sizeBytes: number;
  }>;
}

export interface OrderDependencies {
  checkRateLimit(clientIp: string): Promise<boolean>;
  uploadPhoto(objectKey: string, photo: ValidatedPhoto): Promise<void>;
  deletePhotos(objectKeys: string[]): Promise<void>;
  saveOrder(order: NewOrder): Promise<void>;
  sendNotification(order: NewOrder): Promise<void>;
  createId(): string;
  logFailure(
    kind: 'rate_limit' | 'storage_cleanup' | 'notification' | 'request',
    orderId: string | null,
    error: unknown,
  ): void;
}

interface ValidatedOrderInput {
  name: string;
  contact: string;
  colorType: NewOrder['colorType'];
  color: string | null;
  dimensionType: NewOrder['dimensionType'];
  dimensionCm: number;
  deadline: string;
  description: string | null;
  privacyConsentAt: string;
  photos: ValidatedPhoto[];
}

const maxPhotoBytes = 5 * 1024 * 1024;
const maxRequestBytes = 27 * 1024 * 1024;
const maxTotalPhotoBytes = 25 * 1024 * 1024;
const maxPhotos = 5;

class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function handleCreateOrder(
  request: Request,
  dependencies: OrderDependencies,
): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: { code: 'method_not_allowed', message: 'Use POST.' } }, 405, {
      Allow: 'POST',
    });
  }

  if (!request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
    return jsonResponse(
      {
        error: {
          code: 'unsupported_media_type',
          message: 'Envie o pedido como multipart/form-data.',
        },
      },
      415,
    );
  }

  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxRequestBytes) {
    return jsonResponse(
      { error: { code: 'request_too_large', message: 'O envio excede o limite permitido.' } },
      413,
    );
  }

  try {
    const allowed = await dependencies.checkRateLimit(
      request.headers.get('cf-connecting-ip')?.trim() || 'unknown',
    );
    if (!allowed) {
      return jsonResponse(
        {
          error: {
            code: 'rate_limited',
            message: 'Muitas tentativas. Tente novamente mais tarde.',
          },
        },
        429,
        { 'Retry-After': '3600' },
      );
    }
  } catch (error: unknown) {
    dependencies.logFailure('rate_limit', null, error);
    return jsonResponse(
      {
        error: { code: 'service_unavailable', message: 'Não foi possível validar o envio agora.' },
      },
      503,
    );
  }

  let orderId: string | null = null;
  const uploadedKeys: string[] = [];

  try {
    let formData: FormData;
    try {
      formData = await readFormData(request);
    } catch (error: unknown) {
      if (error instanceof RequestError) {
        throw error;
      }
      throw new RequestError(400, 'invalid_form_data', 'O formulário enviado é inválido.');
    }

    const honeypot = readText(formData, 'website', false);
    if (honeypot) {
      throw new RequestError(400, 'invalid_submission', 'Não foi possível validar o envio.');
    }

    const input = await validateOrder(formData);
    orderId = dependencies.createId();

    const photos: NewOrder['photos'] = [];
    try {
      for (const photo of input.photos) {
        const extension =
          photo.contentType === 'image/jpeg'
            ? 'jpg'
            : photo.contentType === 'image/png'
              ? 'png'
              : 'webp';
        const objectKey = `pedidos/${orderId}/${dependencies.createId()}.${extension}`;
        uploadedKeys.push(objectKey);
        await dependencies.uploadPhoto(objectKey, photo);
        photos.push({
          objectKey,
          contentType: photo.contentType,
          sizeBytes: photo.sizeBytes,
        });
      }

      const order: NewOrder = {
        id: orderId,
        ...input,
        photos,
        status: 'Novo',
      };
      await dependencies.saveOrder(order);

      try {
        await dependencies.sendNotification(order);
      } catch (error: unknown) {
        dependencies.logFailure('notification', orderId, error);
      }

      return jsonResponse({ id: orderId, status: 'Novo' }, 201);
    } catch (error: unknown) {
      if (uploadedKeys.length > 0) {
        try {
          await dependencies.deletePhotos(uploadedKeys);
        } catch (cleanupError: unknown) {
          dependencies.logFailure('storage_cleanup', orderId, cleanupError);
        }
      }
      throw error;
    }
  } catch (error: unknown) {
    if (error instanceof RequestError) {
      return jsonResponse({ error: { code: error.code, message: error.message } }, error.status);
    }

    dependencies.logFailure('request', orderId, error);
    return jsonResponse(
      {
        error: {
          code: 'order_not_saved',
          message: 'Não foi possível salvar o pedido. Tente novamente.',
        },
      },
      500,
    );
  }
}

async function readFormData(request: Request): Promise<FormData> {
  const reader = request.body?.getReader();
  if (!reader) {
    throw new RequestError(400, 'invalid_form_data', 'O formulário enviado é inválido.');
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      totalBytes += value.byteLength;
      if (totalBytes > maxRequestBytes) {
        await reader.cancel();
        throw new RequestError(413, 'request_too_large', 'O envio excede o limite permitido.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });

  return new Response(body, {
    headers: { 'Content-Type': request.headers.get('content-type') ?? '' },
  }).formData();
}

async function validateOrder(formData: FormData): Promise<ValidatedOrderInput> {
  const name = readText(formData, 'name');
  if (name.length > 160 || name.trim().split(/\s+/).filter(Boolean).length < 2) {
    throw new RequestError(400, 'invalid_name', 'Informe nome e sobrenome.');
  }

  const contact = readText(formData, 'contact');
  if (contact.length > 254 || !isValidContact(contact)) {
    throw new RequestError(400, 'invalid_contact', 'Informe um e-mail ou WhatsApp válido.');
  }

  const rawColorType = readText(formData, 'color_type');
  if (rawColorType !== 'colorido' && rawColorType !== 'unica') {
    throw new RequestError(400, 'invalid_color_type', 'Escolha uma opção de cor.');
  }

  const rawColor = readText(formData, 'color', false);
  if (rawColorType === 'unica' && (!rawColor || rawColor.length > 80)) {
    throw new RequestError(400, 'invalid_color', 'Informe a cor desejada.');
  }

  const rawDimensionType = readText(formData, 'dimension_type');
  if (rawDimensionType !== 'comprimento' && rawDimensionType !== 'altura') {
    throw new RequestError(400, 'invalid_dimension_type', 'Escolha comprimento ou altura.');
  }

  const rawDimension = readText(formData, 'dimension_cm');
  const dimensionCm = Number(rawDimension);
  if (!rawDimension || !Number.isFinite(dimensionCm) || dimensionCm <= 0) {
    throw new RequestError(400, 'invalid_dimension', 'Informe uma medida maior que zero.');
  }

  const deadline = readText(formData, 'deadline');
  if (!isFutureDate(deadline)) {
    throw new RequestError(400, 'invalid_deadline', 'Informe uma data futura válida.');
  }

  if (readText(formData, 'privacy_consent') !== 'true') {
    throw new RequestError(400, 'consent_required', 'O consentimento é obrigatório.');
  }

  const description = readText(formData, 'description', false);
  if (description.length > 1000) {
    throw new RequestError(400, 'invalid_description', 'A descrição excede o limite permitido.');
  }

  const photoEntries = formData.getAll('photos');
  if (photoEntries.length < 1 || photoEntries.length > maxPhotos) {
    throw new RequestError(400, 'invalid_photo_count', 'Envie de 1 a 5 fotos.');
  }

  const photos: ValidatedPhoto[] = [];
  let totalPhotoBytes = 0;
  for (const entry of photoEntries) {
    if (typeof entry === 'string' || entry.size === 0 || entry.size > maxPhotoBytes) {
      throw new RequestError(400, 'invalid_photo_size', 'Cada foto deve ter até 5 MB.');
    }

    totalPhotoBytes += entry.size;
    if (totalPhotoBytes > maxTotalPhotoBytes) {
      throw new RequestError(413, 'photos_too_large', 'O tamanho total das fotos excede o limite.');
    }

    const declaredType = entry.type.toLowerCase();
    if (!isImageMimeType(declaredType)) {
      throw new RequestError(400, 'invalid_photo_type', 'Use somente fotos JPG, PNG ou WEBP.');
    }

    const bytes = new Uint8Array(await entry.arrayBuffer());
    const detectedType = detectImageType(bytes);
    if (detectedType !== declaredType) {
      throw new RequestError(
        400,
        'invalid_photo_content',
        'O conteúdo de uma foto não corresponde ao formato declarado.',
      );
    }

    photos.push({
      bytes,
      contentType: detectedType,
      sizeBytes: entry.size,
    });
  }

  return {
    name,
    contact,
    colorType: rawColorType,
    color: rawColorType === 'unica' ? rawColor : null,
    dimensionType: rawDimensionType,
    dimensionCm,
    deadline,
    description: description || null,
    privacyConsentAt: new Date().toISOString(),
    photos,
  };
}

function readText(formData: FormData, name: string, required = true): string {
  const values = formData.getAll(name);
  if (values.length > 1 || (required && values.length !== 1)) {
    throw new RequestError(400, 'invalid_field', `Campo inválido: ${name}.`);
  }

  const value = values[0];
  if (value === undefined) {
    return '';
  }
  if (typeof value !== 'string') {
    throw new RequestError(400, 'invalid_field', `Campo inválido: ${name}.`);
  }
  return value.trim();
}

function isValidContact(value: string): boolean {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return true;
  }
  if (!/^\+?[\d\s().-]+$/.test(value)) {
    return false;
  }
  const digits = value.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 13;
}

function isFutureDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return false;
  }

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const dateParts = new Map(parts.map((part) => [part.type, part.value]));
  const today = `${dateParts.get('year')}-${dateParts.get('month')}-${dateParts.get('day')}`;
  return value > today;
}

function isImageMimeType(value: string): value is ImageMimeType {
  return value === 'image/jpeg' || value === 'image/png' || value === 'image/webp';
}

function detectImageType(bytes: Uint8Array): ImageMimeType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function jsonResponse(
  value: unknown,
  status: number,
  additionalHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...additionalHeaders,
    },
  });
}
