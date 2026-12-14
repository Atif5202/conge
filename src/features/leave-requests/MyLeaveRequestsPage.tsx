import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NavTab } from '../../app/navigation';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { LeaveRequestItem, PaginatedResult } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { buildMonthFilterOptions, formatIsoDateLabel } from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';
import { BalanceOverview } from '../balances/BalanceOverview';
import { DashboardBentoCards } from './components/DashboardBentoCards';
import { LeaveStatsChart } from './components/LeaveStatsChart';
import { QuickActionsGrid } from './components/QuickActionsGrid';
import { LeaveRequestForm } from './LeaveRequestForm';

interface MyLeaveRequestsPageProps {
  onNavigate?: (tab: NavTab) => void;
}

export function MyLeaveRequestsPage({ onNavigate }: MyLeaveRequestsPageProps) {
  const messages = getMessages('fr');
  const { user, balanceDays, refreshProfile } = useAuth();
  const [month, setMonth] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [requests, setRequests] = useState<PaginatedResult<LeaveRequestItem> | null>(null);
  const [summaryRequests, setSummaryRequests] = useState<LeaveRequestItem[]>([]);
  const [monthlyAccrualDays, setMonthlyAccrualDays] = useState<number>(2);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<number>(0);
  const requestsAbortRef = useRef<AbortController | null>(null);
  const summaryAbortRef = useRef<AbortController | null>(null);

  const monthOptions = useMemo(() => buildMonthFilterOptions(), []);

  const loadRequests = useCallback(async () => {
    requestsAbortRef.current?.abort();
    const controller = new AbortController();
    requestsAbortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '8' });
      if (month) {
        params.set('month', month);
      }
      const res = await apiRequest<PaginatedResult<LeaveRequestItem>>(
        `/leave-requests?${params.toString()}`,
        { signal: controller.signal },
      );
      setRequests(res);
    } catch (err) {
      if (isAbortError(err)) {
        return;
      }
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      if (requestsAbortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [month, page, messages.app.unexpectedError]);

  const loadSummary = useCallback(async () => {
    summaryAbortRef.current?.abort();
    const controller = new AbortController();
    summaryAbortRef.current = controller;

    try {
      const [allRes, balRes] = await Promise.all([
        apiRequest<PaginatedResult<LeaveRequestItem>>('/leave-requests?page=1&pageSize=50', {
          signal: controller.signal,
        }),
        apiRequest<{ availableDays: number; monthlyAccrualDays: number }>(
          '/balances/me?page=1&pageSize=1',
          { signal: controller.signal },
        ),
      ]);
      setSummaryRequests(allRes.items);
      setMonthlyAccrualDays(balRes.monthlyAccrualDays);
    } catch (err) {
      if (isAbortError(err)) {
        return;
      }
      // Keep previous summary state if background refresh fails
    }
  }, []);

  useEffect(() => {
    void loadRequests();
    return () => {
      requestsAbortRef.current?.abort();
    };
  }, [loadRequests, refreshToken]);

  useEffect(() => {
    void loadSummary();
    return () => {
      summaryAbortRef.current?.abort();
    };
  }, [loadSummary, refreshToken]);

  const handleCancel = async (requestId: number) => {
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ request: LeaveRequestItem; refunded: boolean }>(
        `/leave-requests/${requestId}/cancel`,
        { method: 'POST' },
      );
      setFeedback(
        res.refunded
          ? messages.leaveRequests.cancelRefundSuccess
          : messages.leaveRequests.cancelSuccess,
      );
      setRefreshToken((v) => v + 1);
      await refreshProfile();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    }
  };

  const approvedDays = useMemo(
    () =>
      summaryRequests
        .filter((r) => r.status === 'approved')
        .reduce((acc, r) => acc + r.workingDays, 0),
    [summaryRequests],
  );

  const pendingDays = useMemo(
    () =>
      summaryRequests
        .filter((r) => r.status === 'pending')
        .reduce((acc, r) => acc + r.workingDays, 0),
    [summaryRequests],
  );

  const scrollToId = (elementId: string, focusInputId?: string) => {
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (focusInputId) {
      window.setTimeout(() => {
        const input = document.getElementById(focusInputId);
        if (input instanceof HTMLInputElement) {
          input.focus();
        }
      }, 200);
    }
  };

  const columns: TableColumn<LeaveRequestItem>[] = [
    {
      key: 'type',
      header: 'Type',
      render: (row) => <span className="font-medium">{row.leaveTypeLabel}</span>,
    },
    {
      key: 'period',
      header: 'Période',
      render: (row) => (
        <span className="font-mono-tabular text-xs">
          {formatIsoDateLabel(row.startDate)} - {formatIsoDateLabel(row.endDate)}
          {row.halfDay !== 'none' ? ` · ${messages.halfDay[row.halfDay]}` : ''}
        </span>
      ),
    },
    {
      key: 'days',
      header: 'Jours',
      align: 'right',
      render: (row) => <span className="font-mono-tabular">{row.workingDays} j</span>,
    },
    {
      key: 'status',
      header: 'Statut',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'comment',
      header: 'Commentaire',
      render: (row) => (
        <span className="text-xs text-[var(--text-secondary)]">
          {row.decisionComment || row.reason}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (row) =>
        row.status === 'pending' || row.status === 'approved' ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleCancel(row.id)}
            aria-label={`Annuler la demande du ${formatIsoDateLabel(row.startDate)}`}
          >
            {messages.leaveRequests.cancelAction}
          </Button>
        ) : (
          <span className="text-xs text-[var(--text-muted)]">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <DashboardBentoCards
        balanceDays={balanceDays}
        monthlyAccrualDays={monthlyAccrualDays}
        approvedDays={approvedDays}
        pendingDays={pendingDays}
        onStartNewRequest={() => scrollToId('nouvelle-demande', 'leave-start-date')}
      />

      <section className="grid grid-cols-1 xl:grid-cols-[1.55fr_1fr] gap-5">
        <LeaveStatsChart
          requests={summaryRequests}
          monthOptions={monthOptions}
          selectedMonth={month}
          onMonthChange={(nextMonth) => {
            setMonth(nextMonth);
            setPage(1);
          }}
        />

        <QuickActionsGrid
          role={user?.role}
          onStartNewRequest={() => scrollToId('nouvelle-demande', 'leave-start-date')}
          onScrollToHistory={() => scrollToId('balance-history')}
          onScrollToRequests={() => scrollToId('mes-demandes-liste')}
          onNavigate={onNavigate}
        />
      </section>

      <LeaveRequestForm
        availableDays={balanceDays}
        onCreated={() => {
          setRefreshToken((v) => v + 1);
          void refreshProfile();
        }}
      />

      <section id="mes-demandes-liste" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            {messages.leaveRequests.myRequestsTitle}
          </h2>
        </div>

        {error ? <Alert tone="error">{error}</Alert> : null}
        {feedback ? <Alert tone="success">{feedback}</Alert> : null}

        <DataTable
          columns={columns}
          rows={requests?.items ?? []}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage={messages.leaveRequests.myRequestsEmpty}
          page={requests?.page ?? 1}
          totalPages={requests?.totalPages ?? 1}
          total={requests?.total ?? 0}
          onPageChange={setPage}
        />
      </section>

      <BalanceOverview refreshToken={refreshToken} />
    </div>
  );
}
