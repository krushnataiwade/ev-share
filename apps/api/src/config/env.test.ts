import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const valid = {
  DATABASE_URL: 'postgresql://user:pw@localhost:5432/db',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
};

describe('parseEnv', () => {
  it('applies defaults for optional settings', () => {
    expect(parseEnv(valid)).toEqual({
      NODE_ENV: 'development',
      PORT: 4000,
      LOG_LEVEL: 'info',
      DATABASE_URL: valid.DATABASE_URL,
      WEB_ORIGIN: ['http://localhost:5173'],
      JWT_ACCESS_SECRET: valid.JWT_ACCESS_SECRET,
      ACCESS_TOKEN_TTL_MINUTES: 15,
      REFRESH_TOKEN_TTL_DAYS: 30,
      BCRYPT_COST: 12,
      COOKIE_SAME_SITE: 'lax',
      UPLOAD_DIR: 'uploads',
      GEOCODER_USER_AGENT: 'EVShare/0.1 (development build)',
      GEOCODER_URL: 'https://nominatim.openstreetmap.org',
      TRUST_PROXY: 0,
      RATE_LIMIT_ENABLED: true,
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
    });
  });

  it('treats a blank Gemini key as not set and rejects a too-short one', () => {
    expect(parseEnv({ ...valid, GEMINI_API_KEY: '' }).GEMINI_API_KEY).toBeUndefined();
    expect(() => parseEnv({ ...valid, GEMINI_API_KEY: 'short' })).toThrow(/GEMINI_API_KEY/);
  });

  it('requires a JWT secret of at least 32 characters', () => {
    expect(() => parseEnv({ ...valid, JWT_ACCESS_SECRET: undefined })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => parseEnv({ ...valid, JWT_ACCESS_SECRET: 'short' })).toThrow(/at least 32/);
  });

  it('refuses weak bcrypt cost or disabled rate limiting in production', () => {
    const production = { ...valid, NODE_ENV: 'production' };
    expect(() => parseEnv({ ...production, BCRYPT_COST: '4' })).toThrow(/BCRYPT_COST/);
    expect(() => parseEnv({ ...production, RATE_LIMIT_ENABLED: 'false' })).toThrow(
      /RATE_LIMIT_ENABLED/,
    );
    expect(parseEnv({ ...valid, BCRYPT_COST: '4', RATE_LIMIT_ENABLED: 'false' }).BCRYPT_COST).toBe(
      4,
    );
  });

  it('requires photo storage in production', () => {
    const production = {
      ...valid,
      NODE_ENV: 'production',
      GEOCODER_USER_AGENT: 'EVShare/1.0 (https://evshare.example)',
    };
    expect(() => parseEnv(production)).toThrow(/BLOB_READ_WRITE_TOKEN/);
    expect(
      parseEnv({ ...production, BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_' + 'x'.repeat(20) })
        .NODE_ENV,
    ).toBe('production');
  });

  it('splits a comma-separated WEB_ORIGIN list', () => {
    const env = parseEnv({
      ...valid,
      WEB_ORIGIN: 'http://localhost:5173, https://evshare.example',
    });
    expect(env.WEB_ORIGIN).toEqual(['http://localhost:5173', 'https://evshare.example']);
  });

  it('refuses to start without a database URL', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-PostgreSQL database URL and an invalid port', () => {
    expect(() => parseEnv({ DATABASE_URL: 'mysql://localhost/db' })).toThrow(/postgresql/);
    expect(() => parseEnv({ ...valid, PORT: '99999' })).toThrow(/PORT/);
  });

  it('never echoes secret values in its error message', () => {
    const secret = 'postgresql://user:SUPER_SECRET@localhost:5432/db';
    let message = '';
    try {
      parseEnv({ DATABASE_URL: secret, PORT: 'not-a-number' });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain('PORT');
    expect(message).not.toContain('SUPER_SECRET');
  });
});
