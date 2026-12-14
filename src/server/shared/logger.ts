import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

type LogLevel = 'info' | 'warn' | 'error';

function writeLog(level: LogLevel, event: string, meta?: Record<string, unknown>): void {
  if (process.env.NODE_ENV === 'test' && level === 'info') {
    return;
  }
  const entry = {
    timestampUtc: new Date().toISOString(),
    level,
    event,
    ...(meta ?? {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function logInfo(event: string, meta?: Record<string, unknown>): void {
  writeLog('info', event, meta);
}

export function logWarn(event: string, meta?: Record<string, unknown>): void {
  writeLog('warn', event, meta);
}

export function logError(event: string, meta?: Record<string, unknown>): void {
  writeLog('error', event, meta);
}

export interface RequestWithId extends Request {
  requestId?: string;
}

export function requestLoggerMiddleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
): void {
  const incomingId = req.headers['x-request-id'];
  const requestId =
    typeof incomingId === 'string' && /^[A-Za-z0-9._-]{4,64}$/.test(incomingId)
      ? incomingId
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const statusCode = res.statusCode;
    const level: LogLevel = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';
    writeLog(level, 'http_request', {
      requestId,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      statusCode,
      durationMs: Number(durationMs.toFixed(2)),
    });
  });

  next();
}
