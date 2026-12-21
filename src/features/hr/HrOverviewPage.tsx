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
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Select } from '../../shared/ui/Select';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import {
  buildMonthFilterOptions,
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

      const [balRes, reqRes, historyRes] = await Promise.all([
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
      ]);
      setBalances(balRes);
      setRequests(reqRes);
      setHistory(historyRes);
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
    </div>
  );
}
