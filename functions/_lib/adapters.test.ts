import { describe, expect, it, vi } from 'vitest';
import { createOrderDependencies, getOrderConfig } from './adapters';
import type { NewOrder } from './pedidos';

describe('Cloudflare order configuration', () => {
  it('keeps order storage available when Resend is not configured', () => {
    const config = getOrderConfig({
      DATABASE_URL: 'postgresql://user:password@host/database',
      NEON_STORAGE_ENDPOINT: 'https://branch.storage.c-1.us-east-2.aws.neon.tech',
      NEON_STORAGE_REGION: 'us-east-2',
      NEON_STORAGE_BUCKET: 'd3llv-orders',
      NEON_STORAGE_ACCESS_KEY_ID: 'storage-token',
      NEON_STORAGE_SECRET_ACCESS_KEY: 'storage-secret',
      RATE_LIMIT_HMAC_SECRET: 'rate-limit-secret',
    });

    expect(config).not.toBeNull();
    expect(config?.RESEND_API_KEY).toBeUndefined();
    expect(config?.RESEND_FROM_EMAIL).toBeUndefined();
  });

  it('rejects an insecure object storage endpoint', () => {
    const config = getOrderConfig({
      DATABASE_URL: 'postgresql://user:password@host/database',
      NEON_STORAGE_ENDPOINT: 'http://storage.example',
      NEON_STORAGE_REGION: 'us-east-2',
      NEON_STORAGE_BUCKET: 'd3llv-orders',
      NEON_STORAGE_ACCESS_KEY_ID: 'storage-token',
      NEON_STORAGE_SECRET_ACCESS_KEY: 'storage-secret',
      RATE_LIMIT_HMAC_SECRET: 'rate-limit-secret',
    });

    expect(config).toBeNull();
  });

  it('allows a Resend test recipient override', async () => {
    const config = getOrderConfig({
      DATABASE_URL: 'postgresql://user:password@host/database',
      NEON_STORAGE_ENDPOINT: 'https://branch.storage.c-1.us-east-2.aws.neon.tech',
      NEON_STORAGE_REGION: 'us-east-2',
      NEON_STORAGE_BUCKET: 'd3llv-orders',
      NEON_STORAGE_ACCESS_KEY_ID: 'storage-token',
      NEON_STORAGE_SECRET_ACCESS_KEY: 'storage-secret',
      RESEND_API_KEY: 're_test_key',
      RESEND_FROM_EMAIL: 'D3llv <onboarding@resend.dev>',
      RESEND_TO_EMAILS: 'owner@example.com',
      RATE_LIMIT_HMAC_SECRET: 'rate-limit-secret',
    });
    if (!config) {
      throw new Error('Expected valid order configuration.');
    }

    let requestBody = '';
    vi.stubGlobal('fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBody = String(init?.body);
      return new Response(null, { status: 200 });
    });

    const order: NewOrder = {
      id: 'order-12345678',
      name: 'Ana Maria',
      contact: 'ana@example.com',
      colorType: 'colorido',
      color: null,
      dimensionType: 'comprimento',
      dimensionCm: 12,
      deadline: '2099-01-01',
      description: null,
      privacyConsentAt: '2026-12-27T00:00:00.000Z',
      status: 'Novo',
      photos: [],
    };

    try {
      await createOrderDependencies(config).sendNotification(order);
    } finally {
      vi.unstubAllGlobals();
    }

    expect(JSON.parse(requestBody)).toMatchObject({
      from: 'D3llv <onboarding@resend.dev>',
      to: ['owner@example.com'],
    });
  });
});
