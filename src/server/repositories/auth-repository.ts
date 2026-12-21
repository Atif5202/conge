import type { Database } from '../db/connection';
import type { RoleCode, UserProfile } from '../../shared/types';

export interface StoredUserRow {
  id: number;
  matricule: string;
  firstName: string;
  lastName: string;
  email: string;
  role: RoleCode;
  teamId: number | null;
  teamName: string | null;
  organizationId: number | null;
  organizationName: string | null;
  timeZone: string;
  passwordHash: string | null;
  failedAttempts: number;
  lockedUntilUtc: string | null;
  isActive: boolean;
  createdAtUtc: string;
}

const USER_SELECT_SQL = `
  SELECT
    u.id AS id,
    u.matricule AS matricule,
    u.first_name AS firstName,
    u.last_name AS lastName,
    u.email AS email,
    (SELECT r.code FROM roles r WHERE r.id = u.role_id) AS role,
    u.team_id AS teamId,
    (SELECT t.name FROM teams t WHERE t.id = u.team_id) AS teamName,
    u.organization_id AS organizationId,
    (SELECT o.name FROM organizations o WHERE o.id = u.organization_id) AS organizationName,
    u.time_zone AS timeZone,
    u.password_hash AS passwordHash,
    u.failed_attempts AS failedAttempts,
    u.locked_until_utc AS lockedUntilUtc,
    u.is_active AS isActive,
    u.created_at_utc AS createdAtUtc
  FROM users u
`;

function mapUserRow(row: Record<string, unknown>): StoredUserRow {
  return {
    id: Number(row.id),
    matricule: String(row.matricule),
    firstName: String(row.firstName),
    lastName: String(row.lastName),
    email: String(row.email),
    role: String(row.role) as RoleCode,
    teamId: row.teamId !== null ? Number(row.teamId) : null,
    teamName: row.teamName !== null ? String(row.teamName) : null,
    organizationId: row.organizationId !== null ? Number(row.organizationId) : null,
    organizationName: row.organizationName !== null ? String(row.organizationName) : null,
    timeZone: String(row.timeZone),
    passwordHash: row.passwordHash !== null ? String(row.passwordHash) : null,
    failedAttempts: Number(row.failedAttempts),
    lockedUntilUtc: row.lockedUntilUtc !== null ? String(row.lockedUntilUtc) : null,
    isActive: Number(row.isActive) === 1,
    createdAtUtc: String(row.createdAtUtc),
  };
}

export function toPublicProfile(row: StoredUserRow): UserProfile {
  return {
    id: row.id,
    matricule: row.matricule,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    role: row.role,
    teamId: row.teamId,
    teamName: row.teamName,
    organizationId: row.organizationId,
    organizationName: row.organizationName,
    timeZone: row.timeZone,
    isActive: row.isActive,
    createdAtUtc: row.createdAtUtc,
  };
}

