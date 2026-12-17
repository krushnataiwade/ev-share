import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /api/v1/health', () => {
  it('reports the API and the real test database as up', async () => {
    const res = await request(createApp()).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: { status: 'ok', db: 'up', version: expect.stringMatching(/^\d+\.\d+\.\d+/) },
    });
  });

  it('returns 503 with a degraded status when the database is unreachable', async () => {
    const app = createApp({ pingDatabase: () => Promise.reject(new Error('connection refused')) });
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(res.body.error.details).toMatchObject({ status: 'degraded', db: 'down' });
    // The internal cause must not leak to the client.
    expect(JSON.stringify(res.body)).not.toContain('connection refused');
  });
});

describe('cross-cutting HTTP behaviour', () => {
  const app = createApp();

  it('gives every response a request id and reuses a safe incoming one', async () => {
    const generated = await request(app).get('/api/v1/health');
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    const reused = await request(app).get('/api/v1/health').set('X-Request-Id', 'client-req-12345');
    expect(reused.headers['x-request-id']).toBe('client-req-12345');

    // (Newlines can't be tested here: Node's HTTP client refuses to send them at all.)
    for (const unsafeId of ['bad id; <script>', 'x'.repeat(200)]) {
      const res = await request(app).get('/api/v1/health').set('X-Request-Id', unsafeId);
      expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it('answers unknown routes with a 404 envelope that includes the request id', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Route GET /api/v1/does-not-exist does not exist',
        requestId: res.headers['x-request-id'],
      },
    });
  });

  it('rejects malformed JSON with a 400 validation error', async () => {
    const res = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{"broken": ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('allows CORS only for the configured web origin', async () => {
    const allowed = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const blocked = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sets security headers and hides the framework', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
