import { describe, expect, it } from 'vitest';
import { getOrderConfig } from './adapters';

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
});
