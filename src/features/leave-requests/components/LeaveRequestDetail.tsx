import { getMessages } from '../../../shared/i18n';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { formatIsoDateLabel } from '../../../shared/working-days';
import type { LeaveRequestItem } from '../../../shared/types';

interface LeaveRequestDetailProps {
  request: LeaveRequestItem;
}

export function LeaveRequestDetail({ request }: LeaveRequestDetailProps) {
  const messages = getMessages('fr');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <span className="text-xs text-[var(--text-secondary)]">
            {messages.leaveRequests.modalType}
          </span>
          <span className="text-sm font-medium text-[var(--text-primary)]">
            {request.leaveTypeLabel}
          </span>
        </div>
        <div className="space-y-1">
          <span className="text-xs text-[var(--text-secondary)]">
            {messages.leaveRequests.modalStatus}
          </span>
          <StatusBadge status={request.status} />
        </div>
        <div className="space-y-1">
          <span className="text-xs text-[var(--text-secondary)]">
            {messages.leaveRequests.modalPeriod}
          </span>
          <span className="text-sm font-mono-tabular text-[var(--text-primary)]">
            {formatIsoDateLabel(request.startDate)} →{' '}
            {formatIsoDateLabel(request.endDate)}
          </span>
        </div>
        <div className="space-y-1">
          <span className="text-xs text-[var(--text-secondary)]">
            {messages.leaveRequests.modalWorkingDays}
          </span>
          <span className="text-sm font-mono-tabular text-[var(--text-primary)]">
            {request.workingDays} j
          </span>
        </div>
        <div className="space-y-1">
          <span className="text-xs text-[var(--text-secondary)]">
            {messages.leaveRequests.modalHalfDay}
          </span>
          <span className="text-sm text-[var(--text-primary)]">
            {messages.halfDay[request.halfDay]}
          </span>
        </div>
        <div className="space-y-1">
          <span className="text-xs text-[var(--text-secondary)]">
            {messages.leaveRequests.modalCreated}
          </span>
          <span className="text-sm font-mono-tabular text-[var(--text-primary)]">
            {formatIsoDateLabel(request.createdAtUtc)}
          </span>
        </div>
        {request.updatedAtUtc !== request.createdAtUtc && (
          <div className="space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">
              {messages.leaveRequests.modalUpdated}
            </span>
            <span className="text-sm font-mono-tabular text-[var(--text-primary)]">
              {formatIsoDateLabel(request.updatedAtUtc)}
            </span>
          </div>
        )}
      </div>

      <div className="space-y-1">
        <span className="text-xs text-[var(--text-secondary)]">
          {messages.leaveRequests.modalReason}
        </span>
        <p className="text-sm text-[var(--text-primary)] whitespace-pre-line">
          {request.reason}
        </p>
      </div>
    </div>
  );
}
