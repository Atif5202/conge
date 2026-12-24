import { type RoleCode } from '../../../shared/types';
import { Button } from '../../../shared/ui/Button';
import { ActionIcon } from '../../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../../shared/ui/DataTable';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { formatIsoDateLabel } from '../../../shared/working-days';
import { getMessages } from '../../../shared/i18n';
import type { LeaveRequestItem } from '../../../shared/types';

interface LeaveRequestTableProps {
  rows: LeaveRequestItem[];
  role: RoleCode;
  loading?: boolean;
  emptyMessage?: string;
  onView?: (requestId: number) => void;
  onEdit?: (requestId: number) => void;
  onCancel?: (requestId: number) => void;
  onConfirmCancel?: (requestId: number) => void;
  onApprove?: (requestId: number) => void;
  onReject?: (requestId: number) => void;
  page?: number;
  totalPages?: number;
  total?: number;
  onPageChange?: (nextPage: number) => void;
}

export function LeaveRequestTable({
  rows,
  role,
  loading = false,
  emptyMessage,
  onView,
  onEdit,
  onCancel,
  onConfirmCancel,
  onApprove,
  onReject,
  page = 1,
  totalPages = 1,
  total = rows.length,
  onPageChange,
}: LeaveRequestTableProps) {
  const messages = getMessages('fr');

  const isManagerOrHrOrAdmin =
    role === 'manager' || role === 'hr' || role === 'admin';
  const isManager = role === 'manager';

  const columns: TableColumn<LeaveRequestItem>[] = [
    ...(isManagerOrHrOrAdmin
      ? [
          {
            key: 'matricule',
            header: 'Matricule',
            render: (row: LeaveRequestItem) => (
              <span className="font-mono-tabular font-medium">
                {row.matricule}
              </span>
            ),
          },
          {
            key: 'agent',
            header: 'Agent',
            render: (row: LeaveRequestItem) => <span>{row.agentName}</span>,
          },
        ]
      : []),
    ...(isManager
      ? [
          {
            key: 'team',
            header: 'Équipe',
            render: (row: LeaveRequestItem) => <span>{row.teamName ?? '—'}</span>,
          },
        ]
      : []),
    {
      key: 'type',
      header: messages.leaveRequests.columnType,
      render: (row: LeaveRequestItem) => <span className="font-medium">{row.leaveTypeLabel}</span>,
    },
    {
      key: 'reason',
      header: messages.leaveRequests.columnReason,
      render: (row: LeaveRequestItem) => (
        <span className="text-xs text-[var(--text-secondary)] max-w-[200px] truncate">
          {row.reason}
        </span>
      ),
    },
    {
      key: 'period',
      header: 'Période',
      render: (row: LeaveRequestItem) => (
        <span className="font-mono-tabular text-xs">
          {formatIsoDateLabel(row.startDate)} - {formatIsoDateLabel(row.endDate)}
        </span>
      ),
    },
    {
      key: 'duration',
      header: messages.leaveRequests.columnDuration,
      align: 'right',
      render: (row: LeaveRequestItem) => (
        <span className="font-mono-tabular text-right">{row.workingDays} j</span>
      ),
    },
    {
      key: 'status',
      header: messages.leaveRequests.columnStatus,
      render: (row: LeaveRequestItem) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      header: isManager ? 'Traitement' : messages.leaveRequests.columnActions,
      align: 'right',
      render: (row: LeaveRequestItem) => {
        // Agent : voir / modifier / annuler
        if (role === 'agent' && onView && onEdit && onCancel) {
          return (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onView(row.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <ActionIcon name="view" className="h-3.5 w-3.5" />
                {messages.leaveRequests.viewAction}
              </button>
              {row.status === 'pending' && (
                <button
                  type="button"
                  onClick={() => onEdit(row.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <ActionIcon name="edit" className="h-3.5 w-3.5" />
                  {messages.leaveRequests.editAction}
                </button>
              )}
              {(row.status === 'pending' || row.status === 'approved') && (
                <button
                  type="button"
                  onClick={() => {
                    if (onConfirmCancel) {
                      onConfirmCancel(row.id);
                    } else if (onCancel) {
                      onCancel(row.id);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#fecaca] bg-[#fff1f2] text-xs font-medium text-[var(--status-error)] hover:bg-[#ffe4e6]"
                >
                  <ActionIcon name="cancel" className="h-3.5 w-3.5" />
                  {messages.leaveRequests.cancelActionLabel}
                </button>
              )}
            </div>
          );
        }

        // Manager : approuver / rejeter
        if (isManager && row.status === 'pending' && onApprove && onReject) {
          return (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => onApprove(row.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] text-xs font-medium text-[var(--status-success)] hover:bg-[#dcfce7]"
              >
                <ActionIcon name="approve" className="h-3.5 w-3.5" />
                {messages.approvals.approveButton}
              </button>
              <button
                type="button"
                onClick={() => onReject(row.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#fecaca] bg-[#fff1f2] text-xs font-medium text-[var(--status-error)] hover:bg-[#ffe4e6]"
              >
                <ActionIcon name="reject" className="h-3.5 w-3.5" />
                {messages.approvals.rejectButton}
              </button>
            </div>
          );
        }

        // HR/Admin : voir uniquement (désactivé si pas d'onView)
        if (onView) {
          return (
            <button
              type="button"
              onClick={() => onView(row.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <ActionIcon name="view" className="h-3.5 w-3.5" />
              {messages.leaveRequests.viewAction}
            </button>
          );
        }

        return <span className="text-xs text-[var(--text-muted)]">—</span>;
      },
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      loading={loading}
      emptyMessage={emptyMessage ?? messages.leaveRequests.myRequestsEmpty}
      page={page}
      totalPages={totalPages}
      total={total}
      onPageChange={onPageChange}
    />
  );
}
