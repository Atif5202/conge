# Parcours fonctionnel et vérifications

Ce document décrit le comportement présent dans l'application, et non un audit
de sécurité ou un rapport de tests. Pour l'installation et le déploiement,
consulter [README.md](./README.md).

## Démarrage et première connexion

1. Configurer MySQL dans `.env`, puis exécuter `npm run dev:full` (voir le
   README pour les prérequis Docker Compose).
2. Le serveur applique les migrations, ajoute les données de référence
   manquantes et démarre sur `http://localhost:3000`.
3. La base neuve ne contient pas de comptes d'employés de démonstration. Au
   premier démarrage, le serveur crée une seule fois le superadministrateur
   configuré par `SUPERADMIN_*`; `SUPERADMIN_PASSWORD` doit être défini.
4. Se connecter normalement. Le superadministrateur crée chaque établissement
   et son premier admin; cet admin crée ensuite ses managers, employés et
   équipes.

Les routes de l'application sont protégées selon le rôle et, pour les
managers, selon les équipes qui leur sont rattachées. L'API est également
accessible à `/api/openapi.json`; le contrôle de santé MySQL répond sur
`/api/health`.

## Parcours Agent

1. Consulter le solde courant, les soldes par type et l'historique des
   mouvements.
2. Créer une demande en sélectionnant un type, des dates, une option de
   demi-journée et un motif. Des PDF justificatifs peuvent être ajoutés
   (maximum 10 fichiers, 10 Mo chacun).
3. Vérifier les demandes, leur statut et les filtres dans « Mes demandes »;
   modifier ou annuler une demande admissible, ou exporter les demandes.
4. Consulter le calendrier et la page Notifications. La cloche du bandeau
   ouvre un aperçu flottant des cinq notifications récentes; le bouton
   « Voir toutes les notifications » mène à la page complète.
5. Dans le menu du compte, changer le mot de passe ou se déconnecter. Le
   bouton de thème permet de passer du mode clair par défaut au mode sombre;
   le choix est conservé dans le navigateur.

Les jours ouvrés excluent les week-ends et les jours fériés configurés. Le
serveur vérifie le chevauchement et le solde avant d'enregistrer une demande.
Une demande approuvée consomme le solde; l'annulation d'une demande approuvée
recrédite le solde.

## Parcours Manager

- Le tableau de bord résume les équipes gérées, leurs agents, soldes et
  demandes.
- La page d'approbation liste uniquement les demandes d'agents des équipes
  rattachées. Le manager ne peut pas traiter sa propre demande.
- Un refus exige un commentaire. Une approbation déduit les jours du solde.
- Après chaque décision, l'application crée une notification et tente l'envoi
  de l'e-mail via SMTP. Les échecs restent consultables et peuvent être
  relancés par un administrateur.

## Parcours RH et Administration

- **RH** : consulter les soldes, demandes et historiques; exporter les demandes
  au format CSV. Les routes RH sont en lecture seule.
- **Admin** : gérer les utilisateurs, équipes, types de congé, jours fériés,
  configuration du workflow et acquisition mensuelle; consulter les exports,
  les journaux d'audit et les notifications e-mail. Les ajustements manuels de
  solde sont possibles avec un motif et sont historisés.
- **Super administrateur** : créer et consulter les établissements et leurs
  comptes admins initiaux. Les admins ne peuvent gérer que leurs propres
  utilisateurs, équipes et données de référence.

Le taux de crédit mensuel est configurable. Le serveur exécute le crédit et
rattrape au démarrage les périodes manquées. Les crédits sont idempotents par
utilisateur et par période; les soldes ne sont ni remis à zéro chaque année ni
plafonnés.

## Contrôles fonctionnels suggérés

Sur une base de test et avec des comptes créés pour chaque rôle :

1. Créer une demande qui inclut un week-end ou un jour férié et vérifier le
   calcul des jours ouvrés.
2. Vérifier qu'un chevauchement ou une demande dépassant le solde est refusé.
3. Valider une demande comme manager et vérifier le statut, le solde et
   l'historique; refaire le parcours avec un refus et son commentaire.
4. Vérifier les limites d'accès entre équipes, rôles RH et administration.
5. Ouvrir la cloche, consulter l'aperçu, puis ouvrir la page complète et
   marquer une notification comme lue.
6. Vérifier `/api/health` avec une base disponible et lancer les commandes de
   contrôle du projet :

```bash
npm run lint
npm test
npm run build
```

## Limites d'hébergement à connaître

- SMTP est facultatif pour démarrer, mais nécessaire à la livraison réelle des
  e-mails de notification et de réinitialisation de mot de passe.
- Les pièces jointes sont stockées localement dans `uploads/leave-attachments`.
  Un disque éphémère d'hébergeur peut les perdre lors d'un redéploiement.
- Les sauvegardes SQL MySQL sont créées avec `npm run backup` dans
  `DB_BACKUP_DIR`; conservez ou exportez ces fichiers hors d'un disque
  éphémère.
