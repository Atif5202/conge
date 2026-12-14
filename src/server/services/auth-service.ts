import crypto from 'node:crypto';
import type { Database } from '../db/connection';
import type { AppEnvConfig } from '../config/env';
import { runInTransaction } from '../db/connection';
import { AuthRepository, toPublicProfile, type StoredUserRow } from '../repositories/auth-repository';
import { BalanceRepository } from '../repositories/balance-repository';
import { AdminRepository } from '../repositories/admin-repository';
import {
  AuthError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../shared/errors';
import { logError, logWarn } from '../shared/logger';
import type {
  AuthSessionResponse,
  BootstrapAdminInput,
  BootstrapStatusResponse,
  RoleCode,
  UserProfile,
} from '../../shared/types';
import type { EmailPayload } from './notification-service';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  const candidateBuffer = crypto.scryptSync(password, salt, 64);
  const originalBuffer = Buffer.from(originalHex, 'hex');
  if (candidateBuffer.length !== originalBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidateBuffer, originalBuffer);
}

function hashToken(token: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(token).digest('hex');
}

export class AuthService {
  private readonly db: Database;
  private readonly authRepo: AuthRepository;
  private readonly balanceRepo: BalanceRepository;
  private readonly adminRepo: AdminRepository;
  private readonly config: AppEnvConfig;
  private readonly emailSender?: (payload: EmailPayload) => Promise<void>;

  constructor(
    db: Database,
    config: AppEnvConfig,
    options?: { emailSender?: (payload: EmailPayload) => Promise<void> },
  ) {
    this.db = db;
    this.authRepo = new AuthRepository(db);
    this.balanceRepo = new BalanceRepository(db);
    this.adminRepo = new AdminRepository(db);
    this.config = config;
    this.emailSender = options?.emailSender;
  }

  async getBootstrapStatus(): Promise<BootstrapStatusResponse> {
    const needsBootstrap = await this.authRepo.needsBootstrap();
    const setupTokenRequired = this.config.nodeEnv === 'production';
    return {
      needsBootstrap,
      setupTokenRequired,
      setupAvailable:
        !setupTokenRequired || this.config.adminSetupToken.trim().length >= 32,
    };
  }

  async bootstrapAdministrator(
    input: BootstrapAdminInput,
  ): Promise<{ initializedCount: number; matricule: string }> {
    if (this.config.nodeEnv === 'production') {
      const expectedToken = Buffer.from(this.config.adminSetupToken);
      const providedToken = Buffer.from(input.setupToken ?? '');
      if (
        expectedToken.length < 32 ||
        expectedToken.length !== providedToken.length ||
        !crypto.timingSafeEqual(expectedToken, providedToken)
      ) {
        throw new ForbiddenError("Le jeton de première configuration est invalide.");
      }
    }

    const now = new Date().toISOString();
    const passwordHash = hashPassword(input.password);
    await runInTransaction(this.db, async () => {
      const status = await this.db
        .prepare("SELECT value FROM app_config WHERE `key` = 'bootstrap_status' FOR UPDATE")
        .get();
      const userCount = await this.db.prepare('SELECT COUNT(*) AS count FROM users').get();
      if (status?.value !== 'pending' || Number(userCount?.count ?? 0) > 0) {
        throw new ConflictError("L'espace est déjà initialisé.");
      }

      const role = await this.db.prepare("SELECT id FROM roles WHERE code = 'superadmin'").get();
      if (!role) {
        throw new Error("Le rôle super administrateur est absent. Vérifiez les migrations et les données initiales.");
      }
      const result = await this.db
        .prepare(`
          INSERT INTO users
          (matricule, first_name, last_name, email, role_id, team_id, time_zone, password_hash, is_active, created_at_utc)
          VALUES (?, ?, ?, ?, ?, NULL, 'Europe/Paris', ?, 1, ?)
        `)
        .run([
          input.matricule,
          input.firstName,
          input.lastName,
          input.email,
          Number(role.id),
          passwordHash,
          now,
        ]);
      const userId = result.lastInsertRowid;
      await this.balanceRepo.setBalanceForUser(userId, 0, now);
      await this.adminRepo.setConfigValue('bootstrap_status', 'complete', now);
      await this.adminRepo.insertAuditLog({
        actorUserId: userId,
        actorMatricule: input.matricule,
        action: 'bootstrap_initialized',
        targetType: 'user',
        targetId: String(userId),
        details: 'Création du premier compte super administrateur.',
        createdAtUtc: now,
      });
    });

    return { initializedCount: 1, matricule: input.matricule };
  }

