import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const valid = { DATABASE_URL: 'postgresql://user:pw@localhost:5432/db' };

describe('parseEnv', () => {
  it('applies defaults for optional settings', () => {
    expect(parseEnv(valid)).toEqual({
      NODE_ENV: 'development',
      PORT: 4000,
      LOG_LEVEL: 'info',
      DATABASE_URL: valid.DATABASE_URL,
      WEB_ORIGIN: ['http://localhost:5173'],
    });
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
