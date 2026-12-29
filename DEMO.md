# Démonstration vendeur — moins de 10 minutes

## Préparation (une fois)

```bash
node scripts/conge.mjs demo:seed
```

Puis activer `DEMO_MODE="true"` dans `.env` et redémarrer le serveur
(`node scripts/conge.mjs start`). La page `/essai` affiche alors les trois
comptes de démonstration et permet de pré-remplir le matricule sur la page
de connexion.

**Société fictive : Atelier Horizon SAS** (Lyon, 7 collaborateurs, 2 équipes,
jours fériés légaux 2026/2027, historique de demandes approuvées, refusées
et annulées, paramètres de société et mentions légales renseignés).

| Rôle | Matricule | Mot de passe | Nom |
|---|---|---|---|
| Agent | `DEMO-AGENT` | `DemoConge2026!` | Camille Laurent (Support Client) |
| Manager | `DEMO-MANAGER` | `DemoConge2026!` | Julien Roche (Support Client) |
| Administrateur | `DEMO-ADMIN` | `DemoConge2026!` | Alice Moreau |
| RH (bonus) | `DEMO-RH` | `DemoConge2026!` | Sarah Benali |

> Le mot de passe est identique pour tous les comptes de démonstration. La commande
> `demo:seed` ne touche que l’établissement de code `DEMO` ; elle est idempotente.

## Scénario (8 minutes)

1. **Demande d’un agent (2 min)** — Se connecter avec `DEMO-AGENT`.
   - Observer le solde (18,5 j) et l’historique sur « Espace personnel ».
   - Cliquer « Nouvelle demande » : Congé payé, dates proposées (2 jours ouvrés), motif,
     éventuellement joindre un PDF, puis « Envoyer la demande ».
   - Montrer la demande en statut *En attente* et la demi-journée possible.

2. **Validation du manager (2 min)** — Se déconnecter, se connecter avec `DEMO-MANAGER`.
   - Tableau de bord : demandes à traiter, soldes de l’équipe.
   - Ouvrir la demande de Camille, saisir un commentaire, cliquer « Approuver ».
   - Montrer le refus motivé possible et la notification e-mail mise en file.

3. **Mise à jour du solde (1 min)** — Revenir avec `DEMO-AGENT`.
   - Le solde a diminué du nombre de jours ouvrés approuvés.
   - L’historique des transactions affiche le décompte horodaté.

4. **Calendrier d’équipe (1 min)** — Toujours avec `DEMO-AGENT` ou `DEMO-MANAGER`.
   - Ouvrir « Calendrier », sélectionner le mois de la demande : l’absence approuvée
     apparaît avec le type et le nom de l’agent, hors week-ends et jours fériés.

5. **Consultation et export par l’administration (2 min)** — Se connecter avec `DEMO-ADMIN`.
   - « Toutes les demandes » + « Exporter CSV ».
   - « Journal d’audit » : consultation et export CSV des actions.
   - « Jours fériés » : bouton « Importer les jours fériés légaux » (calcul automatique).
   - « Société & horaires » : identité, horaires, jours ouvrés, personnalisation.
   - « Console d’administration » : état des notifications e-mail et acquisition mensuelle.

## Page d’essai limitée

`/essai` présente l’offre d’essai (`TRIAL_DAYS`, 14 jours par défaut), un formulaire
de demande pré-remplissant un e-mail vers l’adresse de contact configurée, et — uniquement
si `DEMO_MODE=true` — les accès directs aux comptes de démonstration.

## Après la démo

- Pour repartir d’un jeu propre : `node scripts/conge.mjs demo:seed`.
- Pour une instance réelle : désactiver `DEMO_MODE`, créer l’établissement du client via
  le compte superadministrateur, puis configurer SMTP et sauvegardes (voir `INSTALL.md`).
