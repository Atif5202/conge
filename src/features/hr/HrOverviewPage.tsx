import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { getMessages } from '../../shared/i18n';
import type {
  BalanceSummary,
  BalanceTransactionItem,
  LeaveRequestItem,
  PaginatedResult,
} from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { Modal } from '../../shared/ui/Modal';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Select } from '../../shared/ui/Select';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import {
  buildMonthFilterOptions,
  formatIsoDateLabel,
  formatUtcTimestampInTimeZone,
} from '../../shared/working-days';
import { LeaveRequestTable } from '../leave-requests/components/LeaveRequestTable';

export function HrOverviewPage() {
  const messages = getMessages('fr');
  const [matricule, setMatricule] = useState('');
  const debouncedMatricule = useDebouncedValue(matricule, 250);
  const [month, setMonth] = useState('');
  const [balPage, setBalPage] = useState(1);
  const [reqPage, setReqPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [balances, setBalances] = useState<PaginatedResult<BalanceSummary> | null>(null);
  const [requests, setRequests] = useState<PaginatedResult<LeaveRequestItem> | null>(null);
  const [history, setHistory] = useState<PaginatedResult<BalanceTransactionItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Création d'agent par le RH
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [createMatricule, setCreateMatricule] = useState<string>('');
  const [createFirstName, setCreateFirstName] = useState<string>('');
  const [createLastName, setCreateLastName] = useState<string>('');
  const [createEmail, setCreateEmail] = useState<string>('');
  const [createTeamId, setCreateTeamId] = useState<number | null>(null);
  const [createTimeZone, setCreateTimeZone] = useState<string>('Europe/Paris');
  const [createPassword, setCreatePassword] = useState<string>('');
  const [createLoading, setCreateLoading] = useState<boolean>(false);
  const [teams, setTeams] = useState<Array<{ id: number; name: string }>>([]);

  const monthOptions = useMemo(() => buildMonthFilterOptions(), []);

  const loadData = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const balParams = new URLSearchParams({ page: String(balPage), pageSize: '8' });
      const reqParams = new URLSearchParams({ page: String(reqPage), pageSize: '8' });
      const historyParams = new URLSearchParams({ page: String(historyPage), pageSize: '8' });
      if (debouncedMatricule.trim()) {
        balParams.set('matricule', debouncedMatricule.trim());
        reqParams.set('matricule', debouncedMatricule.trim());
        historyParams.set('matricule', debouncedMatricule.trim());
      }
      if (month) {
        reqParams.set('month', month);
        historyParams.set('month', month);
      }

      const [balRes, reqRes, historyRes, teamRes] = await Promise.all([
        apiRequest<PaginatedResult<BalanceSummary>>(`/hr/balances?${balParams.toString()}`, {
          signal: controller.signal,
        }),
        apiRequest<PaginatedResult<LeaveRequestItem>>(`/hr/requests?${reqParams.toString()}`, {
          signal: controller.signal,
        }),
        apiRequest<PaginatedResult<BalanceTransactionItem>>(
          `/hr/history?${historyParams.toString()}`,
          { signal: controller.signal },
        ),
        apiRequest<{ items: Array<{ id: number; name: string }> }>('/hr/teams', {
          signal: controller.signal,
        }),
      ]);
      setBalances(balRes);
      setRequests(reqRes);
      setHistory(historyRes);
      setTeams(teamRes.items);
    } catch (err) {
      if (isAbortError(err)) {
        return;
      }
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [debouncedMatricule, month, balPage, reqPage, historyPage, messages.app.unexpectedError]);

  const handleCreateAgent = async () => {
    if (!createMatricule.trim() || !createFirstName.trim() || !createLastName.trim() || !createEmail.trim() || !createPassword.trim()) {
      setError('Veuillez remplir tous les champs obligatoires.');
      return;
    }
    if (createTeamId === null) {
      setError('Sélectionnez une équipe.');
      return;
    }
    if (createPassword.length < 8) {
      setError('Le mot de passe initial doit contenir au moins 8 caractères.');
      return;
    }
    setError(null);
    setCreateLoading(true);
    try {
      await apiRequest('/hr/users', {
        method: 'POST',
        body: JSON.stringify({
          matricule: createMatricule.trim(),
          firstName: createFirstName.trim(),
          lastName: createLastName.trim(),
          email: createEmail.trim(),
          teamId: createTeamId,
          timeZone: createTimeZone,
          initialPassword: createPassword,
        }),
      });
      setCreateModalOpen(false);
      setCreateMatricule('');
      setCreateFirstName('');
      setCreateLastName('');
      setCreateEmail('');
      setCreateTeamId(null);
      setCreateTimeZone('Europe/Paris');
      setCreatePassword('');
      void loadData();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setCreateLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadData]);

  const balanceColumns: TableColumn<BalanceSummary>[] = [
    {
      key: 'matricule',
      header: 'Matricule',
      render: (row) => <span className="font-mono-tabular font-medium">{row.matricule}</span>,
    },
    { key: 'agentName', header: 'Agent', render: (row) => <span>{row.agentName}</span> },
    {
      key: 'team',
      header: 'Équipe',
      render: (row) => <span className="text-[var(--text-secondary)]">{row.teamName ?? '—'}</span>,
    },
    {
      key: 'hireDate',
      header: 'Date d’embauche',
      render: (row) => (
        <span className="text-[var(--text-secondary)]">{row.hireDate ? formatIsoDateLabel(row.hireDate) : '—'}</span>
      ),
    },
    {
      key: 'availableDays',
      header: 'Solde disponible',
      align: 'right',
      render: (row) => <span className="font-mono-tabular font-semibold">{row.availableDays} j</span>,
    },
  ];

  const historyColumns: TableColumn<BalanceTransactionItem>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (row) => (
        <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
          {formatUtcTimestampInTimeZone(row.createdAtUtc, 'Europe/Paris')}
        </span>
      ),
    },
    {
      key: 'matricule',
      header: 'Matricule',
      render: (row) => <span className="font-mono-tabular">{row.matricule}</span>,
    },
    { key: 'agent', header: 'Agent', render: (row) => <span>{row.agentName}</span> },
    {
      key: 'type',
      header: 'Type',
      render: (row) => <span>{messages.balances.txTypes[row.transactionType]}</span>,
    },
    {
      key: 'delta',
      header: 'Variation',
      align: 'right',
      render: (row) => (
        <span className="font-mono-tabular">
          {row.daysDelta > 0 ? `+${row.daysDelta}` : row.daysDelta} j
        </span>
      ),
    },
    {
      key: 'balance',
      header: 'Solde après',
      align: 'right',
      render: (row) => <span className="font-mono-tabular">{row.balanceAfter} j</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">{messages.hr.title}</h2>
        <div className="flex items-center gap-2">
          <Button
            icon={<ActionIcon name="add-user" />}
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setCreateModalOpen(true)}
          >
            {messages.hr.createAgentButton}
          </Button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full md:w-auto">
          <Input
            label={messages.admin.searchLabel}
            placeholder={messages.hr.searchPlaceholder}
            value={matricule}
            onChange={(e) => {
              setMatricule(e.target.value);
              setBalPage(1);
              setReqPage(1);
              setHistoryPage(1);
            }}
          />
          <Select
            label={messages.app.monthFilterLabel}
            value={month}
            placeholderOption={messages.app.allMonths}
            options={monthOptions}
            onChange={(e) => {
              setMonth(e.target.value);
              setReqPage(1);
              setHistoryPage(1);
            }}
          />
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {messages.hr.balancesTitle}
        </h3>
        <DataTable
          columns={balanceColumns}
          rows={balances?.items ?? []}
          rowKey={(row) => row.userId}
          loading={loading}
          page={balances?.page ?? 1}
          totalPages={balances?.totalPages ?? 1}
          total={balances?.total ?? 0}
          onPageChange={setBalPage}
        />
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {messages.hr.requestsTitle}
        </h3>
        {/* Table partagée : toutes les demandes (vue RH) */}
        <LeaveRequestTable
          rows={requests?.items ?? []}
          role="hr"
          loading={loading}
          page={requests?.page ?? 1}
          totalPages={requests?.totalPages ?? 1}
          total={requests?.total ?? 0}
          onPageChange={setReqPage}
        />
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {messages.balances.historyTitle}
        </h3>
        <DataTable
          columns={historyColumns}
          rows={history?.items ?? []}
          rowKey={(row) => row.id}
          loading={loading}
          page={history?.page ?? 1}
          totalPages={history?.totalPages ?? 1}
          total={history?.total ?? 0}
          onPageChange={setHistoryPage}
        />
      </section>

      {/* Création d'agents par le RH */}
      <Modal
        open={createModalOpen}
        title="Créer un agent"
        onClose={() => setCreateModalOpen(false)}
      >
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void handleCreateAgent(); }}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label htmlFor="hr-create-matricule" className="text-xs font-medium text-[var(--text-secondary)] block">Matricule</label>
              <input id="hr-create-matricule" type="text" value={createMatricule} onChange={(e) => setCreateMatricule(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm" required />
            </div>
            <div className="space-y-1">
              <label htmlFor="hr-create-first-name" className="text-xs font-medium text-[var(--text-secondary)] block">Prénom</label>
              <input id="hr-create-first-name" type="text" value={createFirstName} onChange={(e) => setCreateFirstName(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm" required />
            </div>
            <div className="space-y-1">
              <label htmlFor="hr-create-last-name" className="text-xs font-medium text-[var(--text-secondary)] block">Nom</label>
              <input id="hr-create-last-name" type="text" value={createLastName} onChange={(e) => setCreateLastName(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm" required />
            </div>
            <div className="space-y-1 lg:col-span-2">
              <label htmlFor="hr-create-email" className="text-xs font-medium text-[var(--text-secondary)] block">E-mail</label>
              <input id="hr-create-email" type="email" value={createEmail} onChange={(e) => setCreateEmail(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm" required />
            </div>
            <div className="space-y-1">
              <label htmlFor="hr-create-team" className="text-xs font-medium text-[var(--text-secondary)] block">Équipe</label>
              <select id="hr-create-team" value={createTeamId ?? ''} onChange={(e) => setCreateTeamId(e.target.value ? Number(e.target.value) : null)} className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm" required>
                <option value="">Sélectionnez une équipe</option>
                {teams.map((t) => (<option key={t.id} value={String(t.id)}>{t.name}</option>))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="hr-create-timezone" className="text-xs font-medium text-[var(--text-secondary)] block">Fuseau horaire</label>
              <input id="hr-create-timezone" type="text" value={createTimeZone} onChange={(e) => setCreateTimeZone(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm" required />
            </div>
            <div className="space-y-1 lg:col-span-2">
              <label htmlFor="hr-create-password" className="text-xs font-medium text-[var(--text-secondary)] block">Mot de passe initial</label>
              <input id="hr-create-password" type="password" minLength={8} value={createPassword} onChange={(e) => setCreatePassword(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm" required />
            </div>
          </div>
          <div className="pt-4 flex items-center justify-end gap-2">
            <Button icon={<ActionIcon name="cancel" />} type="button" variant="secondary" size="sm" onClick={() => setCreateModalOpen(false)} disabled={createLoading}>Annuler</Button>
            <Button icon={<ActionIcon name="add-user" />} type="submit" variant="danger" size="sm" disabled={createLoading}>{createLoading ? 'Création…' : "Créer l'agent"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
