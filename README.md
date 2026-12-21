# Gestion des Congés

Application de gestion des congés et absences pour les entreprises.
Stack : React 19 + TypeScript + Express + MySQL + Tailwind CSS.

## Démarrage rapide (développement)

```bash
# 1. Installer les dépendances
npm install

# 2. Copier la configuration d'exemple (si vous n'avez pas déjà un fichier .env)
cp .env.example .env
# Ajuster les paramètres uniquement si votre environnement le nécessite.

# 3. Démarrer MySQL et l'application en une commande
npm run dev:full

# L'application est accessible sur http://localhost:3000
```

`npm run dev:full` réutilise MySQL s'il est déjà accessible ; sinon, il démarre
automatiquement le service de base de données défini dans Docker Compose et
attend qu'il soit prêt avant de lancer l'application.

## Premier administrateur

Au premier démarrage, la base de données est vide. Accédez à `http://localhost:3000/connexion`.
Un formulaire d'initialisation vous demande de créer le premier compte **super administrateur**.

En production, définissez `ADMIN_SETUP_TOKEN` (32 caractères minimum) dans `.env` pour protéger cette étape.

## Comptes de démonstration (après `npm run dev` avec seed)

Les utilisateurs suivants sont créés avec le mot de passe `Conge2026!` :

| Matricule | Rôle | Email |
|-----------|------|-------|
| MAT-0001 | Admin | marc.lefevre@organisation.local |
| MAT-0101 | Manager (Support) | sophie.martin@organisation.local |
| MAT-0102 | Agent (Support) | camille.laurent@organisation.local |
| MAT-0103 | Agent (Support) | thomas.bernard@organisation.local |
| MAT-0201 | Manager (Produit) | lucas.petit@organisation.local |
| MAT-0202 | Agent (Produit) | nadia.moreau@organisation.local |
| MAT-0301 | RH | claire.dubois@organisation.local |

## Déploiement production (Docker)

```bash
# 1. Configurer l'environnement
cp .env.example .env
# Éditer .env : NODE_ENV=production, SESSION_SECRET (32+ chars),
# ADMIN_SETUP_TOKEN, APP_URL, CORS_ORIGINS, MYSQL_*, SMTP_*

# 2. Lancer avec Docker Compose
docker-compose up -d

# 3. Accéder à http://localhost:3000
```

### Variables d'environnement critiques en production

| Variable | Obligatoire | Description |
|----------|-------------|-------------|
| `NODE_ENV` | Oui | Doit être `production` |
| `SESSION_SECRET` | Oui | 32+ caractères, fixé (pas de génération éphémère) |
| `APP_URL` | Oui | URL publique de l'application |
| `CORS_ORIGINS` | Oui | Origines autorisées (séparées par des virgules) |
| `ADMIN_SETUP_TOKEN` | Oui | Jeton de première configuration (32+ chars) |
| `MYSQL_*` | Oui | Connexion à la base de données |
| `SMTP_*` | Non | Pour l'envoi d'emails de notification |

## Hébergement sur Render depuis GitHub

1. Dans Render, créez un **Web Service** et sélectionnez le dépôt `Atif5202/conge`, branche `main`.
2. Choisissez l'environnement **Docker**, le Dockerfile `./Dockerfile` et laissez le contexte à la racine du dépôt. Le service utilise la commande `CMD` du Dockerfile ; ne configurez pas de commande de démarrage séparée.
3. Créez d'abord une base **MySQL externe** et renseignez ses paramètres dans les variables d'environnement Render. `docker-compose.yml` sert au développement local ; Render ne démarrera pas son service MySQL avec ce Web Service.
4. Configurez les variables suivantes dans Render, jamais dans le dépôt :
   - `NODE_ENV=production`
   - `APP_URL` et `CORS_ORIGINS` : l'URL HTTPS Render exacte, sans barre oblique finale
   - `SESSION_SECRET` et `ADMIN_SETUP_TOKEN` : deux valeurs aléatoires distinctes d'au moins 32 caractères
   - `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` : paramètres de la base MySQL externe
   - `DEFAULT_MONTHLY_ACCRUAL=2` (facultatif) et les variables `SMTP_*` si l'envoi d'e-mails est configuré
5. Ne définissez pas `PORT` : Render le fournit. Après le déploiement, vérifiez `https://<votre-service>.onrender.com/api/health`, puis créez le premier super administrateur dans l'écran d'initialisation.

La base MySQL doit accepter les connexions depuis le service Render et être joignable avant le démarrage de l'application. Le système de fichiers du service Render étant éphémère, les pièces jointes enregistrées dans `/app/uploads` ne sont pas garanties après un redéploiement : configurez un stockage persistant ou un stockage objet avant un usage en production.

## Fonctionnalités

- **Agent** : demander un congé, consulter ses demandes, consulter son solde, voir le calendrier
- **Manager** : approuver/refuser les demandes de son équipe, consulter les soldes de son équipe
- **RH** : vue lecture seule de tous les soldes et demandes
- **Admin** : gestion des utilisateurs, équipes, types de congé, jours fériés, soldes, configuration
- **Super Admin** : initialisation du compte administrateur

## Sécurité

- Headers de sécurité (HSTS, X-Frame-Options, CSP)
- Protection CSRF via origine CORS
- Rate limiting sur les routes d'authentification
- Verrouillage de compte après échecs répétés
- Validation du contenu des fichiers uploadés (magic bytes)
- Mots de passe hashés (scrypt)
- Sessions avec expiration (24h)

## Scripts disponibles

| Script | Description |
|--------|-------------|
| `npm run dev` | Démarre uniquement l'application en mode développement |
| `npm run dev:full` | Démarre MySQL si nécessaire, puis l'application |
| `npm run start` | Démarre en production |
| `npm run build` | Build du frontend |
| `npm run preview` | Prévisualise le build de production |
| `npm run lint` | Vérification TypeScript |
| `npm run test` | Lance les tests |
| `npm run backup` | Sauvegarde SQL de la base |
| `npm run migrate:sqlite` | Importe une base SQLite legacy |
