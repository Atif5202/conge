# Option de personnalisation

L’application est livrée avec une identité neutre et peut être personnalisée pour
l’entreprise cliente. Les éléments ci-dessous sont pris en charge par les paramètres
de société ou par une adaptation dédiée selon le niveau retenu.

## Personnalisation incluse dans la configuration initiale

| Élément | Où le configurer |
|---|---|
| Raison sociale, forme juridique, SIRET, adresse, téléphone, e-mail | `/admin/entreprise` → Identité de l’entreprise |
| Horaires, jours ouvrés, fuseau horaire, heures par jour | `/admin/entreprise` → Horaires et jours ouvrés |
| Règle d’acquisition et de report (texte), taux mensuel | `/admin/entreprise` et `/admin` (configuration) |
| Types de congés et libellés | `/admin/leave-types` |
| Jours fériés (import légal + jours spécifiques) | Jours fériés → « Importer les jours fériés légaux » |
| Équipes, responsables et périmètres | `/admin/teams` |
| Contenu des mentions légales et de la politique de confidentialité | Alimenté automatiquement par `/admin/entreprise` |
| Adresse e-mail d’expédition (`SMTP_FROM`) | Configuration `.env` / hébergement |

## Option « Marque & domaine » (forfait ou abonnement)

| Élément | Modalité |
|---|---|
| Logo de l’entreprise | Champ « URL du logo » dans `/admin/entreprise` ou intégration du fichier |
| Couleur d’accent | Champ « Couleur d’accent (#RRGGBB) » dans `/admin/entreprise` |
| Domaine personnalisé | Champ « Domaine personnalisé » + configuration DNS / certificat HTTPS par l’hébergeur |
| Textes de la page de connexion et de l’essai | Adaptation de la charte et des libellés |
| Règles locales spécifiques | Paramétrage (ex. régime Alsace-Moselle, jours de RTT, délais de préavis) ou développement sur devis |

## Règles locales déjà prises en charge

- Jours fériés légaux français calculés automatiquement pour toute année (Pâques incluse).
- Option Alsace-Moselle (Vendredi saint et 26 décembre).
- Fuseau horaire par utilisateur et fuseau de référence de la société.
- Délai de préavis d’un jour ouvré et durée maximale de 30 jours ouvrés par demande.
- Demi-journée (matin / après-midi) et calcul des jours ouvrés hors week-ends et jours fériés.
- Crédit mensuel configurable, cumul sans plafond ni remise à zéro annuelle.
- Pièces jointes PDF obligatoires ou optionnelles selon le type de congé (paramétrable).

## Limites

Toute évolution du moteur métier (par exemple : plafonds annuels, plusieurs valves
hiérarchiques, calculs au prorata du temps de travail, intégration à un SIRH externe)
fait l’objet d’un cahier des charges et d’un devis spécifique.
