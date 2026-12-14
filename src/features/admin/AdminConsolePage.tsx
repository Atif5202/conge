import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { formatMessage, getMessages } from '../../shared/i18n';
import type {
  AppConfigItem,
  BalanceSummary,
  HolidayItem,
  LeaveRequestItem,
  NotificationLogItem,
  PaginatedResult,
  TeamItem,
} from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Select } from '../../shared/ui/Select';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import {
  buildMonthFilterOptions,
  formatIsoDateLabel,
  formatUtcTimestampInTimeZone,
} from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';
import { AccrualConfigCard } from './components/AccrualConfigCard';
import { CreateUserCard } from './components/CreateUserCard';
import { HolidayConfigCard } from './components/HolidayConfigCard';
import { OpenApiModal } from './components/OpenApiModal';

export function AdminConsolePage() {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [searchMatricule, setSearchMatricule] = useState('');
  const debouncedMatricule = useDebouncedValue(searchMatricule, 250);
  const [month, setMonth] = useState('');
  const [balPage, setBalPage] = useState(1);
  const [reqPage, setReqPage] = useState(1);
  const [notifPage, setNotifPage] = useState(1);

  const [balances, setBalances] = useState<PaginatedResult<BalanceSummary> | null>(null);
  const [requests, setRequests] = useState<PaginatedResult<LeaveRequestItem> | null>(null);
  const [notifications, setNotifications] = useState<PaginatedResult<NotificationLogItem> | null>(
    null,
  );
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [config, setConfig] = useState<AppConfigItem | null>(null);

  const [openApiOpen, setOpenApiOpen] = useState(false);
  const [openApiJson, setOpenApiJson] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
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
      const notifParams = new URLSearchParams({ page: String(notifPage), pageSize: '6' });
      if (debouncedMatricule.trim()) {
        balParams.set('matricule', debouncedMatricule.trim());
        reqParams.set('matricule', debouncedMatricule.trim());
      }
      if (month) {
        reqParams.set('month', month);
      }

      const [balRes, reqRes, notifRes, holRes, teamRes, cfgRes] = await Promise.all([
        apiRequest<PaginatedResult<BalanceSummary>>(`/admin/balances?${balParams.toString()}`, {
          signal: controller.signal,
        }),
        apiRequest<PaginatedResult<LeaveRequestItem>>(`/admin/requests?${reqParams.toString()}`, {
          signal: controller.signal,
        }),
        apiRequest<PaginatedResult<NotificationLogItem>>(
          `/admin/notifications?${notifParams.toString()}`,
          { signal: controller.signal },
        ),
        apiRequest<{ items: HolidayItem[] }>('/admin/holidays', { signal: controller.signal }),
        apiRequest<{ items: TeamItem[] }>('/admin/teams', { signal: controller.signal }),
        apiRequest<AppConfigItem>('/admin/config', { signal: controller.signal }),
      ]);

      setBalances(balRes);
      setRequests(reqRes);
      setNotifications(notifRes);
      setHolidays(holRes.items);
      setTeams(teamRes.items);
      setConfig(cfgRes);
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
  }, [debouncedMatricule, month, balPage, reqPage, notifPage, messages.app.unexpectedError]);

  useEffect(() => {
    void loadData();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadData]);

  const handleSuccess = async (message: string) => {
    setError(null);
    setFeedback(message);
    await loadData();
  };

  const handleError = (message: string) => {
    setFeedback(null);
    setError(message);
  };

  const handleOpenApi = async () => {
    setOpenApiOpen(true);
    try {
      const spec = await apiRequest<Record<string, unknown>>('/openapi.json');
      setOpenApiJson(JSON.stringify(spec, null, 2));
    } catch {
      setOpenApiJson('Impossible de charger la spécification OpenAPI.');
    }
  };

  const balanceColumns: TableColumn<BalanceSummary>[] = [
    {
      key: 'matricule',
      header: 'Matricule',
      render: (row) => <span className="font-mono-tabular font-medium">{row.matricule}</span>,
    },
    { key: 'agentName', header: 'Agent', render: (row) => <span>{row.agentName}</span> },
    {
      key: 'role',
      header: 'Rôle',
      render: (row) => (
        <span className="text-[var(--text-secondary)]">{messages.roles[row.role]}</span>
      ),
    },
    {
      key: 'teamName',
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

  const notificationColumns: TableColumn<NotificationLogItem>[] = [
    {
      key: 'createdAt',
      header: 'Date',
      render: (row) => (
        <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
          {formatUtcTimestampInTimeZone(row.createdAtUtc, user?.timeZone ?? 'Europe/Paris')}
        </span>
      ),
    },
    {
      key: 'matricule',
      header: 'Matricule',
      render: (row) => <span className="font-mono-tabular">{row.recipientMatricule}</span>,
    },
    { key: 'email', header: 'Destinataire', render: (row) => <span>{row.recipientEmail}</span> },
    { key: 'subject', header: 'Objet', render: (row) => <span>{row.subject}</span> },
    {
      key: 'status',
      header: 'État',
      render: (row) => (
        <span
          className={`text-xs font-medium ${
            row.status === 'sent'
              ? 'text-[var(--status-success)]'
              : row.status === 'failed'
                ? 'text-[var(--status-error)]'
                : 'text-[var(--status-warning)]'
          }`}
        >
          {row.status === 'sent' ? 'Envoyé' : row.status === 'failed' ? 'Échec' : 'En file'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {messages.admin.title}
          </h2>
          {config ? (
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {formatMessage(messages.admin.noManualEditNote, {
                rate: config.monthlyAccrualDays,
              })}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <Input
              label={messages.admin.searchLabel}
              placeholder={messages.admin.searchPlaceholder}
              value={searchMatricule}
              onChange={(e) => {
                setSearchMatricule(e.target.value);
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
          <Button variant="secondary" onClick={() => void handleOpenApi()}>
            {messages.admin.openApiButton}
          </Button>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {messages.admin.allBalancesTitle}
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
          {messages.admin.allRequestsTitle}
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AccrualConfigCard
          config={config}
          onSuccess={handleSuccess}
          onError={handleError}
        />
        <HolidayConfigCard
          holidays={holidays}
          onSuccess={handleSuccess}
          onError={handleError}
        />
      </div>

      <CreateUserCard teams={teams} onSuccess={handleSuccess} onError={handleError} />

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {messages.admin.notificationsTitle}
        </h3>
        <DataTable
          columns={notificationColumns}
          rows={notifications?.items ?? []}
          rowKey={(row) => row.id}
          loading={loading}
          page={notifications?.page ?? 1}
          totalPages={notifications?.totalPages ?? 1}
          total={notifications?.total ?? 0}
          onPageChange={setNotifPage}
        />
      </section>

      <OpenApiModal
        open={openApiOpen}
        openApiJson={openApiJson}
        onClose={() => setOpenApiOpen(false)}
      />
    </div>
  );
}
