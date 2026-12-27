import { describe, expect, it, vi } from 'vitest';
import { handleCreateOrder, type OrderDependencies } from './pedidos';

const validFields: Record<string, string> = {
  name: 'Ana Maria da Silva',
  contact: 'ana@example.com',
  color_type: 'unica',
  color: 'azul',
  dimension_type: 'comprimento',
  dimension_cm: '12.5',
  deadline: '2099-01-01',
  description: 'Peça de referência',
  privacy_consent: 'true',
  website: '',
};

const validPngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function createForm(
  overrides: Record<string, string> = {},
  files: File[] = [new File([validPngBytes], 'referencia.png', { type: 'image/png' })],
): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries({ ...validFields, ...overrides })) {
    form.append(name, value);
  }
  for (const file of files) {
    form.append('photos', file);
  }
  return form;
}

function createRequest(form: FormData): Request {
  return new Request('https://d3llv.test/api/pedidos', {
    method: 'POST',
    headers: { 'cf-connecting-ip': '203.0.113.15' },
    body: form,
  });
}

function createDependencies(overrides: Partial<OrderDependencies> = {}): OrderDependencies {
  let id = 0;
  return {
    checkRateLimit: vi.fn(async () => true),
    uploadPhoto: vi.fn(async () => undefined),
    deletePhotos: vi.fn(async () => undefined),
    saveOrder: vi.fn(async () => undefined),
    sendNotification: vi.fn(async () => undefined),
    createId: () => `id-${++id}`,
    logFailure: vi.fn(),
    ...overrides,
  };
}

describe('POST /api/pedidos', () => {
  it('uploads validated photos, saves the order as Novo, and returns 201', async () => {
    const dependencies = createDependencies();
    const response = await handleCreateOrder(createRequest(createForm()), dependencies);

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      id: 'id-1',
      status: 'Novo',
    });
    expect(dependencies.uploadPhoto).toHaveBeenCalledWith(
      'pedidos/id-1/id-2.png',
      expect.objectContaining({ contentType: 'image/png' }),
    );
    expect(dependencies.saveOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'id-1',
        status: 'Novo',
        color: 'azul',
        dimensionCm: 12.5,
      }),
    );
    expect(dependencies.sendNotification).toHaveBeenCalledOnce();
  });

  it('rejects missing consent without uploading or saving', async () => {
    const dependencies = createDependencies();
    const response = await handleCreateOrder(
      createRequest(createForm({ privacy_consent: 'false' })),
      dependencies,
    );

    expect(response.status).toBe(400);
    expect(dependencies.uploadPhoto).not.toHaveBeenCalled();
    expect(dependencies.saveOrder).not.toHaveBeenCalled();
  });

  it('rejects a deadline that is not in the future', async () => {
    const dependencies = createDependencies();
    const response = await handleCreateOrder(
      createRequest(createForm({ deadline: '2000-01-01' })),
      dependencies,
    );

    expect(response.status).toBe(400);
    expect(dependencies.saveOrder).not.toHaveBeenCalled();
  });

  it('rejects image data that does not match its declared MIME type', async () => {
    const fakePng = new File(['not a png'], 'fake.png', {
      type: 'image/png',
    });
    const dependencies = createDependencies();
    const response = await handleCreateOrder(
      createRequest(createForm({}, [fakePng])),
      dependencies,
    );

    expect(response.status).toBe(400);
    expect(dependencies.uploadPhoto).not.toHaveBeenCalled();
    expect(dependencies.saveOrder).not.toHaveBeenCalled();
  });

  it('rejects a photo larger than five megabytes', async () => {
    const oversizedPhoto = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'grande.png', {
      type: 'image/png',
    });
    const dependencies = createDependencies();
    const response = await handleCreateOrder(
      createRequest(createForm({}, [oversizedPhoto])),
      dependencies,
    );

    expect(response.status).toBe(400);
    expect(dependencies.uploadPhoto).not.toHaveBeenCalled();
  });

  it('rejects an oversized streamed body without relying on Content-Length', async () => {
    const requestInit: RequestInit & { duplex: 'half' } = {
      method: 'POST',
      headers: {
        'cf-connecting-ip': '203.0.113.15',
        'content-type': 'multipart/form-data; boundary=test',
      },
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(27 * 1024 * 1024 + 1));
          controller.close();
        },
      }),
      duplex: 'half',
    };
    const request = new Request('https://d3llv.test/api/pedidos', requestInit);
    const dependencies = createDependencies();

    expect(request.headers.get('content-length')).toBeNull();
    const response = await handleCreateOrder(request, dependencies);

    expect(response.status).toBe(413);
    expect(dependencies.uploadPhoto).not.toHaveBeenCalled();
  });

  it('rejects spammed submissions before parsing or uploading', async () => {
    const checkRateLimit = vi.fn(async () => false);
    const dependencies = createDependencies({ checkRateLimit });
    const response = await handleCreateOrder(createRequest(createForm()), dependencies);

    expect(response.status).toBe(429);
    expect(checkRateLimit).toHaveBeenCalledWith('203.0.113.15');
    expect(dependencies.uploadPhoto).not.toHaveBeenCalled();
  });

  it('keeps the saved order and returns success when notification email fails', async () => {
    const saveOrder = vi.fn(async () => undefined);
    const logFailure = vi.fn();
    const sendNotification = vi.fn(async () => {
      throw new Error('Resend unavailable');
    });
    const dependencies = createDependencies({
      saveOrder,
      sendNotification,
      logFailure,
    });
    const response = await handleCreateOrder(createRequest(createForm()), dependencies);

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      id: 'id-1',
      status: 'Novo',
    });
    expect(saveOrder).toHaveBeenCalledOnce();
    expect(sendNotification).toHaveBeenCalledOnce();
    expect(logFailure).toHaveBeenCalledWith('notification', 'id-1', expect.any(Error));
  });

  it('does not confirm an order when database persistence fails', async () => {
    const saveOrder = vi.fn(async () => {
      throw new Error('Neon unavailable');
    });
    const deletePhotos = vi.fn(async () => undefined);
    const sendNotification = vi.fn(async () => undefined);
    const dependencies = createDependencies({
      saveOrder,
      deletePhotos,
      sendNotification,
    });
    const response = await handleCreateOrder(createRequest(createForm()), dependencies);

    expect(response.status).toBe(500);
    expect(saveOrder).toHaveBeenCalledOnce();
    expect(deletePhotos).toHaveBeenCalledWith(['pedidos/id-1/id-2.png']);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it('limits uploads to five photos', async () => {
    const files = Array.from(
      { length: 6 },
      (_, index) => new File([validPngBytes], `foto-${index}.png`, { type: 'image/png' }),
    );
    const dependencies = createDependencies();
    const response = await handleCreateOrder(createRequest(createForm({}, files)), dependencies);

    expect(response.status).toBe(400);
    expect(dependencies.uploadPhoto).not.toHaveBeenCalled();
  });
});
