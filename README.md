# Gestion des Congés

Application web en français de gestion des demandes de congés, des validations,
des soldes, des équipes et des calendriers.

## Stack technique

- Frontend : React 19, TypeScript, Vite et Tailwind CSS 4.
- Serveur : Node.js 20+, Express et API REST JSON.
- Base de données : MySQL 8+, accès via `mysql2/promise`; le schéma évolue avec
  les migrations de `src/server/db/migrations.ts`.
- Authentification par matricule et mot de passe; contrôle des rôles côté API.

Le dépôt n'utilise ni PostgreSQL ni Drizzle ORM. Le démarrage normal initialise
les migrations et les données de référence, mais ne crée pas de comptes de
démonstration.

## Fonctionnalités actuelles

| Rôle | Fonctionnalités |
|---|---|
| Agent | Voir le solde et son historique, créer/modifier/annuler ses demandes, consulter le calendrier, joindre des PDF et exporter ses demandes. |
| Manager | Tableau de bord de ses équipes, demandes à traiter, décisions d'approbation/refus et consultation des soldes et historiques de l'équipe. |
| RH | Consultation en lecture seule des soldes, demandes et historiques; export CSV. |
| Admin | Tableau de bord, utilisateurs et équipes, types de congé, jours fériés, paramètres d'acquisition, ajustements de soldes, workflow, journal d'audit et suivi/reprise des notifications. |
| Super administrateur | Initialisation du premier compte et fonctions d'administration de plateforme. |

### Règles métier

- Les jours ouvrés sont calculés hors week-ends et jours fériés enregistrés.
- Les soldes ne peuvent pas devenir négatifs lors d'une demande. Le crédit
  mensuel est configurable; les soldes sont cumulés sans remise à zéro annuelle
  ni plafond.
- Les décisions des managers sont limitées à leurs équipes. Les demandes
  approuvées/refusées génèrent des notifications e-mail mises en file.
- L'administrateur peut effectuer un ajustement manuel de solde avec motif;
  l'opération est historisée.
- Les pièces jointes de demande sont des PDF, au plus 10 fichiers par demande,
  10 Mo maximum par fichier.
- La cloche de notification affiche un aperçu flottant; « Voir toutes les
  notifications » ouvre la page complète. Le thème initial est clair; le choix
  explicite du thème est conservé dans le navigateur.

## Développement local

Prérequis : Node.js 20 ou plus récent, npm et Docker Compose (sauf si un serveur
MySQL est déjà accessible).

```bash
npm ci
cp .env.example .env
npm run dev:full
```

L'application est disponible à `http://localhost:3000`. `dev:full` réutilise
MySQL si l'hôte et le port configurés sont joignables; sinon, il démarre le
service `db` de `docker-compose.yml`, attend sa disponibilité puis lance le
serveur. `npm run dev` démarre uniquement le serveur Node/Vite et nécessite que
MySQL soit déjà accessible.

Au premier démarrage, les migrations créent le schéma et les données de
référence, puis le serveur crée une seule fois le compte superadministrateur
défini par `SUPERADMIN_*`. Renseignez `SUPERADMIN_PASSWORD` dans `.env` avant
de démarrer. La page de connexion reste une connexion normale : seul le
superadministrateur peut ensuite créer des établissements avec leur compte
admin initial.

## Déploiement Docker

```bash
cp .env.example .env
# Définir les secrets et la configuration adaptée à l'environnement.
docker compose up -d --build
```

Compose démarre MySQL 8 et l'application. Les données MySQL sont conservées dans
le volume `conge_db_data`; les pièces jointes et les sauvegardes sont montées
depuis `./uploads` et `./data/backups`.

## Déploiement sur Render

1. Créez un Web Service depuis le dépôt `Atif5202/conge`, branche `main`,
   environnement **Docker**, Dockerfile `./Dockerfile` et contexte racine.
2. Créez une base MySQL externe séparément. Render ne lance pas le service MySQL
   de `docker-compose.yml` avec le Web Service.
3. Ajoutez les variables ci-dessous dans **Environment** du Web Service. Ne
   mettez pas de secrets dans le dépôt.
4. N'ajoutez pas `PORT` : Render le fournit. L'application écoute sur
   `0.0.0.0`.
5. Après le déploiement, contrôlez
   `https://<votre-service>.onrender.com/api/health`, puis connectez-vous avec
   le matricule et le mot de passe superadministrateur configurés.

Variables requises pour la production :

