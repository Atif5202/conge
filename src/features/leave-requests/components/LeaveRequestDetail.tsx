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
            Agent
          </span>
          <span className="text-sm font-medium text-[var(--text-primary)]">
            {request.agentName} ({request.matricule})
          </span>
        </div>
        {request.teamName ? (
          <div className="space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">
              Équipe
            </span>
            <span className="text-sm text-[var(--text-primary)]">
              {request.teamName}
            </span>
          </div>
        ) : null}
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

      {request.attachments && request.attachments.length > 0 ? (
        <div className="space-y-1">
          <span className="text-xs text-[var(--text-secondary)]">Pièces jointes</span>
          <ul className="text-sm text-[var(--text-primary)] list-disc list-inside space-y-0.5">
            {request.attachments.map((a) => (
              <li key={a.id}>
                {a.originalName}{' '}
                <span className="text-[var(--text-muted)] text-xs">
                  ({Math.round(a.sizeBytes / 1024)} Ko)
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {(request.decisionComment || request.decidedByName || request.decidedAtUtc) && (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 space-y-2">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Décision</p>
          {request.decidedByName ? (
            <p className="text-sm text-[var(--text-primary)]">
              Par {request.decidedByName}
              {request.decidedByMatricule ? ` (${request.decidedByMatricule})` : ''}
            </p>
          ) : null}
          {request.decidedAtUtc ? (
            <p className="text-sm text-[var(--text-primary)] font-mono-tabular">
              Le {formatIsoDateLabel(request.decidedAtUtc)}
            </p>
          ) : null}
          {request.decisionComment ? (
            <p className="text-sm text-[var(--text-primary)] whitespace-pre-line">
              Commentaire : {request.decisionComment}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
