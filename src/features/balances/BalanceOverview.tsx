import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, ApiRequestError } from '../../shared/api/http-client';
import { formatMessage, getMessages } from '../../shared/i18n';
import type { BalanceTransactionItem, PaginatedResult } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Select } from '../../shared/ui/Select';
import {
  buildMonthFilterOptions,
  formatUtcTimestampInTimeZone,
} from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';

interface BalanceOverviewResponse {
  availableDays: number;
  monthlyAccrualDays: number;
  transactions: PaginatedResult<BalanceTransactionItem>;
}

interface BalanceOverviewProps {
  refreshToken: number;
}

export function BalanceOverview({ refreshToken }: BalanceOverviewProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [month, setMonth] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [data, setData] = useState<BalanceOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const monthOptions = useMemo(() => buildMonthFilterOptions(), []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '8' });
      if (month) {
        params.set('month', month);
      }
      const res = await apiRequest<BalanceOverviewResponse>(`/balances/me?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setLoading(false);
    }
  }, [month, page, messages.app.unexpectedError]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, refreshToken]);

  const columns: TableColumn<BalanceTransactionItem>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (row) => (
        <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
          {formatUtcTimestampInTimeZone(row.createdAtUtc, user?.timeZone ?? 'Europe/Paris')}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Mouvement',
      render: (row) => <span className="font-medium">{messages.balances.txTypes[row.transactionType]}</span>,
    },
    {
      key: 'description',
      header: 'Détail',
      render: (row) => <span className="text-[var(--text-secondary)]">{row.description}</span>,
    },
    {
      key: 'delta',
      header: 'Variation',
      align: 'right',
      render: (row) => (
        <span
          className={`font-mono-tabular font-semibold ${
            row.daysDelta >= 0 ? 'text-[var(--status-success)]' : 'text-[var(--status-error)]'
          }`}
        >
          {row.daysDelta > 0 ? `+${row.daysDelta}` : row.daysDelta} j
        </span>
      ),
    },
    {
      key: 'after',
      header: 'Solde après',
      align: 'right',
      render: (row) => <span className="font-mono-tabular font-semibold">{row.balanceAfter} j</span>,
    },
  ];

  return (
    <section id="balance-history" className="space-y-4">
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {messages.balances.historyTitle}
          </h3>
          {data ? (
            <p className="text-xs text-[var(--text-secondary)]">
              {formatMessage(messages.balances.accrualRuleNote, {
                rate: data.monthlyAccrualDays,
              })}
            </p>
          ) : null}
        </div>
        <div className="w-full sm:w-56">
          <Select
            label={messages.app.monthFilterLabel}
            value={month}
            placeholderOption={messages.app.allMonths}
            options={monthOptions}
            onChange={(e) => {
              setMonth(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <DataTable
        columns={columns}
        rows={data?.transactions.items ?? []}
        rowKey={(row) => row.id}
        loading={loading}
        emptyMessage={messages.balances.historyEmpty}
        page={data?.transactions.page ?? 1}
        totalPages={data?.transactions.totalPages ?? 1}
        total={data?.transactions.total ?? 0}
        onPageChange={setPage}
      />
    </section>
  );
}
