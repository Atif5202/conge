import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const STATE_CHANGING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

const CSRF_COOKIE_NAME = 'conge_csrf_token';
const CSRF_HEADER_NAME = 'x-csrf-token';

function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function getCookieValue(cookies: string | undefined, name: string): string | undefined {
  if (!cookies) {
    return undefined;
  }
  const match = cookies.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : undefined;
}

export function createCsrfMiddleware(options?: {
  cookieOptions?: Record<string, string>;
}) {
  const cookieOptions = {
    path: '/',
    sameSite: 'strict',
    ...options?.cookieOptions,
  };

  const cookieString = Object.entries(cookieOptions)
    .map(([key, value]) => `${key}=${value}`)
    .join('; ');

  return (req: Request, res: Response, next: NextFunction): void => {
    const isStateChanging = STATE_CHANGING_METHODS.has(req.method);
    const isTokenEndpoint =
      req.method === 'GET' && req.originalUrl.split('?')[0] === '/api/csrf-token';

    const existingCsrf = getCookieValue(req.headers.cookie, CSRF_COOKIE_NAME);

    if (isTokenEndpoint) {
      const csrfToken = existingCsrf ?? generateCsrfToken();
      res.setHeader('Set-Cookie', `${CSRF_COOKIE_NAME}=${csrfToken}; ${cookieString}`);
      res.setHeader('X-CSRF-Token', csrfToken);
      res.json({ csrfToken });
      return;
    }

    if (!isStateChanging) {
      next();
      return;
    }

    const providedToken = req.headers[CSRF_HEADER_NAME.toLowerCase()] as string | undefined;
    if (!existingCsrf || !providedToken || providedToken !== existingCsrf) {
      res.status(403).json({
        error: 'Jeton CSRF invalide ou manquant.',
        code: 'CSRF_FORBIDDEN',
      });
      return;
    }

    next();
  };
}

export { CSRF_COOKIE_NAME, CSRF_HEADER_NAME, generateCsrfToken };
