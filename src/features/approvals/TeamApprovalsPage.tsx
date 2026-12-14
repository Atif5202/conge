import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, ApiRequestError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type {
  BalanceSummary,
  BalanceTransactionItem,
  LeaveRequestItem,
  PaginatedResult,
} from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Select } from '../../shared/ui/Select';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import {
  buildMonthFilterOptions,
  formatIsoDateLabel,
  formatUtcTimestampInTimeZone,
} from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';
import { ApprovalDecisionModal } from './ApprovalDecisionModal';

export function TeamApprovalsPage() {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [month, setMonth] = useState<string>('');
  const [reqPage, setReqPage] = useState<number>(1);
  const [balPage, setBalPage] = useState<number>(1);
  const [txPage, setTxPage] = useState<number>(1);

  const [requests, setRequests] = useState<PaginatedResult<LeaveRequestItem> | null>(null);
  const [balances, setBalances] = useState<PaginatedResult<BalanceSummary> | null>(null);
  const [history, setHistory] = useState<PaginatedResult<BalanceTransactionItem> | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selectedRequest, setSelectedRequest] = useState<LeaveRequestItem | null>(null);
  const [selectedDecision, setSelectedDecision] = useState<'approve' | 'reject' | null>(null);

  const monthOptions = useMemo(() => buildMonthFilterOptions(), []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const reqParams = new URLSearchParams({ page: String(reqPage), pageSize: '8' });
      const balParams = new URLSearchParams({ page: String(balPage), pageSize: '8' });
      const txParams = new URLSearchParams({ page: String(txPage), pageSize: '8' });
      if (month) {
        reqParams.set('month', month);
        txParams.set('month', month);
      }

      const [reqRes, balRes, txRes] = await Promise.all([
        apiRequest<PaginatedResult<LeaveRequestItem>>(`/approvals/requests?${reqParams.toString()}`),
        apiRequest<PaginatedResult<BalanceSummary>>(`/approvals/balances?${balParams.toString()}`),
        apiRequest<PaginatedResult<BalanceTransactionItem>>(
          `/approvals/history?${txParams.toString()}`,
        ),
      ]);

      setRequests(reqRes);
      setBalances(balRes);
      setHistory(txRes);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setLoading(false);
    }
  }, [month, reqPage, balPage, txPage, messages.app.unexpectedError]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleDecisionSubmit = async (
    requestId: number,
    decision: 'approve' | 'reject',
    comment: string,
  ) => {
    setFeedback(null);
    await apiRequest<LeaveRequestItem>(`/approvals/requests/${requestId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, comment }),
    });
    setFeedback(
      decision === 'approve'
        ? messages.approvals.approvedSuccess
        : messages.approvals.rejectedSuccess,
    );
    await loadAll();
  };

  const requestColumns: TableColumn<LeaveRequestItem>[] = [
    {
      key: 'matricule',
      header: 'Matricule',
      render: (row) => <span className="font-mono-tabular font-medium">{row.matricule}</span>,
    },
    {
      key: 'agent',
      header: 'Agent',
      render: (row) => <span>{row.agentName}</span>,
    },
    {
      key: 'type',
      header: 'Type',
      render: (row) => <span>{row.leaveTypeLabel}</span>,
    },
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
    {
      key: 'status',
      header: 'Statut',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      header: 'Traitement',
      align: 'right',
      render: (row) => {
        if (row.status !== 'pending' || row.userId === user?.id) {
          return <span className="text-xs text-[var(--text-muted)]">—</span>;
        }
        return (
          <div className="inline-flex items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setSelectedRequest(row);
                setSelectedDecision('approve');
              }}
            >
              {messages.approvals.approveButton}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setSelectedRequest(row);
                setSelectedDecision('reject');
              }}
            >
              {messages.approvals.rejectButton}
            </Button>
          </div>
        );
      },
    },
  ];

  const balanceColumns: TableColumn<BalanceSummary>[] = [
    {
      key: 'matricule',
      header: 'Matricule',
      render: (row) => <span className="font-mono-tabular font-medium">{row.matricule}</span>,
    },
    { key: 'agentName', header: 'Agent', render: (row) => <span>{row.agentName}</span> },
    {
      key: 'availableDays',
      header: 'Solde disponible',
      align: 'right',
      render: (row) => <span className="font-mono-tabular font-semibold">{row.availableDays} j</span>,
    },
  ];

  const historyColumns: TableColumn<BalanceTransactionItem>[] = [
    {
      key: 'date',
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
      render: (row) => <span className="font-mono-tabular">{row.matricule}</span>,
    },
    { key: 'agent', header: 'Agent', render: (row) => <span>{row.agentName}</span> },
    {
      key: 'type',
      header: 'Type',
      render: (row) => <span>{messages.balances.txTypes[row.transactionType]}</span>,
    },
    {
      key: 'delta',
      header: 'Variation',
      align: 'right',
      render: (row) => (
        <span className="font-mono-tabular">
          {row.daysDelta > 0 ? `+${row.daysDelta}` : row.daysDelta} j
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {messages.approvals.title}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">{messages.approvals.subtitle}</p>
        </div>
        <div className="w-full sm:w-56">
          <Select
            label={messages.app.monthFilterLabel}
            value={month}
            placeholderOption={messages.app.allMonths}
            options={monthOptions}
            onChange={(e) => {
              setMonth(e.target.value);
              setReqPage(1);
              setTxPage(1);
            }}
          />
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <DataTable
        columns={requestColumns}
        rows={requests?.items ?? []}
        rowKey={(row) => row.id}
        loading={loading}
        emptyMessage={messages.approvals.empty}
        page={requests?.page ?? 1}
        totalPages={requests?.totalPages ?? 1}
        total={requests?.total ?? 0}
        onPageChange={setReqPage}
      />

      <div className="space-y-8">
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {messages.approvals.teamBalancesTitle}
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
            {messages.balances.historyTitle}
          </h3>
          <DataTable
            columns={historyColumns}
            rows={history?.items ?? []}
            rowKey={(row) => row.id}
            loading={loading}
            page={history?.page ?? 1}
            totalPages={history?.totalPages ?? 1}
            total={history?.total ?? 0}
            onPageChange={setTxPage}
          />
        </section>
      </div>

      <ApprovalDecisionModal
        request={selectedRequest}
        decision={selectedDecision}
        onClose={() => {
          setSelectedRequest(null);
          setSelectedDecision(null);
        }}
        onSubmit={handleDecisionSubmit}
      />
    </div>
  );
}
