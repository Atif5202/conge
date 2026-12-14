import type { NextFunction, Request, Response } from 'express';
import { RateLimitError } from './errors';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  maxBuckets?: number;
  keyGenerator?: (req: Request) => string;
}

export function createRateLimiter(
  windowMs: number,
  maxRequests: number,
  options: RateLimiterOptions = {},
) {
  const buckets = new Map<string, Bucket>();
  const maxBuckets = options.maxBuckets ?? 10_000;
  const keyGenerator =
    options.keyGenerator ?? ((req: Request) => req.ip || req.socket.remoteAddress || 'unknown');

  const sweepExpired = (now: number) => {
    for (const [k, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(k);
      }
    }
  };

  const sweepInterval = setInterval(() => {
    sweepExpired(Date.now());
  }, Math.max(windowMs, 60_000));
  sweepInterval.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = keyGenerator(req);
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      if (buckets.size >= maxBuckets) {
        sweepExpired(now);
        if (buckets.size >= maxBuckets) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) {
            buckets.delete(oldestKey);
          }
        }
      }
      const resetAt = now + windowMs;
      buckets.set(key, { count: 1, resetAt });
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - 1)));
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
      next();
      return;
    }

    const remainingBefore = Math.max(0, maxRequests - existing.count);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(existing.resetAt / 1000)));

    if (existing.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(new RateLimitError());
      return;
    }

    existing.count += 1;
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, remainingBefore - 1)));
    next();
  };
}
