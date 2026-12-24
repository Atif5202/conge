import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { apiRequest, getUserFriendlyErrorMessage, isAbortError } from '../../../shared/api/http-client';
import { getMessages } from '../../../shared/i18n';
import type { PaginatedResult } from '../../../shared/types';
import { formatIsoDateLabel } from '../../../shared/working-days';
import { useAuth } from '../../auth/AuthContext';

interface NotificationBellProps {
  onViewAllNotifications: () => void;
}

interface NotificationPreviewItem {
  id: number;
  subject: string;
  bodyText: string;
  createdAtUtc: string;
  readAtUtc: string | null;
}

export function NotificationBell({ onViewAllNotifications }: NotificationBellProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [notifications, setNotifications] = useState<NotificationPreviewItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const loadNotifications = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: '1', pageSize: '5' });
      const result = await apiRequest<PaginatedResult<NotificationPreviewItem>>(
        `/auth/notifications?${params.toString()}`,
        { signal: controller.signal },
      );
      setNotifications(result.items);
    } catch (err) {
      if (!isAbortError(err)) {
        setError(getUserFriendlyErrorMessage(err, messages.app.unexpectedError));
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setLoading(false);
      }
    }
  }, [messages.app.unexpectedError]);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return;
    }

    let active = true;
    const fetchCount = async () => {
      try {
        const result = await apiRequest<{ count: number }>('/auth/notifications/unread-count');
        if (active) {
          setUnreadCount(result.count);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(getUserFriendlyErrorMessage(err, messages.app.unexpectedError));
        }
      }
    };

    void fetchCount();
    const interval = setInterval(fetchCount, 60_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [user, messages.app.unexpectedError]);

  useEffect(() => () => requestRef.current?.abort(), []);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!buttonRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggle = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      void loadNotifications();
    }
  };

  const handleViewAll = () => {
    setOpen(false);
    onViewAllNotifications();
  };

  const badge = unreadCount > 0 ? (
    <span
      className={`absolute top-0 right-0 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--bg-canvas)] text-[10px] font-bold ${unreadCount > 9 ? 'w-6' : ''}`}
    >
      {unreadCount > 9 ? '9+' : unreadCount}
    </span>
  ) : null;

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
        aria-label="Notifications"
        aria-expanded={open}
        aria-controls="notification-preview"
      >
        <Bell className="h-5 w-5" />
        {badge}
      </button>
      {open ? (
        <div
          ref={panelRef}
          id="notification-preview"
          className="absolute right-0 top-full z-50 mt-2 flex max-h-[min(70vh,32rem)] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xl"
          aria-busy={loading}
        >
          <div className="border-b border-[var(--border-hairline)] px-4 py-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Notifications</h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {unreadCount > 0 ? `${unreadCount} non lue${unreadCount > 1 ? 's' : ''}` : 'Aucune notification non lue'}
            </p>
          </div>
          {error ? (
            <p role="alert" className="px-4 py-3 text-sm text-[var(--status-error)]">{error}</p>
          ) : loading && notifications.length === 0 ? (
            <p role="status" className="px-4 py-6 text-center text-sm text-[var(--text-secondary)]">Chargement…</p>
          ) : notifications.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-[var(--text-secondary)]">Aucune notification.</p>
          ) : (
            <ul className="overflow-y-auto">
              {notifications.map((notification) => (
                <li
                  key={notification.id}
                  className={`border-b border-[var(--border-hairline)] px-4 py-3 last:border-b-0 ${notification.readAtUtc ? '' : 'bg-[var(--bg-subtle)]'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium text-[var(--text-primary)]">{notification.subject}</p>
                    {!notification.readAtUtc ? (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]" aria-label="Non lue" />
                    ) : null}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">{notification.bodyText}</p>
                  <time className="mt-2 block text-[10px] text-[var(--text-muted)]" dateTime={notification.createdAtUtc}>
                    {formatIsoDateLabel(notification.createdAtUtc)}
                  </time>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-[var(--border-hairline)] p-2">
            <button
              type="button"
              onClick={handleViewAll}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Bell className="h-4 w-4" />
              Voir toutes les notifications
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
