import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { BalanceSummary, LeaveRequestItem, PaginatedResult } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { formatIsoDateLabel } from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';
import { LeaveRequestTable } from '../leave-requests/components/LeaveRequestTable';

interface AdminDashboardPageProps {}

export function AdminDashboardPage({}: AdminDashboardPageProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();

  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(10);
  const [balances, setBalances] = useState<PaginatedResult<BalanceSummary> | null>(null);
  const [requests, setRequests] = useState<PaginatedResult<LeaveRequestItem> | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadData = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const [balRes, reqRes] = await Promise.all([
        apiRequest<PaginatedResult<BalanceSummary>>(
          `/admin/balances?page=1&pageSize=100`,
          { signal: controller.signal },
        ),
        apiRequest<PaginatedResult<LeaveRequestItem>>(
          `/admin/requests?page=1&pageSize=100`,
          { signal: controller.signal },
        ),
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
  }, []);

  useEffect(() => {
    void loadData();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadData]);

  const totalAgents = balances?.total ?? 0;
  const totalRequests = requests?.total ?? 0;
  const pendingRequests = balances?.items
    ? requests?.items.filter((r) => r.status === 'pending').length ?? 0
    : 0;
  const approvedRequests = requests?.items.filter((r) => r.status === 'approved').length ?? 0;
  const rejectedRequests = requests?.items.filter((r) => r.status === 'rejected').length ?? 0;

  const statCards = [
    {
      label: messages.admin.totalAgentsLabel,
      value: String(totalAgents),
      color: 'bg-[var(--pastel-ice)]',
      iconColor: 'text-[var(--pastel-ice-bar)]',
    },
    {
      label: messages.admin.totalRequestsLabel,
      value: String(totalRequests),
      color: 'bg-[var(--pastel-lavender)]',
      iconColor: 'text-[var(--pastel-lavender-bar)]',
    },
    {
      label: messages.admin.pendingRequestsLabel,
      value: String(pendingRequests),
      color: 'bg-[#fef3c7]',
      iconColor: 'text-[#f59e0b]',
    },
    {
      label: messages.admin.approvedRequestsLabel,
      value: String(approvedRequests),
      color: 'bg-[#dcfce7]',
      iconColor: 'text-[#22c55e]',
    },
    {
      label: messages.admin.rejectedRequestsLabel,
      value: String(rejectedRequests),
      color: 'bg-[#fee2e2]',
      iconColor: 'text-[#ef4444]',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            {messages.admin.dashboardTitle}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Vue d'ensemble des congés et des agents.
          </p>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {/* Stat cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className={`rounded-[24px] p-6 ${card.color} flex flex-col`}
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
              {card.label}
            </div>
            <div className="text-3xl font-bold font-mono-tabular text-[var(--text-primary)]">
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Recent requests */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Dernières demandes
        </h2>
        <LeaveRequestTable
          rows={requests?.items ?? []}
          role="admin"
          loading={loading}
          emptyMessage="Aucune demande trouvée."
        />
      </section>
    </div>
  );
}
