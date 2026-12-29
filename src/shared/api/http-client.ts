export class ApiRequestError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getUserFriendlyErrorMessage(
  error: unknown,
  fallback = 'Une erreur est survenue. Veuillez réessayer.',
): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 404) {
      return 'Les informations demandées ne sont pas disponibles. Actualisez la page ou contactez votre administrateur si le problème persiste.';
    }

    switch (error.code) {
      case 'DATABASE_UNAVAILABLE':
      case 'INTERNAL_ERROR':
        return 'Nous ne pouvons pas charger ces informations pour le moment. Veuillez réessayer plus tard.';
      case 'REQUEST_TIMEOUT':
        return 'Le chargement prend trop de temps. Vérifiez votre connexion puis réessayez.';
      case 'UNAUTHORIZED':
        return 'Votre session a expiré. Veuillez vous reconnecter.';
      default:
        if (error.status === 401) {
          return 'Votre session a expiré. Veuillez vous reconnecter.';
        }
        if (error.status === 408) {
          return 'Le chargement prend trop de temps. Vérifiez votre connexion puis réessayez.';
        }
        if (error.status >= 500) {
          return 'Un problème empêche le chargement de ces informations. Veuillez réessayer plus tard.';
        }
        return error.message;
    }
  }

  if (error instanceof TypeError) {
    return 'Impossible de joindre le service. Vérifiez votre connexion puis réessayez.';
  }

  return fallback;
}

let memoryToken: string | null = null;
let memoryRememberMe = false;
let csrfToken: string | null = null;
let csrfTokenRequest: Promise<void> | null = null;
const TOKEN_KEY = 'conge_auth_token';

const SESSION_TOKEN_KEY = 'conge_session_auth_token';

export function setAuthToken(token: string | null, rememberMe = false): void {
  if (!token) {
    memoryToken = null;
    memoryRememberMe = false;
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {}
    try {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } catch {}
    return;
  }
  try {
    if (rememberMe) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    }
  } catch {
    throw new Error('Impossible de conserver la session dans ce navigateur.');
  }
  try {
    if (rememberMe) {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    try {
      if (rememberMe) {
        localStorage.removeItem(TOKEN_KEY);
      } else {
        sessionStorage.removeItem(SESSION_TOKEN_KEY);
      }
    } catch {}
    throw new Error('Impossible de remplacer la session existante dans ce navigateur.');
  }
  memoryToken = token;
  memoryRememberMe = rememberMe;
}

export function getAuthToken(): string | null {
  if (memoryToken) {
    return memoryToken;
  }
  try {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (stored) {
      memoryToken = stored;
      memoryRememberMe = true;
      return stored;
    }
  } catch {}
  try {
    const sessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (sessionToken) {
      memoryToken = sessionToken;
      memoryRememberMe = false;
      return sessionToken;
    }
  } catch {}
  return null;
}

export function isRememberMeEnabled(): boolean {
  if (memoryToken) {
    return memoryRememberMe;
  }
  try {
    return localStorage.getItem(TOKEN_KEY) !== null;
  } catch {
    return false;
  }
}

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

export async function loadCsrfToken(): Promise<void> {
  if (!csrfTokenRequest) {
    csrfTokenRequest = (async () => {
      try {
        const res = await fetch('/api/csrf-token', {
          credentials: 'include',
        });
        if (res.ok) {
          const data = (await res.json()) as { csrfToken?: string };
          const token = data.csrfToken || res.headers.get('x-csrf-token');
          if (token) {
            setCsrfToken(token);
          }
        }
      } catch {
        // The API request will surface a useful error if the token cannot be loaded.
      }
    })().finally(() => {
      csrfTokenRequest = null;
    });
  }
  await csrfTokenRequest;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === 'AbortError'
    : error instanceof Error && error.name === 'AbortError';
}

export interface ApiRequestOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
}

const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

function isRetryableError(error: unknown): boolean {
  if (error instanceof ApiRequestError) {
    return RETRYABLE_STATUS_CODES.has(error.status);
  }
  if (error instanceof TypeError) {
    // Network error (e.g. DNS failure, connection refused).
    return true;
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return false;
  }
  return false;
}

export async function apiRequest<T>(path: string, init: ApiRequestOptions = {}): Promise<T> {
  const { timeoutMs = 15_000, signal: callerSignal, retries = 3, ...fetchInit } = init;
  const headers = new Headers(fetchInit.headers);
  const method = String(fetchInit.method ?? 'GET').toUpperCase();
  const canRetry = ['GET', 'HEAD', 'OPTIONS'].includes(method);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  // Ajoute le jeton CSRF sur les requêtes mutatives.
  const isMutating = /^(POST|PATCH|PUT|DELETE)$/i.test(String(fetchInit.method ?? 'GET'));
  if (isMutating && !csrfToken) {
    await loadCsrfToken();
  }
  if (isMutating && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }
  if (typeof fetchInit.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let timedOut = false;

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const attemptController = new AbortController();
    const onCallerAbortAttempt = () => {
      attemptController.abort(callerSignal?.reason);
    };

    if (callerSignal) {
      if (callerSignal.aborted) {
        attemptController.abort(callerSignal.reason);
      } else {
        callerSignal.addEventListener('abort', onCallerAbortAttempt, { once: true });
      }
    }

    const attemptTimeoutHandle =
      timeoutMs > 0
        ? globalThis.setTimeout(() => {
            timedOut = true;
            attemptController.abort();
          }, timeoutMs)
        : null;

    let response: Response;
    try {
      response = await fetch(`/api${path}`, {
        ...fetchInit,
        headers,
        credentials: 'include',
        signal: attemptController.signal,
      });
    } catch (error) {
      if (attemptTimeoutHandle !== null) {
        globalThis.clearTimeout(attemptTimeoutHandle);
      }
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbortAttempt);
      }
      if (timedOut) {
        throw new ApiRequestError(408, 'REQUEST_TIMEOUT', 'Délai d’attente dépassé. Veuillez réessayer.');
      }
      lastError = error;
      if (!canRetry || !isRetryableError(error) || attempt === retries) {
        throw error;
      }
      // Attente exponentielle avant le prochain essai.
      await new Promise((resolve) => setTimeout(resolve, Math.min(1000 * 2 ** attempt, 5000)));
      continue;
    } finally {
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbortAttempt);
      }
    }

    if (attemptTimeoutHandle !== null) {
      globalThis.clearTimeout(attemptTimeoutHandle);
    }

    if (!response.ok) {
      const record = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      const message =
        typeof record.error === 'string' ? record.error : `Erreur HTTP ${response.status}`;
      const code = typeof record.code === 'string' ? record.code : 'REQUEST_FAILED';
      lastError = new ApiRequestError(response.status, code, message);

      if (response.status === 401) {
        setAuthToken(null);
        throw lastError;
      }

      if (response.status === 403 && code === 'CSRF_FORBIDDEN' && attempt < retries) {
        await loadCsrfToken();
        if (csrfToken) {
          headers.set('X-CSRF-Token', csrfToken);
        }
        continue;
      }

      if (!canRetry || !RETRYABLE_STATUS_CODES.has(response.status) || attempt === retries) {
        throw lastError;
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(1000 * 2 ** attempt, 5000)));
      continue;
    }

    // Succès.
    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get('content-type') ?? '';
    let payload: unknown = null;
    if (contentType.includes('application/json')) {
      payload = await response.json();
    }
    return payload as T;
  }

  throw lastError ?? new ApiRequestError(500, 'REQUEST_FAILED', 'Échec de la requête après plusieurs tentatives.');
}
