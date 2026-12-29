import type { Database } from './connection';

interface Migration {
  version: number;
  name: string;
  sql: string;
  rollback?: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_leave_management_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS roles (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(64) NOT NULL UNIQUE,
        label VARCHAR(128) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE TABLE IF NOT EXISTS teams (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(128) NOT NULL UNIQUE,
        manager_user_id INT UNSIGNED NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE TABLE IF NOT EXISTS users (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        matricule VARCHAR(64) NOT NULL UNIQUE,
        first_name VARCHAR(128) NOT NULL,
        last_name VARCHAR(128) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        role_id INT UNSIGNED NOT NULL,
        team_id INT UNSIGNED NULL,
        time_zone VARCHAR(64) NOT NULL DEFAULT 'Europe/Paris',
        password_hash TEXT NULL,
        failed_attempts INT NOT NULL DEFAULT 0,
        locked_until_utc VARCHAR(64) NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at_utc VARCHAR(64) NOT NULL,
        FOREIGN KEY (role_id) REFERENCES roles(id),
        FOREIGN KEY (team_id) REFERENCES teams(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE TABLE IF NOT EXISTS leave_types (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(64) NOT NULL UNIQUE,
        label VARCHAR(128) NOT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE TABLE IF NOT EXISTS holidays (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        holiday_date DATE NOT NULL UNIQUE,
        label VARCHAR(255) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE TABLE IF NOT EXISTS leave_balances (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL UNIQUE,
        available_days DECIMAL(10,2) NOT NULL DEFAULT 0,
        updated_at_utc VARCHAR(64) NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE TABLE IF NOT EXISTS leave_requests (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        leave_type_id INT UNSIGNED NOT NULL,
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        half_day VARCHAR(16) NOT NULL DEFAULT 'none',
        working_days DECIMAL(10,2) NOT NULL,
        reason TEXT NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        decision_comment TEXT NULL,
        decided_by_user_id INT UNSIGNED NULL,
        decided_at_utc VARCHAR(64) NULL,
        created_at_utc VARCHAR(64) NOT NULL,
        updated_at_utc VARCHAR(64) NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (leave_type_id) REFERENCES leave_types(id),
        FOREIGN KEY (decided_by_user_id) REFERENCES users(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE INDEX idx_leave_requests_user_status ON leave_requests(user_id, status);
      CREATE INDEX idx_leave_requests_dates ON leave_requests(start_date, end_date);
      CREATE INDEX idx_leave_requests_status ON leave_requests(status);

      CREATE TABLE IF NOT EXISTS balance_transactions (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        leave_request_id INT UNSIGNED NULL,
        transaction_type VARCHAR(64) NOT NULL,
        days_delta DECIMAL(10,2) NOT NULL,
        balance_after DECIMAL(10,2) NOT NULL,
        period_key VARCHAR(16) NULL,
        description TEXT NOT NULL,
        created_by_user_id INT UNSIGNED NULL,
        created_at_utc VARCHAR(64) NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (leave_request_id) REFERENCES leave_requests(id),
        FOREIGN KEY (created_by_user_id) REFERENCES users(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE INDEX idx_balance_tx_user_date ON balance_transactions(user_id, created_at_utc);
      CREATE UNIQUE INDEX idx_balance_tx_unique_monthly
        ON balance_transactions(user_id, period_key);

      CREATE TABLE IF NOT EXISTS notifications (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        recipient_email VARCHAR(255) NOT NULL,
        recipient_matricule VARCHAR(64) NOT NULL,
        leave_request_id INT UNSIGNED NOT NULL,
        event_type VARCHAR(64) NOT NULL,
        subject TEXT NOT NULL,
        body_text TEXT NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'queued',
        attempts INT NOT NULL DEFAULT 0,
        error_message TEXT NULL,
        created_at_utc VARCHAR(64) NOT NULL,
        processed_at_utc VARCHAR(64) NULL,
        FOREIGN KEY (leave_request_id) REFERENCES leave_requests(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE INDEX idx_notifications_status ON notifications(status);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        actor_user_id INT UNSIGNED NULL,
        actor_matricule VARCHAR(64) NULL,
        action VARCHAR(128) NOT NULL,
        target_type VARCHAR(64) NOT NULL,
        target_id VARCHAR(128) NOT NULL,
        details TEXT NOT NULL,
        created_at_utc VARCHAR(64) NOT NULL,
        FOREIGN KEY (actor_user_id) REFERENCES users(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE INDEX idx_audit_logs_created ON audit_logs(created_at_utc);

      CREATE TABLE IF NOT EXISTS app_config (
        \`key\` VARCHAR(128) PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at_utc VARCHAR(64) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE TABLE IF NOT EXISTS password_resets (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        token_hash TEXT NOT NULL,
        expires_at_utc VARCHAR(64) NOT NULL,
        used_at_utc VARCHAR(64) NULL,
        created_at_utc VARCHAR(64) NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE TABLE IF NOT EXISTS sessions (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        token_hash VARCHAR(512) NOT NULL UNIQUE,
        user_id INT UNSIGNED NOT NULL,
        expires_at_utc VARCHAR(64) NOT NULL,
        created_at_utc VARCHAR(64) NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

    `,
  },
  {
    version: 2,
    name: 'performance_and_maintenance_indexes',
    sql: `
      CREATE INDEX idx_sessions_expires ON sessions(expires_at_utc);
      CREATE INDEX idx_password_resets_user_exp ON password_resets(user_id, expires_at_utc);
      CREATE INDEX idx_notifications_created ON notifications(created_at_utc);
      CREATE INDEX idx_leave_requests_created ON leave_requests(created_at_utc);
      CREATE INDEX idx_balance_tx_created ON balance_transactions(created_at_utc);
    `,
  },
  {
    version: 3,
    name: 'leave_request_attachments',
    sql: `
      CREATE TABLE IF NOT EXISTS leave_request_attachments (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        leave_request_id INT UNSIGNED NOT NULL,
        original_name VARCHAR(255) NOT NULL,
        stored_name VARCHAR(255) NOT NULL,
        mime_type VARCHAR(128) NOT NULL,
        size_bytes INT UNSIGNED NOT NULL,
        storage_path VARCHAR(512) NOT NULL,
        created_at_utc VARCHAR(64) NOT NULL,
        FOREIGN KEY (leave_request_id) REFERENCES leave_requests(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE INDEX idx_attachments_request ON leave_request_attachments(leave_request_id);
    `,
  },
  {
    version: 4,
    name: 'leave_types_system_flag',
    sql: `
      ALTER TABLE leave_types ADD COLUMN is_system TINYINT(1) NOT NULL DEFAULT 0 AFTER is_active;
    `,
  },
  {
    version: 5,
    name: 'notifications_read_flag',
    sql: `
      ALTER TABLE notifications ADD COLUMN read_at_utc VARCHAR(64) NULL AFTER processed_at_utc;
    `,
  },
  {
    version: 6,
    name: 'leave_type_balances_table',
    sql: `
      CREATE TABLE IF NOT EXISTS leave_type_balances (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        leave_type_id INT UNSIGNED NOT NULL,
        available_days DECIMAL(10,2) NOT NULL DEFAULT 0,
        updated_at_utc VARCHAR(64) NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (leave_type_id) REFERENCES leave_types(id) ON DELETE CASCADE,
        UNIQUE KEY uk_user_leave_type (user_id, leave_type_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE INDEX idx_leave_type_balances_user ON leave_type_balances(user_id);
    `,
  },
  {
    version: 7,
    name: 'manual_balance_adjustments_table',
    sql: `
      CREATE TABLE IF NOT EXISTS manual_balance_adjustments (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        adjusted_by_user_id INT UNSIGNED NOT NULL,
        days_delta DECIMAL(10,2) NOT NULL,
        balance_after DECIMAL(10,2) NOT NULL,
        reason VARCHAR(512) NOT NULL,
        created_at_utc VARCHAR(64) NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (adjusted_by_user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE INDEX idx_manual_balance_adjustments_user ON manual_balance_adjustments(user_id);
      CREATE INDEX idx_manual_balance_adjustments_created ON manual_balance_adjustments(created_at_utc);
    `,
  },
  {
    version: 8,
    name: 'approval_workflow_config_table',
    sql: `
      CREATE TABLE IF NOT EXISTS approval_workflow_config (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        config_key VARCHAR(128) NOT NULL UNIQUE,
        config_value TEXT NOT NULL,
        updated_at_utc VARCHAR(64) NOT NULL,
        updated_by_user_id INT UNSIGNED NULL,
        FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `,
    rollback: `
      DROP TABLE IF EXISTS approval_workflow_config;
    `,
  },
  {
    version: 10,
    name: 'multi_tenant_organizations',
    sql: `
      CREATE TABLE IF NOT EXISTS organizations (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(128) NOT NULL,
        code VARCHAR(64) NOT NULL UNIQUE,
        slug VARCHAR(64) NOT NULL UNIQUE,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at_utc VARCHAR(64) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      ALTER TABLE users ADD COLUMN organization_id INT UNSIGNED NULL AFTER team_id;
      ALTER TABLE teams ADD COLUMN organization_id INT UNSIGNED NULL AFTER manager_user_id;
      ALTER TABLE leave_requests ADD COLUMN organization_id INT UNSIGNED NULL AFTER user_id;
      ALTER TABLE leave_balances ADD COLUMN organization_id INT UNSIGNED NULL AFTER user_id;
      ALTER TABLE balance_transactions ADD COLUMN organization_id INT UNSIGNED NULL AFTER user_id;
      ALTER TABLE notifications ADD COLUMN organization_id INT UNSIGNED NULL AFTER recipient_matricule;
      ALTER TABLE audit_logs ADD COLUMN organization_id INT UNSIGNED NULL AFTER actor_matricule;
      ALTER TABLE sessions ADD COLUMN organization_id INT UNSIGNED NULL AFTER user_id;
      ALTER TABLE password_resets ADD COLUMN organization_id INT UNSIGNED NULL AFTER user_id;
      ALTER TABLE leave_types ADD COLUMN organization_id INT UNSIGNED NULL AFTER is_system;
      ALTER TABLE holidays ADD COLUMN organization_id INT UNSIGNED NULL AFTER label;
      ALTER TABLE leave_request_attachments ADD COLUMN organization_id INT UNSIGNED NULL AFTER leave_request_id;
      ALTER TABLE leave_type_balances ADD COLUMN organization_id INT UNSIGNED NULL AFTER user_id;
      ALTER TABLE manual_balance_adjustments ADD COLUMN organization_id INT UNSIGNED NULL AFTER user_id;
      ALTER TABLE approval_workflow_config ADD COLUMN organization_id INT UNSIGNED NULL AFTER updated_by_user_id;

      ALTER TABLE users ADD CONSTRAINT fk_users_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE teams ADD CONSTRAINT fk_teams_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE leave_requests ADD CONSTRAINT fk_leave_requests_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE leave_balances ADD CONSTRAINT fk_leave_balances_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE balance_transactions ADD CONSTRAINT fk_balance_transactions_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE notifications ADD CONSTRAINT fk_notifications_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE audit_logs ADD CONSTRAINT fk_audit_logs_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE sessions ADD CONSTRAINT fk_sessions_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE password_resets ADD CONSTRAINT fk_password_resets_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE leave_types ADD CONSTRAINT fk_leave_types_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE holidays ADD CONSTRAINT fk_holidays_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE leave_request_attachments ADD CONSTRAINT fk_leave_request_attachments_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE leave_type_balances ADD CONSTRAINT fk_leave_type_balances_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE manual_balance_adjustments ADD CONSTRAINT fk_manual_balance_adjustments_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);
      ALTER TABLE approval_workflow_config ADD CONSTRAINT fk_approval_workflow_config_organization FOREIGN KEY (organization_id) REFERENCES organizations(id);

      CREATE INDEX idx_users_organization ON users(organization_id);
      CREATE INDEX idx_teams_organization ON teams(organization_id);
      CREATE INDEX idx_leave_requests_organization ON leave_requests(organization_id);
      CREATE INDEX idx_leave_balances_organization ON leave_balances(organization_id);
      CREATE INDEX idx_balance_transactions_organization ON balance_transactions(organization_id);
      CREATE INDEX idx_notifications_organization ON notifications(organization_id);
      CREATE INDEX idx_audit_logs_organization ON audit_logs(organization_id);
      CREATE INDEX idx_sessions_organization ON sessions(organization_id);
      CREATE INDEX idx_password_resets_organization ON password_resets(organization_id);
      CREATE INDEX idx_leave_types_organization ON leave_types(organization_id);
      CREATE INDEX idx_holidays_organization ON holidays(organization_id);
      CREATE INDEX idx_leave_request_attachments_organization ON leave_request_attachments(organization_id);
      CREATE INDEX idx_leave_type_balances_organization ON leave_type_balances(organization_id);
      CREATE INDEX idx_manual_balance_adjustments_organization ON manual_balance_adjustments(organization_id);
      CREATE INDEX idx_approval_workflow_config_organization ON approval_workflow_config(organization_id);
    `,
    rollback: `
      ALTER TABLE approval_workflow_config DROP FOREIGN KEY fk_approval_workflow_config_organization;
      ALTER TABLE manual_balance_adjustments DROP FOREIGN KEY fk_manual_balance_adjustments_organization;
      ALTER TABLE leave_type_balances DROP FOREIGN KEY fk_leave_type_balances_organization;
      ALTER TABLE leave_request_attachments DROP FOREIGN KEY fk_leave_request_attachments_organization;
      ALTER TABLE holidays DROP FOREIGN KEY fk_holidays_organization;
      ALTER TABLE leave_types DROP FOREIGN KEY fk_leave_types_organization;
      ALTER TABLE password_resets DROP FOREIGN KEY fk_password_resets_organization;
      ALTER TABLE sessions DROP FOREIGN KEY fk_sessions_organization;
      ALTER TABLE audit_logs DROP FOREIGN KEY fk_audit_logs_organization;
      ALTER TABLE notifications DROP FOREIGN KEY fk_notifications_organization;
      ALTER TABLE balance_transactions DROP FOREIGN KEY fk_balance_transactions_organization;
      ALTER TABLE leave_balances DROP FOREIGN KEY fk_leave_balances_organization;
      ALTER TABLE leave_requests DROP FOREIGN KEY fk_leave_requests_organization;
      ALTER TABLE teams DROP FOREIGN KEY fk_teams_organization;
      ALTER TABLE users DROP FOREIGN KEY fk_users_organization;

      ALTER TABLE approval_workflow_config DROP COLUMN organization_id;
      ALTER TABLE manual_balance_adjustments DROP COLUMN organization_id;
      ALTER TABLE leave_type_balances DROP COLUMN organization_id;
      ALTER TABLE leave_request_attachments DROP COLUMN organization_id;
      ALTER TABLE holidays DROP COLUMN organization_id;
      ALTER TABLE leave_types DROP COLUMN organization_id;
      ALTER TABLE password_resets DROP COLUMN organization_id;
      ALTER TABLE sessions DROP COLUMN organization_id;
      ALTER TABLE audit_logs DROP COLUMN organization_id;
      ALTER TABLE notifications DROP COLUMN organization_id;
      ALTER TABLE balance_transactions DROP COLUMN organization_id;
      ALTER TABLE leave_balances DROP COLUMN organization_id;
      ALTER TABLE leave_requests DROP COLUMN organization_id;
      ALTER TABLE teams DROP COLUMN organization_id;
      ALTER TABLE users DROP COLUMN organization_id;

      DROP TABLE IF EXISTS organizations;
    `,
  },
  {
    version: 11,
    name: 'organization_scoped_catalog_keys',
    sql: `
      ALTER TABLE leave_types DROP INDEX code;
      CREATE UNIQUE INDEX uq_leave_types_organization_code
        ON leave_types(organization_id, code);
      ALTER TABLE holidays DROP INDEX holiday_date;
      CREATE UNIQUE INDEX uq_holidays_organization_date
        ON holidays(organization_id, holiday_date);
    `,
    rollback: `
      CREATE UNIQUE INDEX holiday_date ON holidays(holiday_date);
      ALTER TABLE holidays DROP INDEX uq_holidays_organization_date;
      CREATE UNIQUE INDEX code ON leave_types(code);
      ALTER TABLE leave_types DROP INDEX uq_leave_types_organization_code;
    `,
  },
  {
    version: 12,
    name: 'persistent_remembered_sessions',
    sql: `
      ALTER TABLE sessions MODIFY expires_at_utc VARCHAR(64) NULL;
    `,
    rollback: `
      UPDATE sessions
      SET expires_at_utc = DATE_FORMAT(UTC_TIMESTAMP() + INTERVAL 1 DAY, '%Y-%m-%dT%H:%i:%s.000Z')
      WHERE expires_at_utc IS NULL;
      ALTER TABLE sessions MODIFY expires_at_utc VARCHAR(64) NOT NULL;
    `,
  },
  {
    version: 13,
    name: 'organization_company_settings',
    sql: `
      CREATE TABLE IF NOT EXISTS organization_settings (
        organization_id INT UNSIGNED NOT NULL PRIMARY KEY,
        company_name VARCHAR(160) NOT NULL,
        legal_form VARCHAR(80) NOT NULL DEFAULT '',
        siret VARCHAR(32) NOT NULL DEFAULT '',
        address VARCHAR(400) NOT NULL DEFAULT '',
        phone VARCHAR(40) NOT NULL DEFAULT '',
        contact_email VARCHAR(160) NOT NULL DEFAULT '',
        time_zone VARCHAR(64) NOT NULL DEFAULT 'Europe/Paris',
        working_days VARCHAR(32) NOT NULL DEFAULT '[1,2,3,4,5]',
        start_time VARCHAR(5) NOT NULL DEFAULT '09:00',
        end_time VARCHAR(5) NOT NULL DEFAULT '17:00',
        daily_hours DECIMAL(4,2) NOT NULL DEFAULT 7.00,
        accrual_rule TEXT NOT NULL,
        privacy_contact_email VARCHAR(160) NOT NULL DEFAULT '',
        dpo_name VARCHAR(160) NOT NULL DEFAULT '',
        custom_domain VARCHAR(160) NOT NULL DEFAULT '',
        brand_color VARCHAR(7) NOT NULL DEFAULT '#DC2626',
        logo_url VARCHAR(512) NOT NULL DEFAULT '',
        updated_at_utc VARCHAR(64) NOT NULL,
        updated_by_user_id INT UNSIGNED NULL,
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
        FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `,
    rollback: `
      DROP TABLE IF EXISTS organization_settings;
    `,
  },
];

/**
 * Annule les migrations appliquées après la version cible (exclusive).
 * Les migrations sont annulées dans l'ordre inverse (version la plus récente d'abord).
 * Retourne la liste des versions annulées.
 */
export async function rollbackMigration(
  db: Database,
  targetVersion: number,
): Promise<{ rolledBack: number[] }> {
  const rolledBack: number[] = [];

  // Vérifie les migrations appliquées
  const appliedRows = (await db
    .prepare('SELECT version FROM schema_migrations ORDER BY version DESC')
    .all()) as Array<{ version: number }>;
  const appliedVersions = appliedRows.map((row) => row.version).filter((v) => v > targetVersion);

  for (const version of appliedVersions) {
    const migration = MIGRATIONS.find((m) => m.version === version);
    if (!migration || !migration.rollback) {
      // Pas de rollback défini pour cette migration, on saute.
      continue;
    }

    const statements = migration.rollback
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      try {
        await db.exec(stmt);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        // Ignore les erreurs "table n'existe pas" lors du rollback.
        if (!msg.includes('Unknown table') && !msg.includes('doesn\'t exist')) {
          throw error;
        }
      }
    }

    await db
      .prepare('DELETE FROM schema_migrations WHERE version = ?')
      .run([version]);

    rolledBack.push(version);
  }

  return { rolledBack };
}

export async function runMigrations(db: Database): Promise<{ initialized: boolean }> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      applied_at_utc VARCHAR(64) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  const appliedRows = (await db
    .prepare('SELECT version FROM schema_migrations')
    .all()) as Array<{ version: number }>;
  const appliedVersions = new Set(appliedRows.map((row) => row.version));

  const migrationsToRun = MIGRATIONS.filter(
    (m) => !appliedVersions.has(m.version),
  );

  for (const migration of migrationsToRun) {
    // Exécute chaque instruction séparément pour rendre la migration idempotente
    // (ignore les erreurs "Duplicate key name" si un index existe déjà).
    const statements = migration.sql
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      try {
        await db.exec(stmt);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        const ignorable =
          msg.includes('Duplicate key name') ||
          msg.includes('Duplicate column name') ||
          msg.includes('Duplicate entry') ||
          msg.includes("Can't write; duplicate key") ||
          msg.includes('already exists');
        if (!ignorable) {
          throw error;
        }
      }
    }
    await db
      .prepare(
        'INSERT INTO schema_migrations (version, name, applied_at_utc) VALUES (?, ?, ?)',
      )
      .run([migration.version, migration.name, new Date().toISOString()]);
  }

  // Vérifie si la base de données a déjà été initialisée (marquage dans app_config)
  // Cette vérification se fait APRÈS les migrations car app_config est créée par la v1.
  const initializedRow = await db
    .prepare("SELECT value FROM app_config WHERE `key` = 'database_initialized'")
    .get();
  const alreadyInitialized =
    initializedRow !== undefined && String(initializedRow.value) === '1';

  // Marque la base de données comme initialisée pour éviter les vérifications répétées
  const now = new Date().toISOString();
  await db
    .prepare("INSERT INTO app_config (`key`, value, updated_at_utc) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at_utc = VALUES(updated_at_utc)")
    .run(['database_initialized', '1', now]);

  return { initialized: !alreadyInitialized && migrationsToRun.length > 0 };
}
