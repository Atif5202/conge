# Application de Gestion des Congés

Application full-stack de dématérialisation des demandes, validations, soldes et calendriers de congés.

## Architecture et choix techniques

- **Frontend** : React 19 + TypeScript strict + Tailwind CSS, organisé par fonctionnalité (`src/features/*` et `src/shared/*`). Textes d'interface externalisés dans `src/shared/i18n/fr.ts`.
- **Backend** : API REST Express en couches (`routes` -> `services` -> `repositories`), documentée en OpenAPI (`/api/openapi.json`).
- **Base de données** : SQLite relationnelle (`node:sqlite`) avec migrations versionnées (`src/server/db/migrations.ts`), contraintes d'intégrité référentielle et index sur `matricule`, `dates`, `status` et `user_id`.
- **Sécurité** : Hachage `scrypt` avec sel aléatoire par utilisateur, limitation du débit, verrouillage temporaire après échecs de connexion, jetons Bearer conservés uniquement en mémoire client, RBAC vérifié côté serveur et journal d'audit.
- **Règles métier clés** :
  - Acquisition mensuelle configurable (2 jours/mois par défaut), cumulable sans plafond et reportée intégralement en fin d'année sans remise à zéro.
  - Solde négatif bloqué avant envoi et à la validation.
  - Périmètre Manager limité à son équipe uniquement ; auto-validation interdite.
  - Notifications e-mail asynchrones envoyées à la validation et au refus avec journalisation des succès et échecs.

## Variables d'environnement

Copier `.env.example` vers `.env` et adapter si nécessaire :

- `PORT` : port HTTP du serveur (3000 par défaut).
- `DB_PATH` : chemin du fichier SQLite (`./data/leave-management.db`).
- `SESSION_SECRET` : clé HMAC pour les jetons de session (clé aléatoire en mémoire si absente).
- `DEFAULT_MONTHLY_ACCRUAL` : acquisition mensuelle par défaut (`2`).
- `LOCKOUT_MAX_ATTEMPTS` / `LOCKOUT_MINUTES` : paramètres de verrouillage après échecs.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` : transport SMTP optionnel pour l'envoi réel d'e-mails.

## Installation et lancement

```bash
npm install
npm run dev
```

L'application est accessible sur `http://localhost:3000`. Au premier lancement, définissez le mot de passe initial sur l'écran d'initialisation pour activer les comptes.

## Build et tests

```bash
npm run lint
npm run build
npm test
```
