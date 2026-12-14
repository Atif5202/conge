# Application de Gestion des Congés

Application full-stack de dématérialisation des demandes, validations, soldes et calendriers de congés.

## Architecture et choix techniques

- **Frontend** : React 19 + TypeScript strict + Tailwind CSS, organisé par fonctionnalité (`src/features/*` et `src/shared/*`). Textes d'interface externalisés dans `src/shared/i18n/fr.ts`.
- **Backend** : API REST Express en couches (`routes` -> `services` -> `repositories`), documentée en OpenAPI (`/api/openapi.json`).
- **Base de données** : MySQL relationnelle via `mysql2`, avec migrations versionnées (`src/server/db/migrations.ts`), transactions InnoDB, contraintes d'intégrité référentielle et index sur `matricule`, `dates`, `status` et `user_id`.
- **Sécurité** : Hachage `scrypt` avec sel aléatoire par utilisateur, limitation du débit, verrouillage temporaire après échecs de connexion, jetons Bearer conservés uniquement en mémoire client, RBAC vérifié côté serveur et journal d'audit.
- **Règles métier clés** :
  - Acquisition mensuelle configurable (2 jours/mois par défaut), cumulable sans plafond et reportée intégralement en fin d'année sans remise à zéro.
  - Solde négatif bloqué avant envoi et à la validation.
  - Périmètre Manager limité à son équipe uniquement ; auto-validation interdite.
  - Notifications e-mail asynchrones envoyées à la validation et au refus avec journalisation des succès et échecs.

## Variables d'environnement

Copier `.env.example` vers `.env` et adapter si nécessaire :

- `PORT` : port HTTP du serveur (3000 par défaut).
- `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` : paramètres de connexion MySQL (`127.0.0.1:3306`, base `conge` par défaut).
- `MYSQL_CONNECTION_LIMIT` : taille maximale du pool de connexions (10 par défaut).
- `SQLITE_SOURCE_PATH` : chemin de l'ancienne base SQLite, utilisée uniquement par la commande d'import.
- `DB_BACKUP_DIR` : dossier de destination des sauvegardes SQL.
- `SESSION_SECRET` : clé HMAC pour les jetons de session (clé aléatoire en mémoire si absente).
- `ADMIN_SETUP_TOKEN` : jeton aléatoire d'au moins 32 caractères, requis lors de la création du premier administrateur en production.
- `DEFAULT_MONTHLY_ACCRUAL` : acquisition mensuelle par défaut (`2`).
- `LOCKOUT_MAX_ATTEMPTS` / `LOCKOUT_MINUTES` : paramètres de verrouillage après échecs.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` : transport SMTP optionnel pour l'envoi réel d'e-mails.

## Installation et lancement

```bash
npm install
npm run dev
```

Créez la base MySQL indiquée dans `MYSQL_DATABASE`, renseignez les identifiants dans `.env`, puis lancez `npm run dev`. Les migrations du schéma sont appliquées automatiquement. Sur une base vide, l'écran d'initialisation crée uniquement le premier administrateur ; indiquez son matricule, ses coordonnées et son mot de passe. En production, renseignez aussi `ADMIN_SETUP_TOKEN` (32 caractères minimum) et saisissez-le dans l'écran initial. L'administrateur crée ensuite les autres comptes depuis l'administration. L'application est accessible sur `http://localhost:3000`.

Pour transférer les données de l'ancienne base SQLite, exécutez `npm run migrate:sqlite` avant de démarrer l'application. L'import refuse une base MySQL qui contient déjà des données métier. Les comptes d'une base déjà existante sont conservés ; l'initialisation du premier administrateur ne s'affiche que si aucun compte n'existe.

La commande `npm run backup` crée un dump SQL de la base MySQL configurée.

## Build et tests

```bash
npm run lint
npm run build
```

Les tests d'intégration nécessitent une base MySQL dédiée, créée séparément de `MYSQL_DATABASE`. Indiquez son nom dans `MYSQL_TEST_DATABASE`, puis lancez :

```bash
npm test
```
