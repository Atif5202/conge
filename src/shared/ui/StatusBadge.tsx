import { getMessages } from '../i18n';
import type { LeaveStatus } from '../types';

interface StatusBadgeProps {
  status: LeaveStatus;
}

const statusStyles: Record<LeaveStatus, string> = {
  pending:
    'text-[var(--status-warning)] bg-[var(--status-warning-bg)] border-[var(--status-warning-border)]',
  approved:
    'text-[var(--status-success)] bg-[var(--status-success-bg)] border-[var(--status-success-border)]',
  rejected:
    'text-[var(--status-error)] bg-[var(--status-error-bg)] border-[var(--status-error-border)]',
  cancelled:
    'text-[var(--status-neutral)] bg-[var(--status-neutral-bg)] border-[var(--status-neutral-border)]',
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const messages = getMessages('fr');
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border whitespace-nowrap ${statusStyles[status]}`}
    >
      {messages.statuses[status]}
    </span>
  );
}
