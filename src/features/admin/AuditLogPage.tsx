import { useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiRequestError, getAuthToken, isAbortError } from '../../shared/api/http-client';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { getMessages } from '../../shared/i18n';
import type { AuditLogItem, PaginatedResult } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { formatUtcTimestampInTimeZone } from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';

const AUDIT_ACTION_LABELS: Record<string, string> = {
  login_success: 'Connexion réussie',
  account_locked: 'Compte verrouillé',
  password_reset_requested: 'Demande de réinitialisation',
  password_reset_confirmed: 'Mot de passe réinitialisé',
  password_changed: 'Mot de passe modifié',
  user_created: 'Utilisateur créé',
  user_created_by_hr: 'Agent créé par RH',
  user_updated: 'Utilisateur modifié',
  user_password_reset: 'Mot de passe réinitialisé (admin)',
  team_created: 'Équipe créée',
  team_updated: 'Équipe modifiée',
  team_members_updated: 'Membres d’équipe modifiés',
  team_deleted: 'Équipe supprimée',
  holiday_created: 'Jour férié ajouté',
  holiday_updated: 'Jour férié modifié',
  holiday_deleted: 'Jour férié supprimé',
  legal_holidays_imported: 'Jours fériés importés',
  config_monthly_accrual_updated: 'Acquisition mensuelle modifiée',
  company_settings_updated: 'Paramètres société modifiés',
  approval_workflow_config_updated: 'Workflow de validation modifié',
  establishment_created: 'Établissement créé',
  monthly_accrual_run: 'Crédit mensuel exécuté',
  manual_balance_adjustment: 'Ajustement manuel de solde',
  leave_request_created: 'Demande créée',
  leave_request_updated: 'Demande modifiée',
  leave_request_cancelled: 'Demande annulée',
  leave_request_approved: 'Demande validée',
  leave_request_rejected: 'Demande refusée',
};

function formatAuditAction(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action.replace(/_/g, ' ');
}

export function AuditLogPage() {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [data, setData] = useState<PaginatedResult<AuditLogItem>>({
    items: [], total: 0, page: 1, pageSize: 25, totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '25' });
      if (debouncedSearch.trim()) params.set('matricule', debouncedSearch.trim());
      setData(await apiRequest<PaginatedResult<AuditLogItem>>(`/admin/audit-logs?${params.toString()}`));
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
      }
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, messages.app.unexpectedError]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns: TableColumn<AuditLogItem>[] = [
    {
      key: 'createdAtUtc',
      header: 'Date',
      render: (row) => (
        <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
          {formatUtcTimestampInTimeZone(row.createdAtUtc, user?.timeZone ?? 'Europe/Paris')}
        </span>
      ),
    },
    {
      key: 'actorMatricule',
      header: 'Acteur',
      render: (row) => <span className="font-medium">{row.actorMatricule || 'Système'}</span>,
    },
    {
      key: 'action',
      header: 'Action',
      render: (row) => (
        <span className="inline-flex items-center rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--text-primary)]">
          {formatAuditAction(row.action)}
        </span>
      ),
    },
    {
      key: 'target',
      header: 'Cible',
      render: (row) => <span className="text-xs">{row.targetType} #{row.targetId}</span>,
    },
    { key: 'details', header: 'Détails', noWrap: false, render: (row) => <span className="text-xs">{row.details}</span> },
  ];

  const exportCsv = async () => {
    setError(null);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch.trim()) params.set('matricule', debouncedSearch.trim());
      const query = params.toString();
      const res = await fetch(`/api/admin/audit-logs/export${query ? `?${query}` : ''}`, {
        headers: { Authorization: `Bearer ${getAuthToken() ?? ''}` },
      });
      if (!res.ok) {
        throw new Error('Échec de l’export du journal d’audit.');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'journal-audit.csv';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Journal d’audit</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Historique horodaté des actions sensibles de votre établissement.
          </p>
        </div>
        <Button icon={null} variant="secondary" size="sm" onClick={() => void exportCsv()}>
          Exporter le journal (CSV)
        </Button>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-64">
          <Input label="Filtrer par matricule" value={search} onChange={(e) => { setPage(1); setSearch(e.target.value); }} />
        </div>
        <span className="text-xs text-[var(--text-secondary)] pb-2">{data.total} entrée(s)</span>
      </div>

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <DataTable
          columns={columns}
          rows={data.items}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Aucune entrée dans le journal d’audit."
        />
      </div>

      {data.totalPages > 1 ? (
        <div className="flex items-center justify-end gap-2">
          <Button icon={null} variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Précédent
          </Button>
          <span className="text-xs text-[var(--text-secondary)]">Page {page} / {data.totalPages}</span>
          <Button icon={null} variant="secondary" size="sm" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
            Suivant
          </Button>
        </div>
      ) : null}
    </div>
  );
}
