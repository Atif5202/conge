# Présentation vendeur (10 minutes)

Un [diaporama HTML autonome](presentation.html) est prêt à l’emploi (à ouvrir dans un navigateur, imprimable en PDF).

## Plan de la présentation

1. **Le problème (1 min)** — Suivi des congés par tableurs ou e-mails : soldes approximatifs, oublis de validation, absence de visibilité d’équipe, pas de traçabilité en cas de contrôle.
2. **La réponse (1 min)** — Une application web en français, sécurisée, qui centralise demandes, validations, soldes, calendrier et historique des actions.
3. **Démonstration en direct (5 min)** — Suivre exactement le scénario de `DEMO.md` :
   1. Demande d’un agent (avec demi-journée et pièce jointe PDF)
   2. Validation du manager avec commentaire
   3. Mise à jour automatique du solde et de l’historique
   4. Affichage dans le calendrier d’équipe
   5. Consultation, export CSV et journal d’audit par l’administration
4. **Ce qui rassure (1,5 min)** — Rôles et permissions par équipe, jours fériés légaux importables, paramètres de société et d’horaires, sauvegardes quotidiennes, journal d’audit, pages de confidentialité et mentions légales.
5. **Offre et prochaines étapes (1,5 min)** — Offre minimale (hébergement, sauvegardes, support e-mail, mise à jour trimestrielle, configuration initiale, formation RH), essai limité, facturation mensuelle par utilisateur après validation de la démo.

## Questions fréquentes

- **Peut-on essayer avant d’acheter ?** Oui : page `/essai` limitée et démonstration complète sur données fictives.
- **Les soldes peuvent-ils devenir négatifs ?** Non : le calcul tient compte des week-ends et jours fériés, et bloque une demande si le solde est insuffisant.
- **Les pièces jointes sont-elles sécurisées ?** Oui : PDF uniquement, contrôle du contenu, 10 fichiers maximum, 10 Mo par fichier.
- **Qui peut valider ?** Uniquement le manager de l’équipe de l’agent ; chaque décision est journalisée et notifiée.
- **Que se passe-t-il si la base tombe ?** L’interface affiche un message clair, l’API renvoie 503, et une restauration est possible depuis les sauvegardes quotidiennes.
