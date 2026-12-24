import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NavTab } from '../../app/navigation';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type {
  LeaveRequestItem,
  PaginatedResult,
} from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { buildMonthFilterOptions, formatIsoDateLabel } from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';
import { ConfirmActionModal } from '../../shared/ui/ConfirmActionModal';
import { BalanceOverview } from '../balances/BalanceOverview';
import { DashboardBentoCards } from './components/DashboardBentoCards';
import { LeaveRequestForm } from './LeaveRequestForm';

interface BalanceByTypeItem {
  leaveTypeId: number;
  leaveTypeCode: string;
  leaveTypeLabel: string;
  availableDays: number;
}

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
  const [balanceByType, setBalanceByType] = useState<BalanceByTypeItem[]>([]);
  const [balanceByTypeLoading, setBalanceByTypeLoading] = useState<boolean>(false);
  const [balanceByTypeError, setBalanceByTypeError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<number>(0);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState<boolean>(false);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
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
        `/leave-requests/mine?${params.toString()}`,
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
        apiRequest<PaginatedResult<LeaveRequestItem>>(
          '/leave-requests/mine?page=1&pageSize=100',
          { signal: controller.signal },
        ),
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
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    }
  }, [messages.app.unexpectedError]);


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


  const loadBalanceByType = useCallback(async () => {
    setBalanceByTypeLoading(true);
    try {
      const res = await apiRequest<{ items: BalanceByTypeItem[] }>(
        '/balances/me/by-type',
      );
      setBalanceByType(res.items);
      setBalanceByTypeError(null);
    } catch (err) {
      setBalanceByTypeError(
        err instanceof ApiRequestError ? err.message : messages.app.unexpectedError,
      );
    } finally {
      setBalanceByTypeLoading(false);
    }
  }, [messages.app.unexpectedError]);

  useEffect(() => {
    void loadBalanceByType();
  }, [loadBalanceByType, refreshToken]);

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

  const handleConfirmCancel = (requestId: number) => {
    setConfirmCancelId(requestId);
    setConfirmCancelOpen(true);
  };

  const handleConfirmCancelConfirmed = async () => {
    if (confirmCancelId === null) return;
    setConfirmCancelOpen(false);
    setConfirmCancelId(null);
    await handleCancel(confirmCancelId);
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

  /** Les 5 congés les plus récents (par date de début décroissante). */
  const recentRequests = useMemo(() => {
    return [...summaryRequests]
      .sort((a, b) => b.startDate.localeCompare(a.startDate))
      .slice(0, 5);
  }, [summaryRequests]);


  const scrollToId = (elementId: string, focusInputId?: string) => {
    const el = document.getElementById(elementId);
    if (el) {
      const main = el.closest('main');
      if (main && main.scrollHeight > main.clientHeight) {
        const top = el.getBoundingClientRect().top - main.getBoundingClientRect().top;
        main.scrollTo({
          top: main.scrollTop + top - 16,
          behavior: 'smooth',
        });
      } else {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
    if (focusInputId) {
      window.setTimeout(() => {
        const input = document.getElementById(focusInputId);
        if (input instanceof HTMLInputElement) {
          input.focus({ preventScroll: true });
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
            icon={<ActionIcon name="cancel" />}
            variant="secondary"
            size="sm"
            onClick={() => handleConfirmCancel(row.id)}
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

      {/* Solde par type de congé */}
      <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Solde par type de congé
          </h2>
        </div>
        {balanceByTypeLoading ? (
          <div className="flex items-center justify-center py-8 text-[var(--text-secondary)] text-sm">
            Chargement…
          </div>
        ) : balanceByTypeError ? (
          <Alert tone="error">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>{balanceByTypeError}</span>
              <Button icon={<ActionIcon name="retry" />} variant="secondary" size="sm" onClick={() => void loadBalanceByType()}>
                Réessayer
              </Button>
            </div>
          </Alert>
        ) : balanceByType.length === 0 ? (
          <div className="flex items-center justify-center py-8 text-[var(--text-secondary)] text-sm">
            Aucune donnée de solde disponible.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {balanceByType.map((bt) => (
              <div
                key={bt.leaveTypeId}
                className="flex items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
              >
                <div className="flex flex-col">
                  <span className="text-xs text-[var(--text-secondary)]">
                    {bt.leaveTypeLabel}
                  </span>
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    {bt.availableDays} j
                  </span>
                </div>
                <div className="w-8 h-8 rounded-full bg-[var(--accent-primary)]/10 flex items-center justify-center">
                  <span className="text-[10px] font-bold text-[var(--text-primary)]">
                    {bt.availableDays > 0 ? '+' : '-'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Mes derniers congés */}
      <section className="grid grid-cols-1 gap-5">
        <div
          className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {messages.dashboard.lastLeaveTitle}
            </h2>
          </div>

          {recentRequests.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-[var(--text-secondary)] text-sm py-8">
              Aucune demande de congé pour le moment.
            </div>
          ) : (
            <div className="space-y-3 flex-1 min-h-[200px]">
              {recentRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium text-[var(--text-primary)]">
                      {req.leaveTypeLabel}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)] font-mono-tabular">
                      {formatIsoDateLabel(req.startDate)} → {formatIsoDateLabel(req.endDate)}
                      {req.halfDay !== 'none' ? ` (${messages.halfDay[req.halfDay]})` : ''}
                    </span>
                  </div>
                  <StatusBadge status={req.status} />
                </div>
              ))}
            </div>
          )}
        </div>

      </section>

      <BalanceOverview refreshToken={refreshToken} />

      <LeaveRequestForm
        availableDays={balanceDays}
        onCreated={() => setRefreshToken((value) => value + 1)}
      />

      {/* Confirm Cancel Modal */}
      <ConfirmActionModal
        open={confirmCancelOpen}
        title="Annuler la demande"
        message="Êtes-vous sûr de vouloir annuler cette demande de congé ?"
        confirmLabel="Oui, annuler"
        cancelLabel="Non, garder"
        onConfirm={handleConfirmCancelConfirmed}
        onClose={() => setConfirmCancelOpen(false)}
      />
    </div>
  );
}
