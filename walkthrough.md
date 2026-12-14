# Security Summary

Following a comprehensive security, scalability, and reliability audit of the Leave Management web application, the following vulnerabilities and hardening gaps were resolved directly in the codebase:

- **Password Reset Token Exposure in Production**: Restricted password reset token echoing in `requestPasswordReset` strictly to non-production local environments when no SMTP host is configured. In production (`NODE_ENV=production`), reset tokens are never returned in HTTP responses.
- **Session & Reset Token Revocation on Password Reset**: Updated `confirmPasswordReset` to execute atomically inside a SQLite transaction that revokes all active sessions for the user (`DELETE FROM sessions WHERE user_id = ?`), invalidates any other unused reset tokens for that user, clears login lockout counters, and records an audit trail entry.
- **Restrictive CORS & API Response Hardening**: Disabled the `X-Powered-By` Express header, enforced a restrictive origin check on `/api/*` (allowing only same-origin, configured `APP_URL` / `CORS_ORIGINS`, and `localhost` outside production), added `Vary: Origin`, `Cache-Control: no-store, no-cache, must-revalidate, private`, `Pragma: no-cache`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and strict API `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` while keeping UI iframe compatibility intact.
- **Input Validation, LIKE Wildcard Escaping & SMTP Header Sanitization**:
  - Added schema validation (`runAccrualSchema`) for `POST /api/admin/accrual/run`.
  - Added explicit foreign-key existence checks in `createTeam` (`managerUserId`) and `createUser` (`teamId`) to surface clean `400` validation responses instead of generic `409` conflicts.
  - Escaped `%`, `_`, and `\` wildcards with `ESCAPE '\'` in all matricule `LIKE` queries across balance, leave request, and admin user repositories.
  - Sanitized `\r`, `\n`, and null bytes from SMTP envelope/header fields and validated recipient addresses in `NotificationService`.
- **Bounded Rate Limiting & Per-Account Protection**: Bounded rate-limiter memory with periodic expired-bucket sweeps and a maximum bucket cap, added `X-RateLimit-*` and `Retry-After` headers, and added per-IP+matricule rate limiting on `/api/auth/login` and `/api/auth/password-reset/*`.
- **Dependency Vulnerability Verification**: Ran `bun audit` against `bun.lock` (`268 packages checked`, `0 vulnerabilities found` including `nodemailer` and `@types/nodemailer`).
- **Complete SMTP Delivery, Account Management & CSV Export Hardening**:
  - Replaced the basic SMTP probe with a full `nodemailer` SMTP transport supporting TLS (`SMTP_SECURE`), STARTTLS, authenticated SMTP credentials, envelope/header sanitization, and direct password-reset email delivery (`AuthService.requestPasswordReset`) without ever leaking reset tokens in production HTTP responses.
  - Added `POST /api/auth/change-password` verifying the current password via `scrypt`, updating the hash, revoking all other active sessions for that user, and recording an audit trail entry.
  - Added `PATCH /api/admin/users/:id` and `PATCH /api/admin/teams/:id` with strict role/team validation, self-deactivation/self-demotion guards, automatic session revocation upon user deactivation, and explicit account unlock (`unlockAccount`)—without ever permitting manual balance edits.
  - Added `GET /api/hr/history`, `GET /api/hr/requests/export`, `GET /api/admin/requests/export`, and `POST /api/admin/notifications/retry`, including UTF-8 BOM CSV export with formula-injection neutralization (prefixing values starting with `=`, `+`, `-`, `@`, tab, or carriage return with `'`).

## PoC Verification

All security and reliability controls were verified through automated integration tests (`npm test`, 19/19 passing) and live local server checks (`curl` and headless Chromium):

1. **Production Password Reset Token Suppression & SMTP Dispatch**: Sending `POST /api/auth/password-reset/request` under `NODE_ENV=production` dispatches the reset email via `nodemailer` when SMTP is configured and returns `200 { "accepted": true }` without a `resetToken` property, preventing unauthenticated account takeover.
2. **Active Session Invalidation on Password Reset, Change & Deactivation**: Confirming a password reset invalidates all existing sessions, `POST /api/auth/change-password` invalidates all other sessions, and deactivating a user via `PATCH /api/admin/users/:id` immediately revokes all active sessions for that account.
3. **Restrictive Cross-Origin Enforcement & Security Headers**: Sending `GET /api/health` with `Origin: https://evil.example` against both test and running local servers is rejected with `403 Forbidden` (`CORS_FORBIDDEN`), while allowed origins and direct requests return `200 OK` with `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Request-Id`, and no `X-Powered-By` header.
4. **Input Validation, Wildcard Escaping & CSV Formula Neutralization**: Sending an invalid `periodKey` (`2027-999`) to `POST /api/admin/accrual/run` or a nonexistent `teamId` (`99999`) to `POST /api/admin/users` returns `400 Bad Request`; searching `matricule=%` returns `0` matches; exporting CSV neutralizes leading `=`, `+`, `-`, `@` payloads with a leading `'`.
5. **Rate Limit Headers & Enforcement**: Exceeding the configured rate-limit threshold returns `429 Too Many Requests` with `Retry-After` and `X-RateLimit-Remaining: 0`.
6. **Health Probe & Atomic Backup Verification**: `/api/health` executes `SELECT 1` against SQLite (returning `200` when healthy and `503` when unreachable), and `npm run backup` generates and verifies an atomic SQLite snapshot via `VACUUM INTO` and `PRAGMA quick_check`.
