import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';
import type { MysqlConnectionConfig } from '../db/connection';
import { logWarn } from '../shared/logger';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  APP_URL: z.string().optional().default(''),
  CORS_ORIGINS: z.string().optional().default(''),
  MYSQL_HOST: z.string().trim().min(1).default('127.0.0.1'),
  MYSQL_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  MYSQL_USER: z.string().trim().min(1).default('root'),
  MYSQL_PASSWORD: z.string().default(''),
  MYSQL_DATABASE: z.string().trim().min(1).regex(/^[A-Za-z0-9_]+$/).default('conge'),
  MYSQL_TEST_DATABASE: z.string().trim().optional().default(''),
  MYSQL_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(100).default(10),
  DB_BACKUP_DIR: z.string().trim().min(1).default('./data/backups'),
  DB_BACKUP_ENABLED: z.string().optional().default('true'),
  DB_BACKUP_HOUR_UTC: z.coerce.number().int().min(0).max(23).default(3),
  DB_BACKUP_RETENTION: z.coerce.number().int().min(1).max(365).default(30),
  DEMO_MODE: z.string().optional().default('false'),
  TRIAL_ENABLED: z.string().optional().default('true'),
  TRIAL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  SESSION_SECRET: z.string().optional().default(''),
  SUPERADMIN_MATRICULE: z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9-]+$/).default('SUPERADMIN'),
  SUPERADMIN_FIRST_NAME: z.string().trim().min(1).max(80).default('Super'),
  SUPERADMIN_LAST_NAME: z.string().trim().min(1).max(80).default('Administrateur'),
  SUPERADMIN_EMAIL: z.string().trim().email().max(160).default('superadmin@conge.local'),
  SUPERADMIN_PASSWORD: z.string().max(128).default(''),
  DEFAULT_MONTHLY_ACCRUAL: z.coerce.number().min(0.5).max(10).default(2),
  LOCKOUT_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
  LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(120).default(15),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).default(120),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z.string().optional().default(''),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().trim().default('conges@organisation.local'),
});

export interface AppEnvConfig {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  appUrl: string;
  corsOrigins: string[];
  database: MysqlConnectionConfig;
  dbBackupDir: string;
  dbBackupEnabled: boolean;
  dbBackupHourUtc: number;
  dbBackupRetention: number;
  demoMode: boolean;
  trialEnabled: boolean;
  trialDays: number;
  sessionSecret: string;
  initialSuperAdmin: {
    matricule: string;
    firstName: string;
    lastName: string;
    email: string;
    password: string;
  };
  defaultMonthlyAccrual: number;
  lockoutMaxAttempts: number;
  lockoutMinutes: number;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
}

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function parseBooleanEnv(raw: string | undefined, fallback: boolean): boolean {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
}

export function loadEnvConfig(rawEnv: NodeJS.ProcessEnv = process.env): AppEnvConfig {
  const parsed = envSchema.parse(rawEnv);
  const rawSecret = parsed.SESSION_SECRET.trim();
  if (parsed.NODE_ENV === 'production' && rawSecret.length < 32) {
    throw new Error(
      'SESSION_SECRET doit être défini (32 caractères minimum) en production.',
    );
  }
  const sessionSecret = rawSecret || crypto.randomBytes(32).toString('hex');

  const origins = new Set<string>();
  const appOrigin = normalizeOrigin(parsed.APP_URL);
  if (appOrigin) {
    origins.add(appOrigin);
  }
  for (const candidate of parsed.CORS_ORIGINS.split(',')) {
    const normalized = normalizeOrigin(candidate);
    if (normalized) {
      origins.add(normalized);
    }
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    appUrl: parsed.APP_URL.trim(),
    corsOrigins: Array.from(origins),
    database: {
      host: parsed.MYSQL_HOST,
      port: parsed.MYSQL_PORT,
      user: parsed.MYSQL_USER,
      password: parsed.MYSQL_PASSWORD,
      database: parsed.MYSQL_DATABASE,
      connectionLimit: parsed.MYSQL_CONNECTION_LIMIT,
    },
    dbBackupDir: parsed.DB_BACKUP_DIR,
    dbBackupEnabled: parseBooleanEnv(parsed.DB_BACKUP_ENABLED, true),
    dbBackupHourUtc: parsed.DB_BACKUP_HOUR_UTC,
    dbBackupRetention: parsed.DB_BACKUP_RETENTION,
    demoMode: parseBooleanEnv(parsed.DEMO_MODE, false),
    trialEnabled: parseBooleanEnv(parsed.TRIAL_ENABLED, true),
    trialDays: parsed.TRIAL_DAYS,
    sessionSecret,
    initialSuperAdmin: {
      matricule: parsed.SUPERADMIN_MATRICULE.toUpperCase(),
      firstName: parsed.SUPERADMIN_FIRST_NAME,
      lastName: parsed.SUPERADMIN_LAST_NAME,
      email: parsed.SUPERADMIN_EMAIL,
      password: parsed.SUPERADMIN_PASSWORD,
    },
    defaultMonthlyAccrual: parsed.DEFAULT_MONTHLY_ACCRUAL,
    lockoutMaxAttempts: parsed.LOCKOUT_MAX_ATTEMPTS,
    lockoutMinutes: parsed.LOCKOUT_MINUTES,
    rateLimitWindowMs: parsed.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: parsed.RATE_LIMIT_MAX,
    smtpHost: parsed.SMTP_HOST.trim(),
    smtpPort: parsed.SMTP_PORT,
    smtpSecure:
      parsed.SMTP_SECURE.trim().toLowerCase() === 'true' ||
      (parsed.SMTP_SECURE.trim() === '' && parsed.SMTP_PORT === 465),
    smtpUser: parsed.SMTP_USER.trim(),
    smtpPass: parsed.SMTP_PASS,
    smtpFrom: parsed.SMTP_FROM,
  };
}
