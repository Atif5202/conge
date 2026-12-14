# Application de Gestion des Congés

Plateforme web minimaliste de dématérialisation des demandes, validations, soldes et calendriers de congés avec contrôle d'accès par rôle côté serveur, base PostgreSQL et suivi complet d'audit.

## Décisions validées et points d'architecture

> [!IMPORTANT]
> Les 5 points ouverts de la section A5 ainsi que l'orientation visuelle (section C1) ont été confirmés et intégrés ci-dessous.

- **Périmètre Manager** : Consultation et traitement limités aux agents de son équipe uniquement.
- **Calendrier des dates disponibles** : Exclusion des week-ends et des jours fériés configurés uniquement (pas de blocage par seuil d'absence d'équipe).
- **Modification manuelle du solde** : Interdite, même pour l'administrateur. Le solde évolue exclusivement via le crédit mensuel automatique (+2 jours/mois configurable), la validation et l'annulation de demandes.
- **Solde négatif** : Interdit. Toute demande dépassant le solde disponible est bloquée avant envoi et recontrôlée côté serveur.
- **Notifications e-mail** : Envoi asynchrone via file de jobs lors de la validation **et** lors du refus d'une demande, avec journalisation des succès et échecs.
- **Direction visuelle (sans maquette fournie)** : Interface sobre, aérée et professionnelle, centrée sur la lisibilité des tableaux, les chiffres tabulaires et l'accessibilité WCAG 2.1 AA.
- **Base de données & Authentification** : PostgreSQL (provisionné via Cloud SQL avec Drizzle ORM) et authentification par matricule unique et mot de passe haché (`scrypt`/`bcrypt`), verrouillage temporaire après échecs répétés, réinitialisation par jeton et contrôle RBAC strict côté serveur.

---

## 1. Aperçu et périmètre métier

- **Objectif** : Remplacer les processus papier, e-mails ad hoc et tableurs par un workflow unique et auditable de demande, validation, suivi des soldes et calendrier d'absences.
- **Rôles couverts (RBAC serveur)** :
  - **Agent** : Consulter son solde et son historique, poser une demande de congé, annuler une demande, consulter le calendrier des dates disponibles.
  - **Manager** : Fonctions Agent + consulter soldes/demandes/calendrier journalier de son équipe uniquement, valider ou refuser les demandes reçues avec commentaire (auto-validation interdite).
  - **RH** : Consulter les soldes et l'historique complet des demandes en lecture seule.
  - **Admin** : Consulter les soldes de tous les agents, rechercher par matricule dans la liste complète des demandes, gérer les utilisateurs, équipes, jours fériés, types de congés et le paramètre d'acquisition mensuelle.
- **Textes et fuseaux horaires** : Interface intégralement en français avec dictionnaire externalisé ; dates stockées en UTC en base et affichées dans le fuseau horaire de l'utilisateur.

---

## 2. Expérience utilisateur et design minimaliste

