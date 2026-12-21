import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ApiRequestError,
  getUserFriendlyErrorMessage,
  apiRequest,
  setCsrfToken,
} from '../src/shared/api/http-client';

test('API endpoint errors are translated into a helpful public message', () => {
  const message = getUserFriendlyErrorMessage(
    new ApiRequestError(404, 'NOT_FOUND', 'Point de terminaison introuvable.'),
  );

  assert.match(message, /informations demandées ne sont pas disponibles/);
  assert.doesNotMatch(message, /terminaison/i);
});

test('unexpected server and network errors do not expose technical details', () => {
  const serverMessage = getUserFriendlyErrorMessage(
    new ApiRequestError(500, 'INTERNAL_ERROR', 'SQL connection refused'),
  );
  const networkMessage = getUserFriendlyErrorMessage(new TypeError('Failed to fetch'));

  assert.match(serverMessage, /réessayer plus tard/);
  assert.doesNotMatch(serverMessage, /SQL/i);
  assert.match(networkMessage, /Vérifiez votre connexion/);
  assert.doesNotMatch(networkMessage, /Failed to fetch/);
});

test('user-facing validation messages remain specific', () => {
  const message = getUserFriendlyErrorMessage(
    new ApiRequestError(400, 'VALIDATION_ERROR', 'Un commentaire est obligatoire.'),
  );

  assert.equal(message, 'Un commentaire est obligatoire.');
});

test('mutating API requests are not retried after transient server errors', async () => {
  const originalFetch = globalThis.fetch;
  let mutationCalls = 0;
  globalThis.fetch = async (input, init) => {
    if (String(input) === '/api/csrf-token') {
      return new Response(JSON.stringify({ csrfToken: 'test-csrf-token' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    mutationCalls += 1;
    return new Response(JSON.stringify({ error: 'Unavailable', code: 'DATABASE_UNAVAILABLE' }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    });
  };
  setCsrfToken(null);

  try {
    await assert.rejects(
      () => apiRequest('/leave-requests', { method: 'POST', body: '{}', retries: 3 }),
      (error: unknown) => error instanceof ApiRequestError && error.status === 503,
    );
    assert.equal(mutationCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    setCsrfToken(null);
  }
});
