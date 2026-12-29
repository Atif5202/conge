# Liste des fonctionnalités

## Authentification et sécurité

- Connexion par matricule et mot de passe (hachage `scrypt`).
- Réinitialisation de mot de passe par jeton à usage unique (jeton jamais renvoyé par l’API, révocation des sessions actives).
- Session « se souvenir de moi » persistante ou session temporaire, déconnexion et expiration.
- Verrouillage temporaire après échecs de connexion, limitation de débit, protection CSRF et restriction des origines.
- Contrôle d’accès côté serveur par rôle et périmètre d’équipe.
- Pages publiques : politique de confidentialité, mentions légales, essai limité.

## Parcours Agent

- Consultation du solde, des transactions et des demandes personnelles.
- Création, modification et annulation d’une demande (congé payé, permission exceptionnelle, permission maladie).
- Demi-journée (matin / après-midi), calcul automatique des jours ouvrés hors week-ends et jours fériés.
- Blocage si solde insuffisant ou chevauchement avec une demande active, délai de préavis d’un jour ouvré, durée maximale de 30 jours ouvrés.
- Pièces jointes PDF (contrôle du contenu, 10 fichiers max, 10 Mo / fichier).
- Consultation du calendrier d’équipe et export CSV de ses demandes.

## Parcours Manager

- Tableau de bord des équipes : demandes en attente, absences, soldes.
- Approbation ou refus avec commentaire obligatoire, limité aux agents de ses équipes.
- Historique des décisions et des transactions de l’équipe.
- Consultation du calendrier.

## Parcours RH

- Consultation en lecture seule des soldes, demandes et historiques de tous les établissements de l’organisation.
- Export CSV des demandes (filtrable par mois, matricule et statut).

## Parcours Administrateur

- Gestion des utilisateurs (création, modification, activation, réinitialisation de mot de passe).
- Gestion des équipes et affectation des agents et responsables.
- Gestion des types de congés (actifs / inactifs, types système).
- Jours fériés : ajout, modification, suppression et **import automatique des jours fériés légaux français** (avec option Alsace-Moselle).
- Paramètres de société et d’horaires : identité, SIRET, adresse, fuseau horaire, jours ouvrés, horaires, heures/jour, règle d’acquisition, personnalisation.
- Ajustement manuel de solde avec motif, historisé.
- Configuration du taux d’acquisition mensuel et exécution manuelle du crédit.
- Suivi et relance des notifications e-mail (file d’attente, journal des échecs).
- **Journal d’audit consultable et exportable en CSV**.
- Console d’administration et vue d’ensemble.

## Exploitation et disponibilité

- Contrôle de santé `/api/health` et documentation API `/api/openapi.json`.
- Mode dégradé explicite si MySQL est indisponible (503 sur l’API, message utilisateur clair).
- Sauvegarde SQL quotidienne automatique, rotation et restauration par commande unique.
- Journalisation structurée des requêtes et des événements.
- Gestion multi-établissements par le superadministrateur.