| Variable | Valeur |
|---|---|
| `NODE_ENV` | `production` |
| `APP_URL` | URL HTTPS publique du service, sans barre oblique finale. |
| `CORS_ORIGINS` | Origine(s) autorisée(s), séparées par des virgules; utilisez l'URL publique du service. |
| `SESSION_SECRET` | Secret stable, aléatoire, 32 caractères minimum. |
| `SUPERADMIN_MATRICULE` | Matricule de connexion initial (par défaut `SUPERADMIN`). |
| `SUPERADMIN_FIRST_NAME`, `SUPERADMIN_LAST_NAME`, `SUPERADMIN_EMAIL` | Identité du superadministrateur initial. |
| `SUPERADMIN_PASSWORD` | Mot de passe initial, au moins 8 caractères. Le compte n'est créé qu'une fois et le mot de passe n'est pas réinitialisé aux redémarrages. |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` | Paramètres fournis par l'hébergeur MySQL externe. |

Variables optionnelles : `MYSQL_CONNECTION_LIMIT` (10 par défaut),
`DEFAULT_MONTHLY_ACCRUAL` (2 jours par défaut), paramètres SMTP (`SMTP_HOST`,
`SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) et
`DB_BACKUP_DIR`. `MYSQL_ROOT_PASSWORD` sert uniquement à Compose local; il ne
remplace pas les identifiants de connexion à la base externe.

Générez `SESSION_SECRET` et `SUPERADMIN_PASSWORD` séparément, par exemple avec
`openssl rand -hex 32`. Conservez le mot de passe superadministrateur dans un
gestionnaire de secrets; après le premier démarrage, il peut être changé depuis
l'application sans être remplacé lors des redémarrages.
La base doit accepter les connexions depuis le Web Service. Le système de
fichiers du Web Service Render est éphémère : les fichiers de
`/app/uploads/leave-attachments` ne sont pas garantis après un redéploiement.
Configurez un stockage persistant ou objet avant d'y conserver des pièces
jointes en production.

## Sécurité et exploitation

- Mots de passe hachés avec `scrypt`; sessions à durée limitée et révocation
  après les opérations de sécurité prévues.
- Limitation de débit et verrouillage temporaire après échecs de connexion;
  validation CSRF et restriction des origines API.
- Autorisations appliquées par rôle et périmètre d'équipe côté serveur.
- Les fichiers téléversés sont contrôlés, y compris par leur contenu, et limités
  aux PDF.
- Les notifications nécessitent un SMTP pour être livrées par e-mail. Sans SMTP,
  les tentatives échouent et sont visibles dans le journal d'administration.
- Le crédit mensuel est exécuté par le serveur et les périodes manquées sont
  rattrapées au démarrage. Il peut aussi être lancé depuis l'administration.
- Le contrôle de santé MySQL est disponible sur `/api/health`; le document API
  OpenAPI est disponible sur `/api/openapi.json`.

## Commandes

| Commande | Description |
|---|---|
| `npm run dev` | Serveur Express avec middleware Vite; MySQL doit déjà être accessible. |
| `npm run dev:full` | Démarre/réutilise MySQL local via Docker Compose puis lance le serveur. |
| `npm start` | Démarrage du serveur (utilisé par l'image Docker). |
| `npm run build` | Compilation de production du frontend dans `dist/`. |
| `npm run preview` | Prévisualisation du build Vite. |
| `npm run lint` | Vérification TypeScript (`tsc --noEmit`). |
| `npm test` | Exécution des tests Node via `tsx`. |
| `npm run backup` | Écrit un dump SQL MySQL dans `DB_BACKUP_DIR` et conserve les `DB_BACKUP_RETENTION` plus récents. |
| `node scripts/conge.mjs <commande>` | Outil unique : `install`, `start`, `backup`, `restore`, `demo:seed`, `status`. |
| `npm run demo:seed` | Charge le jeu de données fictives « Atelier Horizon SAS » (établissement `DEMO`). |
| `npm run migrate:sqlite` | Importe une base SQLite existante vers la base MySQL configurée. |

## Mise en vente et exploitation

- [INSTALL.md](INSTALL.md) : procédure d’installation simple, MySQL, migrations, sauvegardes et dépannage.
- [DEMO.md](DEMO.md) : scénario de démonstration vendeur en moins de 10 minutes et comptes fictifs.
- [docs/commercial/](docs/commercial/) : présentation, brochure, fonctionnalités, tarifs, plan
  d’installation, engagement de disponibilité/sauvegarde, CGU/contrat de maintenance et personnalisation.

Fonctionnalités d’exploitation disponibles : sauvegarde SQL quotidienne automatique
(`DB_BACKUP_ENABLED`, `DB_BACKUP_HOUR_UTC`, `DB_BACKUP_RETENTION`), paramètres de société et
d’horaires (`/admin/entreprise`), import des jours fériés légaux français, journal d’audit
consultable et exportable (`/admin/audit`), pages `/confidentialite`, `/mentions-legales` et
`/essai` (accès aux comptes de démo uniquement si `DEMO_MODE=true`).
