import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NavTab } from '../../app/navigation';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type {
  HolidayItem,
  LeaveRequestItem,
  PaginatedResult,
} from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { buildMonthFilterOptions, formatIsoDateLabel } from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';
import { ConfirmActionModal } from './components/ConfirmActionModal';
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
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [holidaysLoading, setHolidaysLoading] = useState<boolean>(false);
  const [monthlyAccrualDays, setMonthlyAccrualDays] = useState<number>(2);
  const [balanceByType, setBalanceByType] = useState<BalanceByTypeItem[]>([]);
  const [balanceByTypeLoading, setBalanceByTypeLoading] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<number>(0);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState<boolean>(false);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const requestsAbortRef = useRef<AbortController | null>(null);
  const summaryAbortRef = useRef<AbortController | null>(null);
  const holidaysAbortRef = useRef<AbortController | null>(null);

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

  const loadHolidays = useCallback(async () => {
    holidaysAbortRef.current?.abort();
    const controller = new AbortController();
    holidaysAbortRef.current = controller;

    setHolidaysLoading(true);
    try {
      const res = await apiRequest<{ items: HolidayItem[] }>(
        '/admin/holidays',
        { signal: controller.signal },
      );
      setHolidays(res.items);
    } catch (err) {
      if (isAbortError(err)) {
        return;
      }
      // Silently ignore holiday fetch failures; dashboard remains functional
    } finally {
      if (holidaysAbortRef.current === controller) {
        setHolidaysLoading(false);
      }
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

  useEffect(() => {
    void loadHolidays();
    return () => {
      holidaysAbortRef.current?.abort();
    };
  }, [loadHolidays, refreshToken]);

  const loadBalanceByType = useCallback(async () => {
    setBalanceByTypeLoading(true);
    try {
      const res = await apiRequest<{ items: BalanceByTypeItem[] }>(
        '/balances/me/by-type',
      );
      setBalanceByType(res.items);
    } catch {
      // Silently ignore balance-by-type failures; dashboard remains functional
    } finally {
      setBalanceByTypeLoading(false);
    }
  }, []);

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

  /** Jours fériés à venir (à partir d'aujourd'hui), triés par date. */
  const today = new Date().toISOString().slice(0, 10);
  const upcomingHolidays = useMemo(() => {
    return holidays
      .filter((h) => h.holidayDate >= today)
      .sort((a, b) => a.holidayDate.localeCompare(b.holidayDate))
      .slice(0, 6);
  }, [holidays, today]);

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
      <section className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Solde par type de congé
          </h2>
        </div>
        {balanceByTypeLoading ? (
          <div className="flex items-center justify-center py-8 text-[var(--text-secondary)] text-sm">
            Chargement…
          </div>
        ) : balanceByType.length === 0 ? (
          <div className="flex items-center justify-center py-8 text-[var(--text-secondary)] text-sm">
            Aucune donnée de solde disponible.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {balanceByType.map((bt) => (
              <div
                key={bt.leaveTypeId}
                className="flex items-center justify-between gap-4 p-4 rounded-xl border border-[#eef0f4] bg-[#fafbfc]"
              >
                <div className="flex flex-col">
                  <span className="text-xs text-[var(--text-secondary)]">
                    {bt.leaveTypeLabel}
                  </span>
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    {bt.availableDays} j
                  </span>
                </div>
                <div className="w-8 h-8 rounded-full bg-[#141517]/10 flex items-center justify-center">
                  <span className="text-[10px] font-bold text-[#141517]">
                    {bt.availableDays > 0 ? '+' : '-'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Mes derniers congés + Prochains jours fériés */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div
          className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-5 sm:p-6 flex flex-col gap-4"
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
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-[#eef0f4] bg-[#fafbfc]"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium text-[#141517]">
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

        <div
          className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-5 sm:p-6 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {messages.dashboard.upcomingHolidaysTitle}
            </h2>
          </div>

          {holidaysLoading ? (
            <div className="flex-1 flex items-center justify-center text-[var(--text-secondary)] text-sm py-8">
              Chargement…
            </div>
          ) : upcomingHolidays.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-[var(--text-secondary)] text-sm py-8">
              Aucun jour férié à venir.
            </div>
          ) : (
            <div className="space-y-3 flex-1 min-h-[200px]">
              {upcomingHolidays.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-[#eef0f4] bg-[#fafbfc]"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium text-[#141517]">{h.label}</span>
                    <span className="text-xs text-[var(--text-secondary)] font-mono-tabular">
                      {formatIsoDateLabel(h.holidayDate)}
                    </span>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    Dans {Math.ceil(
                      (new Date(`${h.holidayDate}T00:00:00.000Z`).getTime() -
                        new Date(`${today}T00:00:00.000Z`).getTime()) /
                        (1000 * 60 * 60 * 24),
                    )} j
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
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
