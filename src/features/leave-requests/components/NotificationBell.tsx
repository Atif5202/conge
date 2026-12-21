import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { apiRequest, ApiRequestError } from '../../../shared/api/http-client';
import { getMessages } from '../../../shared/i18n';
import { Button } from '../../../shared/ui/Button';
import { useAuth } from '../../auth/AuthContext';

interface NotificationBellProps {
  onOpenNotifications: () => void;
}

export function NotificationBell({ onOpenNotifications }: NotificationBellProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    const fetchCount = async () => {
      try {
        const res = await apiRequest<{ count: number }>(
          '/auth/notifications/unread-count',
        );
        setUnreadCount(res.count);
      } catch {
        // Ignore errors - badge will just show 0
      } finally {
        setLoading(false);
      }
    };
    void fetchCount();

    // Refresh every 60 seconds
    const interval = setInterval(fetchCount, 60_000);
    return () => clearInterval(interval);
  }, [user]);

  const badge = unreadCount > 0 ? (
    <span
      className={`absolute top-0 right-0 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--bg-canvas)] text-[10px] font-bold ${unreadCount > 9 ? 'w-6' : ''}`}
    >
      {unreadCount > 9 ? '9+' : unreadCount}
    </span>
  ) : null;

  return (
    <button
      type="button"
      onClick={onOpenNotifications}
      className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
      aria-label="Notifications"
      aria-expanded="false"
    >
      <Bell className="h-5 w-5" />
      {badge}
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="h-4 w-4 rounded-full border-2 border-[var(--accent-primary)] border-t-transparent animate-spin" />
        </span>
      )}
    </button>
  );
}
