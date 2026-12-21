const csrfTokens = new Map<string, { token: string; cookie: string }>();

export async function fetchWithCsrf(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  const method = String(init.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    return globalThis.fetch(input, init);
  }

  let csrf = csrfTokens.get(url.origin);
  if (!csrf) {
    const response = await globalThis.fetch(`${url.origin}/api/csrf-token`);
    const payload = (await response.json()) as { csrfToken: string };
    const setCookie = response.headers.get('set-cookie');
    const cookie = setCookie?.match(/(?:^|,\s*)conge_csrf_token=([^;,]+)/)?.[1];
    if (!response.ok || !cookie || !payload.csrfToken) {
      throw new Error('Unable to initialize the CSRF token for the test request.');
    }
    csrf = { token: payload.csrfToken, cookie: `conge_csrf_token=${cookie}` };
    csrfTokens.set(url.origin, csrf);
  }

  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  headers.set('Cookie', csrf.cookie);
  headers.set('X-CSRF-Token', csrf.token);
  return globalThis.fetch(input, { ...init, headers });
}
