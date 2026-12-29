# Plan d’installation et de mise en service

## Étape 0 — Démonstration (J0)

- Présentation de 10 minutes et démonstration complète sur données fictives (`DEMO.md`).
- Validation du besoin par le client (effectif, équipes, règles de congés, jours fériés, domaine).

## Étape 1 — Essai limité (J1 à J14)

- Mise à disposition de la page `/essai` et d’un environnement d’essai avec données fictives.
- Le client teste les parcours agent, manager, RH et administrateur.

## Étape 2 — Signature et préparation (J15)

- Signature de l’abonnement et des conditions générales / contrat de maintenance.
- Recueil des informations de configuration : raison sociale, SIRET, adresse, contact, DPO,
  fuseau horaire, horaires, jours ouvrés, règle d’acquisition, équipes, managers, SMTP.
- Génération des secrets (`SESSION_SECRET`, mot de passe superadministrateur).

## Étape 3 — Installation technique (J16, 1 à 2 h)

1. Déploiement de l’application et de MySQL 8 (`INSTALL.md`).
2. Exécution de `node scripts/conge.mjs install` puis `start`.
3. Vérification `/api/health`, migrations, compte superadministrateur.
4. Configuration SMTP et test d’envoi d’une notification.
5. Configuration des sauvegardes quotidiennes et test de restauration.

Livrables : URL de production, compte administrateur, accès superadministrateur conservé par le prestataire, compte-rendu d’installation.

## Étape 4 — Paramétrage métier (J17, 2 h)

- Création de l’établissement et du compte administrateur client.
- Saisie des paramètres de société et d’horaires, import des jours fériés légaux.
- Création des équipes, affectation des managers et des agents, import ou création des utilisateurs.
- Configuration des types de congés et du taux d’acquisition mensuel.
- Contrôle des soldes initiaux et des éventuels reports.

## Étape 5 — Formation et recette (J18, 1,5 h)

- Formation des responsables RH (1 h) : soldes, demandes, exports, audit, notifications.
- Recette collaborative : une demande réelle fictive du dépôt à l’export CSV.
- Validation de la page de confidentialité et des mentions légales.

## Étape 6 — Mise en production et suivi (J19+)

- Ouverture aux collaborateurs, désactivation de `DEMO_MODE`.
- Support par e-mail, mises à jour trimestrielles, sauvegardes quotidiennes.
- Point de contrôle à M1 puis revue trimestrielle (offre Équipe).

## Responsabilités

| Tâche | Prestataire | Client |
|---|---|---|
| Hébergement, base, mises à jour, sauvegardes | ✔ | |
| Configuration initiale et formation RH | ✔ | |
| Fourniture des données collaborateurs et du SMTP | | ✔ |
| Gestion des comptes et validations au quotidien | | ✔ |
| Validation de la politique de confidentialité | | ✔ |
