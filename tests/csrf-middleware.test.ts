import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import { after, before, describe, it } from 'node:test';
import {
  createCsrfMiddleware,
  CSRF_COOKIE_NAME,
} from '../src/server/middleware/csrf-middleware';

describe('CSRF middleware', () => {
  const app = express();
  app.use('/api', createCsrfMiddleware());
  app.post('/api/auth/login', (_req, res) => res.json({ ok: true }));

  const server = createServer(app);
  let baseUrl: string;

  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('creates a CSRF cookie and accepts its matching header on mutating requests', async () => {
    const tokenResponse = await fetch(`${baseUrl}/api/csrf-token`);
    assert.equal(tokenResponse.status, 200);

    const { csrfToken } = (await tokenResponse.json()) as { csrfToken: string };
    const setCookie = tokenResponse.headers.get('set-cookie');
    assert.ok(csrfToken);
    assert.ok(setCookie?.startsWith(`${CSRF_COOKIE_NAME}=${csrfToken};`));

    const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        Cookie: `${CSRF_COOKIE_NAME}=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
    });
    assert.equal(loginResponse.status, 200);
  });

  it('rejects mutating requests without a CSRF cookie and matching header', async () => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': 'arbitrary-token' },
    });

    assert.equal(response.status, 403);
    const body = (await response.json()) as { code: string };
    assert.equal(body.code, 'CSRF_FORBIDDEN');
  });
});
