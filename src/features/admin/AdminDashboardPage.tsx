import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Clock, FileText, Users, CheckCircle2 } from 'lucide-react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { LeaveRequestItem, LeaveStatus, PaginatedResult } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { LeaveRequestTable } from '../leave-requests/components/LeaveRequestTable';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  users: Users,
  file: FileText,
  clock: Clock,
  check: CheckCircle2,
};

interface LeaveTypeCount {
  label: string;
  count: number;
  color: string;
}

interface AdminDashboardSummary {
  totalAgents: number;
  totalManagers: number;
  totalRequests: number;
  requestsByStatus: Record<LeaveStatus, number>;
  leaveTypeCounts: Array<{ label: string; count: number }>;
}

interface AdminDashboardPageProps {}

export function AdminDashboardPage({}: AdminDashboardPageProps) {
  const messages = getMessages('fr');

  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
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
      const [summaryRes, reqRes] = await Promise.all([
        apiRequest<AdminDashboardSummary>('/admin/dashboard-summary', {
          signal: controller.signal,
        }),
        apiRequest<PaginatedResult<LeaveRequestItem>>('/admin/requests?page=1&pageSize=10', {
          signal: controller.signal,
        }),
      ]);
      setSummary(summaryRes);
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
  }, [messages.app.unexpectedError]);

  useEffect(() => {
    void loadData();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadData]);

  const totalAgents = summary?.totalAgents ?? 0;
  const totalManagers = summary?.totalManagers ?? 0;
  const totalRequests = summary?.totalRequests ?? 0;
  const requestsByStatus = summary?.requestsByStatus;
  const pendingRequests = requestsByStatus?.pending ?? 0;
  const leaveTypeCounts = useMemo<LeaveTypeCount[]>(() => {
    const colorMap: Record<string, string> = {
      'Congé payé': '#4f46e5',
      'Permission exceptionnelle': '#22c55e',
      'Permission maladie': '#f59e0b',
    };

    return (summary?.leaveTypeCounts ?? []).map(({ label, count }) => ({
      label,
      count,
      color: colorMap[label] ?? '#9ca3af',
    }));
  }, [summary]);

  const statCards = [
    {
      label: messages.admin.totalAgentsLabel,
      value: String(totalAgents),
      sub: 'Agents actifs',
      color: 'bg-[#ddf4ea]',
      icon: 'users',
    },
    {
      label: 'Managers',
      value: String(totalManagers),
      sub: 'Managers actifs',
      color: 'bg-[#eef2ff]',
      icon: 'check',
    },
    {
      label: messages.admin.totalRequestsLabel,
      value: String(totalRequests),
      sub: 'Demandes',
      color: 'bg-[#dbeafe]',
      icon: 'file',
    },
    {
      label: messages.admin.pendingRequestsLabel,
      value: String(pendingRequests),
      sub: 'À examiner',
      color: 'bg-[#fde6e6]',
      icon: 'clock',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            {messages.admin.dashboardTitle}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Vue d'ensemble de l'activité de la plateforme.
          </p>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {/* Stat cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = ICONS[card.icon];
          return (
            <div
              key={card.label}
              className={`rounded-[24px] p-5 ${card.color} flex items-start justify-between gap-4`}
            >
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                  {card.label}
                </div>
                <div className="text-3xl font-bold font-mono-tabular text-[var(--text-primary)]">
                  {card.value}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                  {card.sub}
                </div>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface)]/80 text-[var(--text-primary)] shadow-sm">
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Graph cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Répartition des congés
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Demandes par type de congé (réelles)
              </p>
            </div>
          </div>
          <div className="flex items-center justify-center h-64">
            <div className="relative h-48 w-48">
              <svg className="w-full h-full" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="42" fill="none" stroke="var(--border-hairline)" strokeWidth="8" />
                {leaveTypeCounts.map((item, idx) => {
                  const sweep = (item.count / Math.max(1, totalRequests)) * 360;
                  const previousSweep = leaveTypeCounts
                    .slice(0, idx)
                    .reduce((acc, it) => acc + (it.count / Math.max(1, totalRequests)) * 360, 0);
                  return (
                    <circle
                      key={item.label}
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke={item.color}
                      strokeWidth="8"
                      strokeDasharray={`${(sweep / 360) * 264} 264`}
                      strokeDashoffset={previousSweep}
                      strokeLinecap="round"
                      transform={`rotate(${-90} 50 50)`}
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold font-mono-tabular text-[var(--text-primary)]">
                  {totalRequests}
                </span>
                <span className="text-[10px] text-[var(--text-secondary)]">Total</span>
              </div>
            </div>
            <div className="ml-6 space-y-3">
              {leaveTypeCounts.map((item) => (
                <div key={item.label} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-xs text-[var(--text-secondary)]">{item.label}</span>
                  <span className="ml-auto text-xs font-medium text-[var(--text-primary)]">
                    {item.count}
                  </span>
                </div>
              ))}
              {leaveTypeCounts.length === 0 && (
                <div className="text-xs text-[var(--text-secondary)]">
                  Aucune demande enregistrée.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Demandes par statut
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">État des dernières demandes</p>
            </div>
            <button type="button" aria-label="Plus d’options" className="h-6 w-6 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer">
              <MoreHorizontal aria-hidden="true" className="h-4 w-4 mx-auto" />
            </button>
          </div>
          <div className="flex items-end justify-around h-64 gap-2">
            {[
              ['En attente', requestsByStatus?.pending ?? 0, '#f59e0b'] as [string, number, string],
              ['Validées', requestsByStatus?.approved ?? 0, '#22c55e'] as [string, number, string],
              ['Refusées', requestsByStatus?.rejected ?? 0, '#ef4444'] as [string, number, string],
              ['Annulées', requestsByStatus?.cancelled ?? 0, '#9ca3af'] as [string, number, string],
            ].map(([label, value, color]) => {
              const h = Math.max(12, Math.min(44, (value / Math.max(1, totalRequests)) * 44));
              return (
                <div key={label} className="flex flex-col items-center gap-1">
                  <div
                    className="rounded-t-lg flex w-16 items-end justify-end rounded-b-none opacity-90"
                    style={{ height: `${h}px`, backgroundColor: color }}
                  >
                    <span className="text-[9px] font-bold text-white">{value}</span>
                  </div>
                  <span className="text-[10px] text-[var(--text-secondary)]">{label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Last requests */}
      <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="p-5 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Dernières demandes
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Historique des demandes de congé.
            </p>
          </div>
          <span className="text-[11px] text-[var(--text-secondary)] self-start sm:self-center">
            {requests?.total ?? 0} demandes enregistrées
          </span>
        </div>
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
