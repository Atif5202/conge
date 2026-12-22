# Architecture et périmètre implémenté

> État de référence de l'application telle qu'elle existe dans le dépôt. Ce
> document remplace l'ancien plan initial (qui décrivait PostgreSQL/Drizzle et
> des fonctionnalités différentes du code livré).

## Architecture

```text
React 19 + TypeScript + Tailwind CSS 4
        │ appels REST JSON (/api)
        ▼
Express + TypeScript
  Routes → services métier → repositories SQL
        │ mysql2/promise
        ▼
MySQL 8+
```

- Le client et le serveur sont dans le même dépôt; Vite sert le frontend en
  développement et le serveur Express sert `dist/` en production.
- La base utilisée par l'application est MySQL. Les migrations versionnées et
  les données de référence sont gérées dans `src/server/db/`.
- L'API est documentée à `/api/openapi.json`; `/api/health` vérifie la connexion
  à la base.
- La configuration serveur provient des variables d'environnement décrites
  dans `.env.example`. Les étapes Docker et Render sont décrites dans
  [README.md](../../../../README.md).

## Rôles et périmètres

Les rôles reconnus sont `agent`, `manager`, `hr`, `admin` et `superadmin`.
Les pages et opérations sont protégées côté serveur en plus des restrictions
de navigation côté client.

| Rôle | Périmètre implémenté |
|---|---|
| Agent | Ses demandes, son calendrier, ses soldes et ses notifications. |
| Manager | Données des équipes qui lui sont rattachées; traitement des demandes de ces équipes. |
| RH | Consultation des soldes, demandes et historiques; export CSV. |
| Admin | Utilisateurs, équipes, types de congé, jours fériés, paramètres, ajustements, notifications et journaux. |
| Super administrateur | Initialisation du premier super administrateur et espace de gestion de plateforme. |

## Règles métier

- Les jours ouvrés excluent les week-ends et les jours fériés présents dans la
  base.
- Les demandes sont vérifiées côté serveur pour leur période, chevauchement et
  solde disponible. Les statuts utilisés sont `pending`, `approved`, `rejected`
  et `cancelled`.
- Une approbation déduit les jours du solde; l'annulation d'une demande déjà
  approuvée recrédite le solde. Un refus requiert un commentaire.
- Un manager ne peut pas traiter sa propre demande et ne peut décider que pour
  les agents de ses équipes.
- Le crédit mensuel est configurable, idempotent par utilisateur/période et
  exécuté par le serveur. Les périodes manquées sont rattrapées au démarrage.
  Les soldes n'ont pas de remise à zéro annuelle ni de plafond.
- L'administrateur peut effectuer un ajustement manuel avec motif; la variation
  est enregistrée dans l'historique et l'audit.
- Les demandes acceptent jusqu'à 10 pièces jointes PDF de 10 Mo chacune. Le
  serveur vérifie aussi le contenu du fichier.

## Authentification, notifications et interface

- Le premier compte super administrateur est créé automatiquement une seule
  fois depuis les variables `SUPERADMIN_*`; son mot de passe n'est pas réinitialisé
  au redémarrage. La page de connexion ne permet pas de créer de compte.
- Seul le superadministrateur crée des établissements et leur compte admin
  initial. L'admin d'un établissement peut créer ses managers, agents et comptes
  RH; ses opérations et catalogues sont limités à cet établissement.
- Les mots de passe sont hachés avec `scrypt`; l'authentification utilise des
  sessions à durée limitée, des limites de débit et un verrouillage temporaire
  après échecs répétés. Le flux de réinitialisation peut envoyer un e-mail via
  SMTP.
- Les décisions de demande génèrent un enregistrement de notification et
  déclenchent un essai d'envoi SMTP. Les échecs sont visibles dans
  l'administration et les envois réessayables sont repris par le serveur.
- Le thème clair est initialisé par défaut; le choix utilisateur est mémorisé
  dans le navigateur. La cloche affiche un aperçu flottant et le bouton
  « Voir toutes les notifications » ouvre la page complète.
- Les contrôles de sécurité incluent la validation CSRF, la restriction des
  origines autorisées, les en-têtes HTTP de sécurité et les autorisations par
  rôle appliquées aux routes API.

## Développement et exploitation

- `npm run dev:full` vérifie MySQL et, s'il est indisponible, démarre le service
  local `db` via Docker Compose avant de lancer l'application.
- `npm run dev` suppose que MySQL est déjà accessible.
- `npm run lint`, `npm test` et `npm run build` sont les commandes de
  vérification.
- `npm run backup` crée un dump SQL de la base MySQL; `npm run migrate:sqlite`
  sert à importer une ancienne base SQLite dans MySQL.
- Les pièces jointes sont stockées dans `uploads/leave-attachments`; ce
  répertoire doit être persistant en production. Configurer SMTP pour la
  livraison réelle des e-mails.