- **Parcours principaux** :
  1. **Connexion par matricule** : Saisie du matricule et du mot de passe (avec gestion des tentatives, verrouillage temporaire et lien de réinitialisation).
  2. **Espace Agent** : Vue synthétique du solde actuel (en jours), formulaire épuré de demande (type, dates début/fin, demi-journée éventuelle, motif) avec calcul instantané des jours ouvrés et blocage si solde insuffisant, tableau paginé des demandes filtrable par mois, calendrier des jours ouvrés/fériés.
  3. **Espace Manager** : File des demandes reçues de l'équipe avec actions Valider / Refuser (modale de confirmation et commentaire), calendrier journalier indiquant les absents du jour, historique et soldes de l'équipe.
  4. **Espace RH & Administration** : Tableau global paginé avec matricule visible sur chaque ligne, filtre par mois (`<select>`), recherche instantanée par matricule, gestion des référentiels (jours fériés, équipes, paramètres d'acquisition).
- **Identité visuelle et système de design** :
  - *Palette 60-30-10* : 60 % toile neutre claire (`#F8FAFC` / `#FFFFFF`), 30 % surfaces structurées par bordures fines `1px` (`#E2E8F0`), 10 % couleur d'action principale bleu ardoise (`#1D4ED8`) et neutre sombre (`#0F172A`).
  - *Statuts sémantiques* : Vert (`#16A34A`) pour *Validée*, Ambre (`#D97706`) pour *En attente*, Rouge (`#DC2626`) pour *Refusée*, Neutre (`#64748B`) pour *Annulée*, toujours accompagnés d'un libellé textuel explicite.
  - *Typographie* : `Plus Jakarta Sans` pour les titres, navigation et textes courants ; `JetBrains Mono` avec `tabular-nums` pour les matricules, dates, nombres de jours et soldes.
  - *Sobriété & Accessibilité* : Zéro emoji, zéro badge décoratif sur les métadonnées statiques, navigation latérale fixe sur bureau (`240px`) et tiroir responsive mobile d'abord, focus clavier visible, contrastes WCAG 2.1 AA, états explicites (chargement, vide, erreur, succès).

---

## 3. Architecture technique, modèle de données et sécurité

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                     Frontend React (TypeScript strict)                  │
│   features/auth · features/leave-requests · features/balances           │
│   features/approvals · features/calendar · features/admin · shared/     │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │ HTTPS / REST JSON (Bearer Session)
┌────────────────────────────────────▼────────────────────────────────────┐
│                   API REST Express + Spec OpenAPI                       │
│  Couche HTTP (routes/contrôleurs + validation + rate-limit + RBAC)      │
│  Couche Services (jours ouvrés, soldes, chevauchement, audit, i18n)     │
│  Couche Repositories (Drizzle ORM typé, requêtes paramétrées)           │
├────────────────────────────────────┬────────────────────────────────────┤
│   File de jobs asynchrone          │   Base PostgreSQL (Cloud SQL)      │
│   - Crédit mensuel (+2 j/mois)     │   users · roles · teams            │
│   - Report annuel sans RAZ         │   leave_types · leave_requests     │
│   - Envoi & logs e-mails (SMTP)    │   leave_balances · holidays        │
│                                    │   balance_transactions · audit_logs│
│                                    │   notifications · app_config       │
└────────────────────────────────────┴────────────────────────────────────┘
```

- **Modèle de données PostgreSQL (10 tables principales + configuration)** :
  - `roles` et `teams` : Référentiels des rôles (`agent`, `manager`, `hr`, `admin`) et équipes avec rattachement manager.
  - `users` : `matricule` unique non modifiable, identité, e-mail, rôle, équipe, fuseau horaire, `password_hash`, compteur d'échecs, verrouillage (`locked_until`), jeton de réinitialisation expirant.
  - `leave_types` et `holidays` : Types de congés actifs et calendrier des jours fériés (indexé par date UTC).
  - `leave_balances` : Solde courant par agent (jamais remis à zéro en fin d'année, sans plafond).
  - `balance_transactions` : Grand livre immuable des variations (`monthly_credit`, `request_consumption`, `request_cancellation`) sans suppression physique.
  - `leave_requests` : Demandes avec dates UTC, option demi-journée, `working_days`, statut (`pending`, `approved`, `rejected`, `cancelled`), commentaire de traitement, indexées sur `(user_id, start_date, end_date, status)`.
  - `notifications` et `audit_logs` : File et journal des e-mails (statut, tentatives, erreur) et trace complète de toute action sensible ou variation de solde.
- **Sécurité & conformité** :
  - Les mots de passe sont hachés côté serveur et les jetons de session sont transmis via en-tête `Authorization: Bearer` conservé en mémoire client sans stockage dans `localStorage`.
  - Toutes les requêtes SQL passent par l'ORM paramétré Drizzle, avec validation stricte des entrées et contrôle RBAC + propriété des données côté serveur sur chaque route.
  - Protection contre le brute-force (limitation de débit et verrouillage du compte), secrets lus uniquement depuis les variables d'environnement côté serveur, minimisation des données exposées par l'API.

---

## 4. Ordre des lots de livraison et stratégie de tests

1. **Lot 1 — Socle, configuration et schéma PostgreSQL** : Configuration centralisée validée au démarrage, dictionnaire i18n français, tokens de design minimalistes, provisionnement PostgreSQL et migrations Drizzle initiales, documentation OpenAPI de base.
2. **Lot 2 — Authentification par matricule et RBAC** : Hachage mot de passe, connexion/déconnexion, verrouillage après échecs, réinitialisation de mot de passe, middleware RBAC serveur, tests unitaires et d'intégration des droits.
3. **Lot 3 — Soldes, crédit mensuel et report annuel** : Calcul et grand livre immuable `balance_transactions`, tâche planifiée / job idempotent de crédit mensuel configurable (+2 j/mois), garantie de report annuel sans remise à zéro, tests unitaires (couverture ≥ 80 % sur les règles métier).
4. **Lot 4 — Demandes de congés et calcul des jours ouvrés** : Calcul des jours ouvrés hors week-ends et fériés (avec demi-journées), blocage strict des chevauchements et des soldes négatifs, création et annulation (recrédit automatique), tests unitaires et API.
5. **Lot 5 — Traitement Manager, calendrier et notifications e-mail** : Vue équipe uniquement pour le manager, validation/refus avec commentaire (interdiction d'auto-validation), file asynchrone d'e-mails pour validation et refus avec journalisation des échecs, calendrier des dates disponibles et calendrier journalier des absences.
6. **Lot 6 — Administration, RH lecture seule, accessibilité et recette E2E** : Écrans RH et Admin (soldes globaux, liste complète avec matricule et filtre par mois, recherche par matricule, gestion jours fériés/équipes), audit RGPD/WCAG 2.1 AA, tests bout en bout (demande → validation → e-mail → solde ; refus ; annulation) et vérification visuelle sur navigateur.
