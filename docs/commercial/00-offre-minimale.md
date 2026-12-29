# Offre minimale réaliste — première version

## Principe

Vente en **abonnement mensuel** (ou licence annuelle équivalente), avec une **entreprise démontrée** avant facturation. Le client valide la démonstration puis est facturé mensuellement selon le nombre d’utilisateurs actifs.

## Périmètre inclus dans l’offre de base

| Prestation | Détail |
|---|---|
| Hébergement inclus | Application et base MySQL hébergées, accès HTTPS |
| Sauvegardes quotidiennes | Dump SQL automatique, rotation configurable (30 jours par défaut), restauration possible |
| Support par e-mail | Réponse sous 2 jours ouvrés, assistance utilisateurs et administrateurs |
| Mise à jour trimestrielle | Correctifs, évolutions de sécurité et améliorations mineures |
| Configuration initiale | Création de l’établissement, équipes, types de congés, jours fériés, paramètres de société |
| Formation des responsables RH | Session de 1 h en visioconférence (prise en main, soldes, exports, audit) |
| Essai préalable | Page `/essai` limitée et démonstration complète sur données fictives |

## Facturation

- Facturation mensuelle par nombre d’utilisateurs actifs (voir [tarifs](04-tarifs.md)).
- Aucune facturation avant validation de la démonstration par l’entreprise.
- Ajout ou retrait d’utilisateurs pris en compte au mois suivant.
- Engagement minimal recommandé : 12 mois, renouvelable par tacite reconduction avec préavis de 30 jours.

## Ce qui n’est pas inclus dans l’offre minimale

- Intégration SSO / annuaire avec un système d’information interne (option).
- Envoi d’e-mails via un domaine et un serveur SMTP dédiés fournis par le client (configure-able, mais fourniture et maintenance du SMTP à la charge du client ou en option).
- Hébergement sur infrastructure dédiée ou données hébergées dans un pays spécifique (option).
- Développements spécifiques de règles métier hors paramétrage standard (devis séparé).

## Argumentaire court

> « Une application prête à l’emploi en français, qui couvre toute la chaîne du congé — demande, validation, solde, calendrier et audit — hébergée et sauvegardée quotidiennement, avec une configuration initiale et la formation de vos responsables RH incluses. Vous validez sur une démonstration complète avant de souscrire. »
