# Engagement de disponibilité et de sauvegarde

## Disponibilité

| Engagement | Valeur |
|---|---|
| Disponibilité mensuelle cible | **99,5 %** hors maintenance programmée et force majeure |
| Supervision | Contrôle de santé automatisé `/api/health` (base MySQL et application) |
| Maintenance programmée | Préavis de 48 h par e-mail, fenêtre préférentielle hors heures ouvrées (week-end) |
| Mises à jour | Trimestrielles, sans interruption prolongée |
| Incident bloquant | Prise en compte sous 4 h ouvrées, rétablissement ou contournement sous 1 jour ouvré |
| Support | Par e-mail, réponse sous 2 jours ouvrés (1 jour ouvré en offre Équipe) |

En cas d’indisponibilité de la base de données, l’application affiche un message explicite et
l’API renvoie un code 503 plutôt qu’une erreur opaque. Aucune donnée n’est perdue ; la
restauration s’effectue depuis la sauvegarde quotidienne la plus récente.

## Sauvegardes

| Engagement | Valeur |
|---|---|
| Fréquence | **Quotidienne automatique** (une fois par jour calendaire UTC, à partir de `DB_BACKUP_HOUR_UTC`, 03:00 UTC par défaut) |
| Contenu | Dump SQL complet (schéma + données), cohérent à l’intérieur d’une transaction |
| Rétention | 30 jours par défaut (90 jours en offre Équipe, 1 an en option) |
| Stockage | Répertoire dédié `DB_BACKUP_DIR`, distinct de la base active |
| Restauration | Commande unique `node scripts/conge.mjs restore <fichier.sql> --yes` |
| Test de restauration | Réalisé à l’installation puis sur demande ou à chaque changement majeur |

Les pièces jointes PDF sont stockées dans `./uploads/leave-attachments` et doivent faire
l’objet d’une sauvegarde ou d’un montage persistant sur l’infrastructure d’hébergement.

## Sécurité

- Mots de passe hachés (`scrypt`), sessions expirables et révocables, limitation de débit,
  verrouillage temporaire, protection CSRF, en-têtes de sécurité HTTP.
- Accès aux données filtré par établissement, rôle et équipe côté serveur.
- Pièces jointes limitées aux PDF avec contrôle de contenu et de taille.
- Journal d’audit horodaté consultable et exportable par l’administrateur.

## Exclusions

Ne sont pas couverts : les interruptions dues au fournisseur d’accès Internet du client,
aux manipulations non autorisées sur l’hébergement, à la force majeure, ni les fenêtres
de maintenance annoncées à l’avance.