  async createClient(
    actor: UserProfile,
    input: {
      matricule: string;
      firstName: string;
      lastName: string;
      email: string;
      role: RoleCode;
      password: string;
      teamId: number | null;
    },
  ): Promise<{ userId: number; matricule: string }> {
    // Seul un superadmin peut créer des clients
    if (actor.role !== 'superadmin') {
      throw new ForbiddenError('Seul le super administrateur peut créer des comptes clients.');
    }

    const now = new Date().toISOString();
    const passwordHash = hashPassword(input.password);

    // Vérifier que le matricule n'existe pas déjà
    const existing = await this.authRepo.findUserByMatricule(input.matricule);
    if (existing) {
      throw new ConflictError('Ce matricule est déjà utilisé.');
    }

    const result = await runInTransaction(this.db, async () => {
      const roleRow = await this.db.prepare('SELECT id FROM roles WHERE code = ?').get([input.role]);
      if (!roleRow) {
        throw new ValidationError(`Rôle inconnu : ${input.role}`);
      }

      const insertResult = await this.db
        .prepare(`INSERT INTO users (matricule, first_name, last_name, email, role_id, team_id, time_zone, password_hash, is_active, created_at_utc) VALUES (?, ?, ?, ?, ?, ?, 'Europe/Paris', ?, 1, ?)`)
        .run([input.matricule, input.firstName, input.lastName, input.email, Number(roleRow.id), input.teamId, passwordHash, now]);
      const userId = insertResult.lastInsertRowid;
      await this.balanceRepo.setBalanceForUser(userId, 0, now);
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
        action: 'client_created',
        targetType: 'user',
        targetId: String(userId),
        details: `Création du compte client ${input.matricule} (${input.role}).`,
        createdAtUtc: now,
      });
      return userId;
    });

    return { userId: Number(result), matricule: input.matricule };
  }

  async login(matricule: string, password: string): Promise<AuthSessionResponse> {
    const user = await this.authRepo.findUserByMatricule(matricule);
    if (!user || !user.isActive) {
      throw new AuthError('Matricule ou mot de passe incorrect.');
    }

    const now = new Date();
    if (user.lockedUntilUtc && new Date(user.lockedUntilUtc).getTime() > now.getTime()) {
      throw new AuthError(
        'Compte temporairement verrouillé suite à plusieurs tentatives échouées.',
        'ACCOUNT_LOCKED',
      );
    }

    if (!user.passwordHash) {
      throw new AuthError('Compte non initialisé. Veuillez finaliser l\'initialisation.', 'NOT_INITIALIZED');
    }

    const valid = verifyPassword(password, user.passwordHash);
    if (!valid) {
      const nextFailures = user.failedAttempts + 1;
      let lockedUntilUtc: string | null = null;

      if (nextFailures >= this.config.lockoutMaxAttempts) {
        lockedUntilUtc = new Date(
          now.getTime() + this.config.lockoutMinutes * 60_000,
        ).toISOString();
        await this.adminRepo.insertAuditLog({
          actorUserId: user.id,
          actorMatricule: user.matricule,
          action: 'account_locked',
          targetType: 'user',
          targetId: String(user.id),
          details: `Verrouillage après ${nextFailures} tentatives échouées.`,
          createdAtUtc: now.toISOString(),
        });
      }

      await this.authRepo.updateLoginFailure(user.id, nextFailures, lockedUntilUtc);
      if (lockedUntilUtc) {
        throw new AuthError(
          `Compte verrouillé pour ${this.config.lockoutMinutes} minutes après trop d'échecs.`,
          'ACCOUNT_LOCKED',
        );
      }
      throw new AuthError('Matricule ou mot de passe incorrect.');
    }

    await this.authRepo.resetLoginFailures(user.id);
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken, this.config.sessionSecret);
    const expiresAtUtc = new Date(now.getTime() + 24 * 60 * 60_000).toISOString();

    await this.authRepo.createSession(tokenHash, user.id, expiresAtUtc, now.toISOString());
    await this.adminRepo.insertAuditLog({
      actorUserId: user.id,
      actorMatricule: user.matricule,
      action: 'login_success',
      targetType: 'session',
      targetId: String(user.id),
      details: 'Connexion par matricule réussie.',
      createdAtUtc: now.toISOString(),
    });

    const balanceDays = await this.balanceRepo.getBalanceForUser(user.id);
    return {
      token: rawToken,
      user: toPublicProfile(user),
      balanceDays,
    };
  }

  async authenticateToken(rawToken: string): Promise<UserProfile | null> {
    const tokenHash = hashToken(rawToken, this.config.sessionSecret);
    const stored = await this.authRepo.findSessionUser(tokenHash, new Date().toISOString());
    if (!stored || !stored.isActive) {
      return null;
    }
    return toPublicProfile(stored);
  }

  async logout(rawToken: string): Promise<void> {
    const tokenHash = hashToken(rawToken, this.config.sessionSecret);
    await this.authRepo.deleteSession(tokenHash);
  }

  async getProfileWithBalance(userId: number): Promise<{ user: UserProfile; balanceDays: number }> {
    const stored: StoredUserRow | null = await this.authRepo.findUserById(userId);
    if (!stored) {
      throw new NotFoundError('Utilisateur introuvable.');
    }
    return {
      user: toPublicProfile(stored),
      balanceDays: await this.balanceRepo.getBalanceForUser(stored.id),
    };
  }

  async requestPasswordReset(matricule: string): Promise<{ accepted: boolean; resetToken?: string }> {
    const user = await this.authRepo.findUserByMatricule(matricule);
    if (!user || !user.isActive) {
      return { accepted: true };
    }

    const rawToken = crypto.randomBytes(6).toString('hex').toUpperCase();
    const tokenHash = hashToken(rawToken, this.config.sessionSecret);
    const now = new Date();
    const expiresAtUtc = new Date(now.getTime() + 30 * 60_000).toISOString();

    await this.authRepo.createPasswordResetToken(user.id, tokenHash, expiresAtUtc, now.toISOString());
    await this.adminRepo.insertAuditLog({
      actorUserId: user.id,
      actorMatricule: user.matricule,
      action: 'password_reset_requested',
      targetType: 'user',
      targetId: String(user.id),
      details: 'Jeton de réinitialisation généré.',
      createdAtUtc: now.toISOString(),
    });

    if (this.config.smtpHost && this.emailSender) {
      void this.emailSender({
        to: user.email,
        subject: 'Réinitialisation de votre mot de passe — Gestion des Congés',
        bodyText: [
          `Bonjour ${user.firstName} ${user.lastName} (${user.matricule}),`,
          '',
          'Vous avez demandé la réinitialisation de votre mot de passe.',
          `Votre jeton temporaire (valide 30 minutes) : ${rawToken}`,
          '',
          'Si vous n\'êtes pas à l\'origine de cette demande, ignorez ce message.',
        ].join('\n'),
      }).catch((err: unknown) => {
        logError('password_reset_email_failed', {
          userId: user.id,
          matricule: user.matricule,
          message: err instanceof Error ? err.message : String(err),
        });
      });
    }

    if (this.config.nodeEnv !== 'production' && !this.config.smtpHost) {
      return { accepted: true, resetToken: rawToken };
    }

    if (this.config.nodeEnv === 'production' && !this.config.smtpHost) {
      logWarn('password_reset_smtp_unconfigured', {
        userId: user.id,
        matricule: user.matricule,
      });
    }

    return { accepted: true };
  }

  async confirmPasswordReset(matricule: string, token: string, newPassword: string): Promise<void> {
    const user = await this.authRepo.findUserByMatricule(matricule);
    if (!user) {
      throw new ValidationError('Jeton ou matricule invalide.');
    }

    const tokenHash = hashToken(token.trim().toUpperCase(), this.config.sessionSecret);
    const nowUtc = new Date().toISOString();
    const resetRow = await this.authRepo.findValidPasswordReset(user.id, tokenHash, nowUtc);
    if (!resetRow) {
      throw new ValidationError('Jeton de réinitialisation invalide ou expiré.');
    }

    const newHash = hashPassword(newPassword);
    await runInTransaction(this.db, async () => {
      await this.authRepo.updatePasswordHash(user.id, newHash);
      await this.authRepo.markPasswordResetUsed(resetRow.id, nowUtc);
      await this.authRepo.invalidateUnusedPasswordResetsForUser(user.id, nowUtc);
      await this.authRepo.deleteAllSessionsForUser(user.id);
      await this.adminRepo.insertAuditLog({
        actorUserId: user.id,
        actorMatricule: user.matricule,
        action: 'password_reset_confirmed',
        targetType: 'user',
        targetId: String(user.id),
        details: 'Mot de passe réinitialisé avec succès et sessions actives révoquées.',
        createdAtUtc: nowUtc,
      });
    });
  }

  async changePassword(
    userId: number,
    currentRawToken: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.authRepo.findUserById(userId);
    if (!user || !user.isActive || !user.passwordHash) {
      throw new AuthError('Compte introuvable ou inactif.');
    }

    if (!verifyPassword(currentPassword, user.passwordHash)) {
      throw new AuthError('Le mot de passe actuel est incorrect.');
    }

    if (currentPassword === newPassword) {
      throw new ValidationError('Le nouveau mot de passe doit être différent de l\'ancien.');
    }

    const nowUtc = new Date().toISOString();
    const newHash = hashPassword(newPassword);
    const currentTokenHash = hashToken(currentRawToken, this.config.sessionSecret);

    await runInTransaction(this.db, async () => {
      await this.authRepo.updatePasswordHash(user.id, newHash);
      await this.authRepo.deleteOtherSessionsForUser(user.id, currentTokenHash);
      await this.adminRepo.insertAuditLog({
        actorUserId: user.id,
        actorMatricule: user.matricule,
        action: 'password_changed',
        targetType: 'user',
        targetId: String(user.id),
        details: 'Mot de passe modifié par l\'utilisateur (autres sessions révoquées).',
        createdAtUtc: nowUtc,
      });
    });
  }

  async purgeExpiredTokens(): Promise<{ deletedSessions: number; deletedResets: number }> {
    return this.authRepo.purgeExpiredAuthTokens(new Date().toISOString());
  }
}
