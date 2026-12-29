# Procédure d’installation — Gestion des Congés

Cette procédure couvre une installation locale ou serveur (Linux / macOS / Windows) avec MySQL 8.

## Prérequis

- Node.js 20 ou plus récent (`node -v`)
- npm (`npm -v`)
- MySQL 8.0+ **ou** Docker Compose
- Pour les e-mails : un serveur SMTP accessible (sinon les notifications restent en file et leurs échecs sont journalisés)

## 1. Installation en une commande

```bash
node scripts/conge.mjs install
```

Cette commande :
1. crée `.env` depuis `.env.example` si absent, en générant `SESSION_SECRET` et `SUPERADMIN_PASSWORD` ;
2. installe les dépendances (`npm ci`) ;
3. démarre MySQL via Docker Compose si le port configuré n’est pas joignable ;
4. affiche la marche à suivre pour le premier démarrage.

> En production, remplacez impérativement les mots de passe générés et renseignez `APP_URL`, `CORS_ORIGINS`, `SESSION_SECRET` (32 caractères min.), les identifiants MySQL et `SUPERADMIN_PASSWORD` avant le démarrage.

## 2. Configuration manuelle (alternative)

```bash
cp .env.example .env
# Éditer .env : MySQL_*, SESSION_SECRET, SUPERADMIN_PASSWORD, APP_URL, SMTP_*
npm ci
```

Créer la base et l’utilisateur MySQL :

```sql
CREATE DATABASE conge CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE conge_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'conge'@'%' IDENTIFIED BY 'votre-mot-de-passe';
GRANT ALL PRIVILEGES ON conge.* TO 'conge'@'%';
GRANT ALL PRIVILEGES ON conge_test.* TO 'conge'@'%';
FLUSH PRIVILEGES;
```

## 3. Démarrage

```bash
node scripts/conge.mjs start
```

Équivalent npm : `npm run dev:full` (développement) ou `npm run build && npm start` (production).

Au premier démarrage, l’application :
- applique les migrations MySQL (`src/server/db/migrations.ts`, version 13) ;
- insère les rôles, types de congés et jours fériés français de référence ;
- crée **une seule fois** le compte superadministrateur défini par `SUPERADMIN_*` ;
- exécute la sauvegarde quotidienne si l’heure configurée (`DB_BACKUP_HOUR_UTC`) est dépassée.

Vérification :

```bash
node scripts/conge.mjs status
# ou : curl http://localhost:3000/api/health
```

Connexion : `http://localhost:3000/connexion` avec le matricule et le mot de passe `SUPERADMIN_*`.
Le superadministrateur crée ensuite le premier établissement et son compte administrateur depuis « Super administration ».

## 4. Comptes et rôles

| Rôle | Périmètre | Vérification |
|---|---|---|
| Agent | Ses demandes, solde, calendrier | Créer/modifier/annuler une demande, joindre un PDF |
| Manager | Demandes et soldes de ses équipes | Approuver/refuser une demande, verific. décompte et notification |
| RH | Lecture seule des soldes, demandes, historiques + export CSV | Consulter `/rh`, exporter |
| Admin | Utilisateurs, équipes, types, jours fériés, réglages, audit | `/admin/*`, exporter le journal d’audit |
| Superadmin | Établissements et initialisation | `/super-admin` |

Tests automatisés (base `MYSQL_TEST_DATABASE` dédiée, distincte de `MYSQL_DATABASE`) :

```bash
MYSQL_TEST_DATABASE=conge_test npm test
npm run lint
```

## 5. Sauvegarde et restauration

```bash
node scripts/conge.mjs backup              # dump SQL daté + rotation (DB_BACKUP_RETENTION)
node scripts/conge.mjs status              # état MySQL, API, sauvegardes
node scripts/conge.mjs restore data/backups/leave-management-....sql --yes
```

Une sauvegarde automatique est exécutée par le serveur au plus une fois par jour calendaire UTC à partir de `DB_BACKUP_HOUR_UTC` (3 h par défaut). Les `DB_BACKUP_RETENTION` dumps les plus récents sont conservés.

## 6. Démonstration vendeur

```bash
node scripts/conge.mjs demo:seed
# puis dans .env : DEMO_MODE="true" et relancer le serveur
```

Voir `DEMO.md` pour le scénario complet en moins de 10 minutes et `docs/commercial/` pour les documents commerciaux.

## 7. Docker Compose

```bash
cp .env.example .env
# définir SUPERADMIN_PASSWORD et SESSION_SECRET
docker compose up -d --build
```

Les données MySQL sont persistées dans le volume `conge_db_data`, les pièces jointes dans `./uploads` et les sauvegardes dans `./data/backups`.

## Dépannage

- **`SUPERADMIN_PASSWORD doit être défini`** : renseigner un mot de passe d’au moins 8 caractères dans `.env`.
- **`SESSION_SECRET doit être défini (32 caractères minimum) en production`** : générer avec `openssl rand -hex 32`.
- **Base indisponible (503)** : vérifier `MYSQL_HOST`, `MYSQL_PORT`, les droits de `MYSQL_USER`, puis `node scripts/conge.mjs status`.
- **E-mails non reçus** : configurer `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` ; consulter `/api/admin/notifications` pour les échecs.
- **Pièces jointes perdues après redéploiement sur hébergement éphémère** : monter un stockage persistant sur `/app/uploads/leave-attachments`.
