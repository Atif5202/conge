import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logError } from './logger';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(400, 'VALIDATION_ERROR', message);
  }
}

export class AuthError extends AppError {
  constructor(message: string, code = 'UNAUTHORIZED') {
    super(401, code, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Accès refusé pour votre rôle.') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Ressource introuvable.') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, 'CONFLICT', message);
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Trop de tentatives. Veuillez patienter avant de réessayer.') {
    super(429, 'RATE_LIMITED', message);
  }
}

export function errorHandlerMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    res.status(400).json({
      error: firstIssue?.message ?? 'Données invalides.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  logError('unhandled_server_error', {
    message: err instanceof Error ? err.message : String(err),
  });
  res.status(500).json({
    error: 'Erreur interne du serveur.',
    code: 'INTERNAL_ERROR',
  });
}
