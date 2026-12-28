import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarCheck2,
  CalendarClock,
  CalendarX2,
  CircleX,
  Users,
  WalletCards,
} from 'lucide-react';
import { apiRequest, getUserFriendlyErrorMessage } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { ManagerDashboardSummary } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';

export function ManagerDashboardPage() {
  const messages = getMessages('fr');
  const navigate = useNavigate();
  const [summary, setSummary] = useState<ManagerDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSummary(await apiRequest<ManagerDashboardSummary>('/approvals/summary'));
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err, messages.app.unexpectedError));
    } finally {
      setLoading(false);
    }
  }, [messages.app.unexpectedError]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const stats = summary
    ? [
        {
          label: messages.managerDashboard.teamCount,
          value: summary.teams.length,
          icon: Users,
          color: 'bg-[#eef2ff]',
        },
        {
          label: messages.managerDashboard.agentCount,
          value: summary.totalAgents,
          icon: Users,
          color: 'bg-[#ddf4ea]',
        },
        {
          label: messages.managerDashboard.pendingCount,
          value: summary.requestsByStatus.pending,
          icon: CalendarClock,
          color: 'bg-[#fff4d6]',
        },
        {
          label: messages.managerDashboard.approvedCount,
          value: summary.requestsByStatus.approved,
          icon: CalendarCheck2,
          color: 'bg-[#dff7e9]',
        },
        {
          label: messages.managerDashboard.rejectedCount,
          value: summary.requestsByStatus.rejected,
          icon: CircleX,
          color: 'bg-[#ffe4e6]',
        },
        {
          label: messages.managerDashboard.cancelledCount,
          value: summary.requestsByStatus.cancelled,
          icon: CalendarX2,
          color: 'bg-[#f1f5f9]',
        },
        {
          label: messages.managerDashboard.availableDays,
          value: `${summary.totalAvailableDays} j`,
          icon: WalletCards,
          color: 'bg-[#dbeafe]',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h2 className="text-xl font-semibold text-[var(--text-primary)]">
          {messages.managerDashboard.title}
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          {messages.managerDashboard.subtitle}
        </p>
      </header>

      {error ? (
        <div className="space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button icon={<ActionIcon name="retry" />} type="button" variant="secondary" size="sm" onClick={() => void loadSummary()}>
            {messages.managerDashboard.retry}
          </Button>
        </div>
      ) : null}

      <section
        aria-label={messages.managerDashboard.statsTitle}
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {loading
          ? Array.from({ length: 7 }, (_, index) => (
              <div
                key={index}
                className="h-28 animate-pulse rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              />
            ))
          : stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <article
                  key={stat.label}
                  className={`flex min-h-28 items-start justify-between gap-3 rounded-[24px] p-5 ${stat.color}`}
                >
                  <div>
                    <p className="text-xs font-medium text-[var(--text-secondary)]">{stat.label}</p>
                    <p className="mt-2 text-3xl font-bold font-mono-tabular text-[var(--text-primary)]">
                      {stat.value}
                    </p>
                  </div>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface)]/80">
                    <Icon className="h-4 w-4 text-[var(--text-primary)]" />
                  </span>
                </article>
              );
            })}
      </section>

      {summary ? (
        <>
          <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {messages.managerDashboard.teamsTitle}
                </h3>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {messages.managerDashboard.teamsDescription}
                </p>
              </div>
              <Button
                icon={<ActionIcon name="users" />}
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => navigate('/approbations')}
              >
                {messages.managerDashboard.manageTeam}
              </Button>
            </div>
            {summary.teams.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {summary.teams.map((team) => (
                  <article
                    key={team.id}
                    className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-3"
                  >
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{team.name}</p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {team.memberCount}{' '}
                      {team.memberCount === 1
                        ? messages.managerDashboard.activeAgent
                        : messages.managerDashboard.activeAgents}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">
                {messages.managerDashboard.noTeams}
              </p>
            )}
          </section>

          <section className="flex flex-col gap-4 rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                {messages.managerDashboard.pendingTitle}
              </h3>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {summary.requestsByStatus.pending > 0
                  ? messages.managerDashboard.pendingDescription.replace(
                      '{count}',
                      String(summary.requestsByStatus.pending),
                    )
                  : messages.managerDashboard.noPending}
              </p>
            </div>
            <Button icon={<ActionIcon name="view" />} type="button" onClick={() => navigate('/approbations')}>
              {messages.managerDashboard.openRequests}
            </Button>
          </section>
        </>
      ) : null}
    </div>
  );
}
