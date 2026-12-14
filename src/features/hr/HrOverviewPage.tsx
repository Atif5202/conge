import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { getMessages } from '../../shared/i18n';
import type { BalanceSummary, LeaveRequestItem, PaginatedResult } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Select } from '../../shared/ui/Select';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { buildMonthFilterOptions, formatIsoDateLabel } from '../../shared/working-days';

export function HrOverviewPage() {
  const messages = getMessages('fr');
  const [matricule, setMatricule] = useState('');
  const debouncedMatricule = useDebouncedValue(matricule, 250);
  const [month, setMonth] = useState('');
  const [balPage, setBalPage] = useState(1);
  const [reqPage, setReqPage] = useState(1);
  const [balances, setBalances] = useState<PaginatedResult<BalanceSummary> | null>(null);
  const [requests, setRequests] = useState<PaginatedResult<LeaveRequestItem> | null>(null);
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
      if (debouncedMatricule.trim()) {
        balParams.set('matricule', debouncedMatricule.trim());
        reqParams.set('matricule', debouncedMatricule.trim());
      }
      if (month) {
        reqParams.set('month', month);
      }

      const [balRes, reqRes] = await Promise.all([
        apiRequest<PaginatedResult<BalanceSummary>>(`/hr/balances?${balParams.toString()}`, {
          signal: controller.signal,
        }),
        apiRequest<PaginatedResult<LeaveRequestItem>>(`/hr/requests?${reqParams.toString()}`, {
          signal: controller.signal,
        }),
      ]);
      setBalances(balRes);
      setRequests(reqRes);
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
  }, [debouncedMatricule, month, balPage, reqPage, messages.app.unexpectedError]);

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

  const requestColumns: TableColumn<LeaveRequestItem>[] = [
    {
      key: 'matricule',
      header: 'Matricule',
      render: (row) => <span className="font-mono-tabular font-medium">{row.matricule}</span>,
    },
    { key: 'agentName', header: 'Agent', render: (row) => <span>{row.agentName}</span> },
    { key: 'type', header: 'Type', render: (row) => <span>{row.leaveTypeLabel}</span> },
    {
      key: 'period',
      header: 'Période',
      render: (row) => (
        <span className="font-mono-tabular text-xs">
          {formatIsoDateLabel(row.startDate)} - {formatIsoDateLabel(row.endDate)}
        </span>
      ),
    },
    {
      key: 'days',
      header: 'Jours',
      align: 'right',
      render: (row) => <span className="font-mono-tabular">{row.workingDays} j</span>,
    },
    { key: 'status', header: 'Statut', render: (row) => <StatusBadge status={row.status} /> },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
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
        <DataTable
          columns={requestColumns}
          rows={requests?.items ?? []}
          rowKey={(row) => row.id}
          loading={loading}
          page={requests?.page ?? 1}
          totalPages={requests?.totalPages ?? 1}
          total={requests?.total ?? 0}
          onPageChange={setReqPage}
        />
      </section>
    </div>
  );
}
