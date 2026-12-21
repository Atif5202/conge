export function buildOpenApiSpec() {
  return {
    openapi: '3.0.3',
    info: {
      title: 'API Gestion des Congés',
      version: '1.0.0',
      description:
        'API REST de gestion des demandes de congés, soldes cumulables, validations équipe, calendriers et audit.',
    },
    servers: [{ url: '/api' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
        },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      '/health': {
        get: { summary: 'État du service', security: [], responses: { '200': { description: 'OK' } } },
      },
      '/auth/bootstrap-status': {
        get: { summary: 'Vérifier l\'initialisation du premier lancement', security: [], responses: { '200': { description: 'Statut' } } },
      },
      '/auth/bootstrap': {
        post: { summary: 'Créer le premier compte administrateur', security: [], responses: { '200': { description: 'Compte administrateur créé' }, '409': { description: 'Espace déjà initialisé' } } },
      },
      '/auth/login': {
        post: { summary: 'Connexion par matricule et mot de passe', security: [], responses: { '200': { description: 'Session créée' }, '401': { description: 'Identifiants invalides ou compte verrouillé' } } },
      },
      '/auth/logout': {
        post: { summary: 'Déconnexion de la session courante', responses: { '204': { description: 'Déconnecté' } } },
      },
      '/auth/me': {
        get: { summary: 'Profil et solde de l\'utilisateur connecté', responses: { '200': { description: 'Profil' } } },
      },
      '/auth/change-password': {
        post: { summary: 'Changer son mot de passe (révoque les autres sessions)', responses: { '200': { description: 'Mot de passe mis à jour' } } },
      },
      '/auth/password-reset/request': {
        post: { summary: 'Demander un jeton de réinitialisation par matricule', security: [], responses: { '200': { description: 'Jeton généré et envoyé par e-mail si SMTP configuré' } } },
      },
      '/auth/password-reset/confirm': {
        post: { summary: 'Confirmer la réinitialisation du mot de passe (révoque toutes les sessions)', security: [], responses: { '200': { description: 'Mot de passe mis à jour' } } },
      },
      '/balances/me': {
        get: { summary: 'Solde et historique des mouvements de l\'agent connecté (filtre mois et pagination)', responses: { '200': { description: 'Solde et transactions' } } },
      },
      '/leave-types': {
        get: { summary: 'Liste des types de congés actifs', responses: { '200': { description: 'Types' } } },
      },
      '/leave-requests': {
        get: { summary: 'Liste paginée des demandes de l\'agent connecté (filtre mois)', responses: { '200': { description: 'Demandes' } } },
        post: { summary: 'Créer une demande de congé (calcul jours ouvrés, contrôle chevauchement et solde)', responses: { '201': { description: 'Demande créée' }, '400': { description: 'Solde insuffisant ou chevauchement' } } },
      },
      '/leave-requests/{id}/cancel': {
        post: { summary: 'Annuler sa demande (recrédit automatique si elle était validée)', responses: { '200': { description: 'Demande annulée' } } },
      },
      '/approvals/summary': {
        get: { summary: 'Statistiques manager des équipes, agents, soldes et demandes', responses: { '200': { description: 'Synthèse manager' } } },
      },
      '/approvals/teams': {
        get: { summary: 'Liste des équipes rattachées au manager', responses: { '200': { description: 'Équipes gérées' } } },
      },
      '/approvals/requests': {
        get: { summary: 'Demandes des agents de toutes les équipes gérées par le manager', responses: { '200': { description: 'Demandes équipe' } } },
      },
      '/approvals/balances': {
        get: { summary: 'Soldes paginés des agents de toutes les équipes gérées par le manager', responses: { '200': { description: 'Soldes équipe' } } },
      },
      '/approvals/history': {
        get: { summary: 'Historique paginé des mouvements des agents des équipes gérées par le manager', responses: { '200': { description: 'Historique équipe' } } },
      },
      '/approvals/requests/{id}/decision': {
        post: { summary: 'Valider ou refuser une demande de toute équipe gérée par le manager', responses: { '200': { description: 'Décision enregistrée' } } },
      },
      '/calendar': {
        get: { summary: 'Calendrier mensuel : jours fériés et absences équipe (pour manager)', responses: { '200': { description: 'Données calendrier' } } },
      },
      '/hr/balances': {
        get: { summary: 'Lecture seule RH : soldes des agents avec recherche matricule', responses: { '200': { description: 'Soldes' } } },
      },
      '/hr/requests': {
        get: { summary: 'Lecture seule RH : historique des demandes avec filtre mois et matricule', responses: { '200': { description: 'Demandes' } } },
      },
      '/hr/history': {
        get: { summary: 'Lecture seule RH : journal complet des mouvements de solde', responses: { '200': { description: 'Historique' } } },
      },
      '/hr/requests/export': {
        get: { summary: 'Export CSV sécurisé des demandes (RH)', responses: { '200': { description: 'Fichier CSV' } } },
      },
      '/admin/balances': {
        get: { summary: 'Admin : soldes de tous les agents (lecture seule, pas de modification manuelle)', responses: { '200': { description: 'Soldes' } } },
      },
      '/admin/dashboard-summary': {
        get: { summary: 'Admin : métriques agrégées du tableau de bord', responses: { '200': { description: 'Synthèse des agents, demandes et types de congé' } } },
      },
      '/admin/requests': {
        get: { summary: 'Admin : liste complète des demandes avec matricule et filtre mois', responses: { '200': { description: 'Demandes' } } },
      },
      '/admin/requests/export': {
        get: { summary: 'Admin : export CSV sécurisé de toutes les demandes', responses: { '200': { description: 'Fichier CSV' } } },
      },
      '/admin/users': {
        get: { summary: 'Admin : liste des agents', responses: { '200': { description: 'Agents' } } },
        post: { summary: 'Admin : créer un agent', responses: { '201': { description: 'Agent créé' } } },
      },
      '/admin/users/{id}': {
        patch: { summary: 'Admin : modifier rôle, équipe, activation ou déverrouiller un compte', responses: { '200': { description: 'Agent mis à jour' } } },
      },
      '/admin/teams': {
        get: { summary: 'Admin : liste des équipes', responses: { '200': { description: 'Équipes' } } },
        post: { summary: 'Admin : créer une équipe', responses: { '201': { description: 'Équipe créée' } } },
      },
      '/admin/teams/{id}': {
        patch: { summary: 'Admin : renommer ou réaffecter le manager d\'une équipe', responses: { '200': { description: 'Équipe mise à jour' } } },
        delete: { summary: 'Admin : supprimer une équipe vide', responses: { '204': { description: 'Supprimée' }, '409': { description: 'L’équipe contient encore des utilisateurs' } } },
      },
      '/admin/teams/{id}/members': {
        put: { summary: 'Admin : remplacer les agents membres d’une équipe', responses: { '204': { description: 'Membres mis à jour' } } },
      },
      '/admin/holidays': {
        get: { summary: 'Liste des jours fériés', responses: { '200': { description: 'Jours fériés' } } },
        post: { summary: 'Admin : ajouter un jour férié', responses: { '201': { description: 'Jour férié ajouté' } } },
      },
      '/admin/holidays/{id}': {
        delete: { summary: 'Admin : supprimer un jour férié', responses: { '204': { description: 'Supprimé' } } },
      },
      '/admin/config': {
        get: { summary: 'Admin : configuration de l\'acquisition mensuelle', responses: { '200': { description: 'Configuration' } } },
        patch: { summary: 'Admin : modifier le taux d\'acquisition mensuelle', responses: { '200': { description: 'Configuration mise à jour' } } },
      },
      '/admin/accrual/run': {
        post: { summary: 'Admin : déclencher le crédit mensuel pour une période YYYY-MM (idempotent)', responses: { '200': { description: 'Résultat du crédit' } } },
      },
      '/admin/notifications': {
        get: { summary: 'Admin : journal des notifications e-mail (filtre statut optionnel)', responses: { '200': { description: 'Journal e-mails' } } },
      },
      '/admin/notifications/retry': {
        post: { summary: 'Admin : relancer l\'envoi des notifications en échec', responses: { '200': { description: 'Résultat de relance' } } },
      },
      '/admin/audit-logs': {
        get: { summary: 'Admin : journal d\'audit des actions', responses: { '200': { description: 'Journal d\'audit' } } },
      },
    },
  };
}
