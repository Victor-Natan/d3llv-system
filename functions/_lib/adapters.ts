import { DeleteObjectsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { neon } from '@neondatabase/serverless';
import type { NewOrder, OrderDependencies } from './pedidos';

export interface OrderEnvironment {
  DATABASE_URL?: string;
  NEON_STORAGE_ENDPOINT?: string;
  NEON_STORAGE_REGION?: string;
  NEON_STORAGE_BUCKET?: string;
  NEON_STORAGE_ACCESS_KEY_ID?: string;
  NEON_STORAGE_SECRET_ACCESS_KEY?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  RESEND_TO_EMAILS?: string;
  RATE_LIMIT_HMAC_SECRET?: string;
}

interface OrderConfig {
  DATABASE_URL: string;
  NEON_STORAGE_ENDPOINT: string;
  NEON_STORAGE_REGION: string;
  NEON_STORAGE_BUCKET: string;
  NEON_STORAGE_ACCESS_KEY_ID: string;
  NEON_STORAGE_SECRET_ACCESS_KEY: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  RESEND_TO_EMAILS?: string;
  RATE_LIMIT_HMAC_SECRET: string;
}

export function getOrderConfig(environment: OrderEnvironment): OrderConfig | null {
  const databaseUrl = readRequired(environment.DATABASE_URL);
  const storageEndpoint = readRequired(environment.NEON_STORAGE_ENDPOINT);
  const storageRegion = readRequired(environment.NEON_STORAGE_REGION);
  const storageBucket = readRequired(environment.NEON_STORAGE_BUCKET);
  const storageAccessKeyId = readRequired(environment.NEON_STORAGE_ACCESS_KEY_ID);
  const storageSecretAccessKey = readRequired(environment.NEON_STORAGE_SECRET_ACCESS_KEY);
  const rateLimitHmacSecret = readRequired(environment.RATE_LIMIT_HMAC_SECRET);

  if (
    !databaseUrl ||
    !storageEndpoint ||
    !storageRegion ||
    !storageBucket ||
    !storageAccessKeyId ||
    !storageSecretAccessKey ||
    !rateLimitHmacSecret
  ) {
    return null;
  }

  let endpoint: URL;
  try {
    endpoint = new URL(storageEndpoint);
  } catch {
    return null;
  }
  if (endpoint.protocol !== 'https:') {
    return null;
  }

  return {
    DATABASE_URL: databaseUrl,
    NEON_STORAGE_ENDPOINT: storageEndpoint,
    NEON_STORAGE_REGION: storageRegion,
    NEON_STORAGE_BUCKET: storageBucket,
    NEON_STORAGE_ACCESS_KEY_ID: storageAccessKeyId,
    NEON_STORAGE_SECRET_ACCESS_KEY: storageSecretAccessKey,
    RESEND_API_KEY: readRequired(environment.RESEND_API_KEY) ?? undefined,
    RESEND_FROM_EMAIL: readRequired(environment.RESEND_FROM_EMAIL) ?? undefined,
    RESEND_TO_EMAILS: readRequired(environment.RESEND_TO_EMAILS) ?? undefined,
    RATE_LIMIT_HMAC_SECRET: rateLimitHmacSecret,
  };
}

export function createOrderDependencies(config: OrderConfig): OrderDependencies {
  const sql = neon(config.DATABASE_URL);
  const storage = new S3Client({
    region: config.NEON_STORAGE_REGION,
    endpoint: config.NEON_STORAGE_ENDPOINT,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.NEON_STORAGE_ACCESS_KEY_ID,
      secretAccessKey: config.NEON_STORAGE_SECRET_ACCESS_KEY,
    },
  });

  return {
    async checkRateLimit(clientIp) {
      const clientHash = await hashClientIp(clientIp, config.RATE_LIMIT_HMAC_SECRET);

      await sql`
        DELETE FROM pedido_rate_limits
        WHERE window_started_at < NOW() - INTERVAL '24 hours'
      `;

      const rows = await sql`
        INSERT INTO pedido_rate_limits (client_hash, window_started_at, request_count)
        VALUES (${clientHash}, NOW(), 1)
        ON CONFLICT (client_hash) DO UPDATE
        SET
          window_started_at = CASE
            WHEN pedido_rate_limits.window_started_at <= NOW() - INTERVAL '1 hour'
            THEN NOW()
            ELSE pedido_rate_limits.window_started_at
          END,
          request_count = CASE
            WHEN pedido_rate_limits.window_started_at <= NOW() - INTERVAL '1 hour'
            THEN 1
            ELSE pedido_rate_limits.request_count + 1
          END
        WHERE
          pedido_rate_limits.window_started_at <= NOW() - INTERVAL '1 hour'
          OR pedido_rate_limits.request_count < 5
        RETURNING request_count
      `;
      return rows.length === 1;
    },

    async uploadPhoto(objectKey, photo) {
      await storage.send(
        new PutObjectCommand({
          Bucket: config.NEON_STORAGE_BUCKET,
          Key: objectKey,
          Body: photo.bytes,
          ContentLength: photo.sizeBytes,
          ContentType: photo.contentType,
          CacheControl: 'private, no-store',
        }),
      );
    },

    async deletePhotos(objectKeys) {
      if (objectKeys.length === 0) {
        return;
      }
      const result = await storage.send(
        new DeleteObjectsCommand({
          Bucket: config.NEON_STORAGE_BUCKET,
          Delete: {
            Objects: objectKeys.map((Key) => ({ Key })),
            Quiet: true,
          },
        }),
      );
      if (result.Errors?.length) {
        throw new Error(`Failed to delete ${result.Errors.length} objects.`);
      }
    },

    async saveOrder(order) {
      const statements = [
        sql`
          INSERT INTO pedidos (
            id, nome, contato, tipo_cor, cor, tipo_medida, medida_cm,
            prazo, descricao, consentimento_em, status
          ) VALUES (
            ${order.id}, ${order.name}, ${order.contact}, ${order.colorType},
            ${order.color}, ${order.dimensionType}, ${order.dimensionCm},
            ${order.deadline}, ${order.description}, ${order.privacyConsentAt},
            ${order.status}
          )
        `,
        ...order.photos.map(
          (photo) => sql`
          INSERT INTO pedido_fotos (pedido_id, object_key, content_type, tamanho_bytes)
          VALUES (${order.id}, ${photo.objectKey}, ${photo.contentType}, ${photo.sizeBytes})
        `,
        ),
      ];
      await sql.transaction(statements);
    },

    async sendNotification(order) {
      if (!config.RESEND_API_KEY || !config.RESEND_FROM_EMAIL) {
        throw new Error('Resend is not configured.');
      }

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: config.RESEND_FROM_EMAIL,
          to: getNotificationRecipients(config.RESEND_TO_EMAILS),
          subject: `Novo pedido ${order.id.slice(0, 8)} — D3llv`,
          text: createNotificationText(order),
        }),
      });
      if (!response.ok) {
        throw new Error(`Resend returned HTTP ${response.status}.`);
      }
    },

    createId: () => crypto.randomUUID(),

    logFailure(kind, orderId, error) {
      console.error(
        JSON.stringify({
          event: 'pedido_api_failure',
          kind,
          orderId,
          errorType: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
    },
  };
}

async function hashClientIp(clientIp: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(clientIp));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}

function readRequired(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function getNotificationRecipients(configuredRecipients?: string): string[] {
  if (configuredRecipients === undefined) {
    return ['victornatan280@gmail.com', 'gabi.reck@icloud.com'];
  }

  const recipients = configuredRecipients
    .split(',')
    .map((recipient) => recipient.trim())
    .filter(Boolean);
  if (recipients.length === 0) {
    throw new Error('Resend recipients are not configured.');
  }
  return recipients;
}

function createNotificationText(order: NewOrder): string {
  const color = order.colorType === 'unica' ? `Cor única: ${order.color}` : 'Colorido';
  const photos = order.photos.map((photo, index) => `${index + 1}. ${photo.objectKey}`).join('\n');

  return [
    'Um novo pedido de impressão 3D foi recebido.',
    '',
    `Pedido: ${order.id}`,
    `Nome: ${order.name}`,
    `Contato: ${order.contact}`,
    color,
    `Medida: ${order.dimensionType}, ${order.dimensionCm} cm`,
    `Prazo desejado: ${order.deadline}`,
    `Descrição: ${order.description ?? 'Não informada'}`,
    '',
    'Fotos (chaves privadas no Neon Object Storage):',
    photos,
  ].join('\n');
}
