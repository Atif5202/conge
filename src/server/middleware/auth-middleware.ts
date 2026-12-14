import type { NextFunction, Request, Response } from 'express';
import { AuthError, ForbiddenError } from '../shared/errors';
import type { AuthService } from '../services/auth-service';
import type { RoleCode, UserProfile } from '../../shared/types';

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  authToken?: string;
}

export function createAuthMiddleware(authService: AuthService) {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(new AuthError('Authentification requise.'));
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      next(new AuthError('Jeton de session manquant.'));
      return;
    }

    let user: UserProfile | null;
    try {
      user = await authService.authenticateToken(token);
    } catch (error) {
      next(new AuthError('Session invalide ou expirée.'));
      return;
    }

    if (!user) {
      next(new AuthError('Session invalide ou expirée.'));
      return;
    }

    req.user = user;
    req.authToken = token;
    next();
  };
}

export function requireRole(...allowedRoles: RoleCode[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AuthError('Authentification requise.'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError('Vous n\'avez pas les droits nécessaires pour cette action.'));
      return;
    }
    next();
  };
}
