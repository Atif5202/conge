import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { PaginatedResult } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { formatIsoDateLabel } from '../../shared/working-days';
import { useAuth } from './AuthContext';

interface NotificationsPageProps {}

export function NotificationsPage({}: NotificationsPageProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();

  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(20);
  const [notifications, setNotifications] = useState<PaginatedResult<any> | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadNotifications = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      const res = await apiRequest<PaginatedResult<any>>(
        `/auth/notifications?${params.toString()}`,
        { signal: controller.signal },
      );
      setNotifications(res);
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
  }, [page, pageSize, messages.app.unexpectedError]);

  useEffect(() => {
    void loadNotifications();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadNotifications]);

  const markAsRead = async (notificationId: number) => {
    try {
      await apiRequest(`/auth/notifications/${notificationId}/read`, {
        method: 'PATCH',
      });
      void loadNotifications();
    } catch {
      // Silently ignore
    }
  };

  const markAllAsRead = async () => {
    try {
      await apiRequest('/auth/notifications/read-all', {
        method: 'PATCH',
      });
      void loadNotifications();
    } catch {
      // Silently ignore
    }
  };

  const columns: TableColumn<any>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (row) => (
        <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
          {formatIsoDateLabel(row.createdAtUtc)}
        </span>
      ),
    },
    {
      key: 'subject',
      header: 'Sujet',
      render: (row) => <span className="font-medium">{row.subject}</span>,
    },
    {
      key: 'body',
      header: 'Message',
      render: (row) => (
        <span className="text-xs text-[var(--text-secondary)] max-w-[300px] truncate">
          {row.bodyText}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Lu',
      render: (row) => (
        <span
          className={`text-xs font-medium ${row.readAtUtc ? 'text-[var(--status-success)]' : 'text-[var(--status-warning)]'}`}
        >
          {row.readAtUtc ? 'Lu' : 'Non lu'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => {
        if (row.readAtUtc) {
          return <span className="text-xs text-[var(--text-muted)]">—</span>;
        }
        return (
          <button
            type="button"
            onClick={() => markAsRead(row.id)}
            className="text-xs text-[var(--text-primary)] hover:text-[#374151] underline underline-offset-2"
          >
            <ActionIcon name="mark-read" className="mr-1 inline h-3.5 w-3.5" />
            Marquer comme lu
          </button>
        );
      },
    },
  ];

  const hasUnread = notifications?.items.some((n) => !n.readAtUtc) ?? false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            Notifications
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Suivi des décisions sur vos demandes de congé.
          </p>
        </div>
        {hasUnread && (
          <Button
            icon={<ActionIcon name="mark-read" />}
            type="button"
            variant="secondary"
            size="sm"
            onClick={markAllAsRead}
          >
            Tout marquer comme lu
          </Button>
        )}
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <DataTable
          columns={columns}
          rows={notifications?.items ?? []}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Aucune notification."
          page={notifications?.page ?? 1}
          totalPages={notifications?.totalPages ?? 1}
          total={notifications?.total ?? 0}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