export class AuthRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async findUserByMatricule(matricule: string): Promise<StoredUserRow | null> {
    const row = (await this.db
      .prepare(`${USER_SELECT_SQL} WHERE u.matricule = ?`)
      .get([matricule.toUpperCase()])) as Record<string, unknown> | undefined;
    return row ? mapUserRow(row) : null;
  }

  async findUserById(userId: number): Promise<StoredUserRow | null> {
    const row = (await this.db
      .prepare(`${USER_SELECT_SQL} WHERE u.id = ?`)
      .get([userId])) as Record<string, unknown> | undefined;
    return row ? mapUserRow(row) : null;
  }

  async countUsersWithoutPassword(): Promise<number> {
    const row = (await this.db
      .prepare('SELECT COUNT(*) as count FROM users WHERE password_hash IS NULL')
      .get()) as { count: number };
    return row.count;
  }

  async needsBootstrap(): Promise<boolean> {
    const row = (await this.db
      .prepare("SELECT COUNT(*) AS count FROM users")
      .get()) as { count: number };
    if (Number(row.count) > 0) {
      return false;
    }
    const status = await this.db
      .prepare("SELECT value FROM app_config WHERE `key` = 'bootstrap_status'")
      .get();
    return status?.value === 'pending';
  }

  async updateLoginFailure(userId: number, failedAttempts: number, lockedUntilUtc: string | null): Promise<void> {
    await this.db
      .prepare('UPDATE users SET failed_attempts = ?, locked_until_utc = ? WHERE id = ?')
      .run([failedAttempts, lockedUntilUtc, userId]);
  }

  async resetLoginFailures(userId: number): Promise<void> {
    await this.db
      .prepare('UPDATE users SET failed_attempts = 0, locked_until_utc = NULL WHERE id = ?')
      .run([userId]);
  }

  async updatePasswordHash(userId: number, passwordHash: string): Promise<void> {
    await this.db
      .prepare('UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until_utc = NULL WHERE id = ?')
      .run([passwordHash, userId]);
  }

  async createSession(tokenHash: string, userId: number, expiresAtUtc: string, createdAtUtc: string): Promise<void> {
    await this.db
      .prepare('INSERT INTO sessions (token_hash, user_id, organization_id, expires_at_utc, created_at_utc) VALUES (?, ?, (SELECT organization_id FROM users WHERE id = ?), ?, ?)')
      .run([tokenHash, userId, userId, expiresAtUtc, createdAtUtc]);
  }

  async findSessionUser(tokenHash: string, nowUtc: string): Promise<StoredUserRow | null> {
    const row = (await this.db
      .prepare(`
        SELECT
          u.id AS id,
          u.matricule AS matricule,
          u.first_name AS firstName,
          u.last_name AS lastName,
          u.email AS email,
          (SELECT r.code FROM roles r WHERE r.id = u.role_id) AS role,
          u.team_id AS teamId,
          (SELECT t.name FROM teams t WHERE t.id = u.team_id) AS teamName,
          u.organization_id AS organizationId,
          (SELECT o.name FROM organizations o WHERE o.id = u.organization_id) AS organizationName,
          u.time_zone AS timeZone,
          u.password_hash AS passwordHash,
          u.failed_attempts AS failedAttempts,
          u.locked_until_utc AS lockedUntilUtc,
          u.is_active AS isActive,
          u.created_at_utc AS createdAtUtc
        FROM sessions s
        INNER JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at_utc > ?
      `)
      .get([tokenHash, nowUtc])) as Record<string, unknown> | undefined;

    return row ? mapUserRow(row) : null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run([tokenHash]);
  }

  async deleteAllSessionsForUser(userId: number): Promise<number> {
    const result = await this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run([userId]);
    return Number(result.changes);
  }

  async deleteOtherSessionsForUser(userId: number, keepTokenHash: string): Promise<number> {
    const result = await this.db
      .prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?')
      .run([userId, keepTokenHash]);
    return Number(result.changes);
  }

  async createPasswordResetToken(
    userId: number,
    tokenHash: string,
    expiresAtUtc: string,
    createdAtUtc: string,
  ): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO password_resets (user_id, organization_id, token_hash, expires_at_utc, used_at_utc, created_at_utc) VALUES (?, (SELECT organization_id FROM users WHERE id = ?), ?, ?, NULL, ?)',
      )
      .run([userId, userId, tokenHash, expiresAtUtc, createdAtUtc]);
  }

  async findValidPasswordReset(
    userId: number,
    tokenHash: string,
    nowUtc: string,
  ): Promise<{ id: number } | null> {
    const row = (await this.db
      .prepare(
        'SELECT id FROM password_resets WHERE user_id = ? AND token_hash = ? AND used_at_utc IS NULL AND expires_at_utc > ? ORDER BY id DESC LIMIT 1',
      )
      .get([userId, tokenHash, nowUtc])) as { id: number } | undefined;
    return row ?? null;
  }

  async markPasswordResetUsed(resetId: number, usedAtUtc: string): Promise<void> {
    await this.db.prepare('UPDATE password_resets SET used_at_utc = ? WHERE id = ?').run([usedAtUtc, resetId]);
  }

  async invalidateUnusedPasswordResetsForUser(userId: number, usedAtUtc: string): Promise<number> {
    const result = await this.db
      .prepare('UPDATE password_resets SET used_at_utc = ? WHERE user_id = ? AND used_at_utc IS NULL')
      .run([usedAtUtc, userId]);
    return Number(result.changes);
  }

  async purgeExpiredAuthTokens(nowUtc: string): Promise<{ deletedSessions: number; deletedResets: number }> {
    const sessResult = await this.db.prepare('DELETE FROM sessions WHERE expires_at_utc <= ?').run([nowUtc]);
    const resetResult = await this.db
      .prepare('DELETE FROM password_resets WHERE expires_at_utc <= ? OR used_at_utc IS NOT NULL')
      .run([nowUtc]);
    return {
      deletedSessions: Number(sessResult.changes),
      deletedResets: Number(resetResult.changes),
    };
  }
}
