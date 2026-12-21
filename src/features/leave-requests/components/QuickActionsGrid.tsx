import { useMemo } from 'react';
import { Calendar, CheckSquare, History, PlusCircle, Settings, Users } from 'lucide-react';
import type { NavTab } from '../../../app/navigation';
import { getMessages } from '../../../shared/i18n';
import type { RoleCode } from '../../../shared/types';

interface QuickActionsGridProps {
  role?: RoleCode;
  onStartNewRequest: () => void;
  onScrollToHistory: () => void;
  onScrollToRequests: () => void;
  onNavigate?: (tab: NavTab) => void;
}

export function QuickActionsGrid({
  role,
  onStartNewRequest,
  onScrollToHistory,
  onScrollToRequests,
  onNavigate,
}: QuickActionsGridProps) {
  const messages = getMessages('fr');

  const roleQuickTile = useMemo(() => {
    if (role === 'manager') {
      return {
        label: 'Validation équipe',
        icon: CheckSquare,
        tab: 'approvals' as NavTab,
      };
    }
    if (role === 'hr') {
      return {
        label: 'Vue RH',
        icon: Users,
        tab: 'hr' as NavTab,
      };
    }
    if (role === 'admin') {
      return {
        label: 'Administration',
        icon: Settings,
        tab: 'admin' as NavTab,
      };
    }
    return {
      label: 'Mes demandes',
      icon: Users,
      tab: null,
    };
  }, [role]);

  const RoleTileIcon = roleQuickTile.icon;

  return (
    <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 flex flex-col justify-between gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Accès rapides</h2>
        <span className="text-xs text-[var(--text-muted)]">
          {role ? messages.roles[role] : ''}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 flex-1">
        <button
          type="button"
          onClick={onStartNewRequest}
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--pastel-pink)]/40 p-4 flex flex-col items-center justify-center gap-2.5 text-center transition-colors cursor-pointer"
        >
          <span className="h-10 w-10 rounded-full bg-[var(--pastel-pink)] flex items-center justify-center text-[var(--text-primary)]">
            <PlusCircle className="h-4 w-4" />
          </span>
          <span className="text-xs font-semibold text-[var(--text-primary)]">Nouvelle demande</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('calendar')}
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--pastel-ice)]/60 p-4 flex flex-col items-center justify-center gap-2.5 text-center transition-colors cursor-pointer"
        >
          <span className="h-10 w-10 rounded-full bg-[var(--pastel-ice)] flex items-center justify-center text-[var(--text-primary)]">
            <Calendar className="h-4 w-4" />
          </span>
          <span className="text-xs font-semibold text-[var(--text-primary)]">Calendrier ouvré</span>
        </button>

        <button
          type="button"
          onClick={onScrollToHistory}
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--pastel-lavender)]/70 p-4 flex flex-col items-center justify-center gap-2.5 text-center transition-colors cursor-pointer"
        >
          <span className="h-10 w-10 rounded-full bg-[var(--pastel-lavender)] flex items-center justify-center text-[var(--text-primary)]">
            <History className="h-4 w-4" />
          </span>
          <span className="text-xs font-semibold text-[var(--text-primary)]">Mouvements solde</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (roleQuickTile.tab) {
              onNavigate?.(roleQuickTile.tab);
            } else {
              onScrollToRequests();
            }
          }}
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--pastel-sand)]/70 p-4 flex flex-col items-center justify-center gap-2.5 text-center transition-colors cursor-pointer"
        >
          <span className="h-10 w-10 rounded-full bg-[var(--pastel-sand)] flex items-center justify-center text-[var(--text-primary)]">
            <RoleTileIcon className="h-4 w-4" />
          </span>
          <span className="text-xs font-semibold text-[var(--text-primary)]">{roleQuickTile.label}</span>
        </button>
      </div>
    </div>
  );
}
