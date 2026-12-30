import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, getUserFriendlyErrorMessage } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type {
  BalanceSummary,
  BalanceTransactionItem,
  LeaveRequestItem,
  PaginatedResult,
  TeamItem,
} from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Select } from '../../shared/ui/Select';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import {
  buildMonthFilterOptions,
  formatUtcTimestampInTimeZone,
} from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';
import { ApprovalDecisionModal } from './ApprovalDecisionModal';
import { LeaveRequestTable } from '../leave-requests/components/LeaveRequestTable';

export function TeamApprovalsPage() {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [month, setMonth] = useState<string>('');
  const [matricule, setMatricule] = useState<string>('');
  const debouncedMatricule = useDebouncedValue(matricule);
  const [requestPage, setRequestPage] = useState<number>(1);
  const [balPage, setBalPage] = useState<number>(1);
  const [txPage, setTxPage] = useState<number>(1);

  const [requests, setRequests] = useState<PaginatedResult<LeaveRequestItem> | null>(null);
  const [balances, setBalances] = useState<PaginatedResult<BalanceSummary> | null>(null);
  const [history, setHistory] = useState<PaginatedResult<BalanceTransactionItem> | null>(null);
  const [teams, setTeams] = useState<TeamItem[]>([]);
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
      const reqParams = new URLSearchParams({ page: String(requestPage), pageSize: '8' });
      const balParams = new URLSearchParams({ page: String(balPage), pageSize: '8' });
      const txParams = new URLSearchParams({ page: String(txPage), pageSize: '8' });
      if (debouncedMatricule.trim()) {
        reqParams.set('matricule', debouncedMatricule.trim());
        balParams.set('matricule', debouncedMatricule.trim());
        txParams.set('matricule', debouncedMatricule.trim());
      }
      if (month) {
        reqParams.set('month', month);
        txParams.set('month', month);
      }

      const [teamRes, reqRes, balRes, txRes] = await Promise.all([
        apiRequest<{ items: TeamItem[] }>('/approvals/teams'),
        apiRequest<PaginatedResult<LeaveRequestItem>>(`/approvals/requests?${reqParams.toString()}`),
        apiRequest<PaginatedResult<BalanceSummary>>(`/approvals/balances?${balParams.toString()}`),
        apiRequest<PaginatedResult<BalanceTransactionItem>>(
          `/approvals/history?${txParams.toString()}`,
        ),
      ]);

      setTeams(teamRes.items);
      setRequests(reqRes);
      setBalances(balRes);
      setHistory(txRes);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err, messages.app.unexpectedError));
    } finally {
      setLoading(false);
    }
  }, [month, debouncedMatricule, requestPage, balPage, txPage, messages.app.unexpectedError]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const [confirmRequestId, setConfirmRequestId] = useState<number | null>(null);
  const [confirmDecision, setConfirmDecision] = useState<'approve' | 'reject' | null>(null);
  const [confirmComment, setConfirmComment] = useState('');

  const handleApprove = (requestId: number) => {
    setConfirmRequestId(requestId);
    setConfirmDecision('approve');
    setConfirmComment('');
  };

  const handleReject = async (requestId: number) => {
    const req = requests?.items.find((r) => r.id === requestId);
    if (!req) return;
    setSelectedRequest(req);
    setSelectedDecision('reject');
  };

  const handleConfirmDecision = async () => {
    if (confirmRequestId === null || confirmDecision === null) return;
    if (confirmComment.trim().length < 1) {
      setError(messages.approvals.commentRequiredError);
      return;
    }
    setError(null);
    setFeedback(null);
    try {
      await apiRequest<LeaveRequestItem>(`/approvals/requests/${confirmRequestId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision: confirmDecision, comment: confirmComment }),
      });
      setFeedback(
        confirmDecision === 'approve'
          ? messages.approvals.approvedSuccess
          : messages.approvals.rejectedSuccess,
      );
      setConfirmRequestId(null);
      setConfirmDecision(null);
      setConfirmComment('');
      await loadAll();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err, messages.app.unexpectedError));
    }
  };

  const handleCancelConfirm = () => {
    setConfirmRequestId(null);
    setConfirmDecision(null);
    setConfirmComment('');
  };

  const handleDecisionSubmit = async (
    requestId: number,
    decision: 'approve' | 'reject',
    comment: string,
  ) => {
    setError(null);
    setFeedback(null);
    try {
      await apiRequest<LeaveRequestItem>(`/approvals/requests/${requestId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, comment }),
      });
      setSelectedRequest(null);
      setSelectedDecision(null);
      setFeedback(
        decision === 'approve'
          ? messages.approvals.approvedSuccess
          : messages.approvals.rejectedSuccess,
      );
      await loadAll();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err, messages.app.unexpectedError));
    }
  };

  const balanceColumns: TableColumn<BalanceSummary>[] = [
    { key: 'teamName', header: 'Équipe', render: (row) => <span>{row.teamName ?? '—'}</span> },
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
    { key: 'teamName', header: 'Équipe', render: (row) => <span>{row.teamName ?? '—'}</span> },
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
      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {messages.approvals.title}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">{messages.approvals.subtitle}</p>
        </div>
        <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-2 sm:items-end">
          <Input
            label={messages.approvals.agentMatriculeLabel}
            value={matricule}
            onChange={(e) => {
              const nextMatricule = e.target.value;
              setMatricule(nextMatricule);
              setRequestPage(1);
              setBalPage(1);
              setTxPage(1);
            }}
            placeholder="Ex. MAT-0102"
            className="sm:w-52"
          />
          <Select
            label={messages.app.monthFilterLabel}
            value={month}
            placeholderOption={messages.app.allMonths}
            options={monthOptions}
            onChange={(e) => {
              setMonth(e.target.value);
              setRequestPage(1);
              setBalPage(1);
              setTxPage(1);
            }}
          />
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {messages.approvals.managedTeamsTitle}
        </h3>
        {teams.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {teams.map((team) => (
              <div
                key={team.id}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3"
              >
                <p className="text-sm font-semibold text-[var(--text-primary)]">{team.name}</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {team.memberCount}{' '}
                  {team.memberCount === 1
                    ? messages.approvals.teamMemberLabel
                    : messages.approvals.teamMembersLabel}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--text-secondary)]">
            {messages.approvals.noManagedTeams}
          </p>
        )}
      </section>

      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
        {messages.approvals.teamRequestsTitle}
      </h3>

      {/* Table partagée : demandes de l'équipe */}
      <LeaveRequestTable
        rows={requests?.items ?? []}
        role="manager"
        loading={loading}
        page={requests?.page ?? 1}
        totalPages={requests?.totalPages ?? 1}
        total={requests?.total ?? 0}
        onPageChange={setRequestPage}
        onApprove={handleApprove}
        onReject={handleReject}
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
            minWidthClass="min-w-[460px]"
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

      {/* Confirmation avant approbation */}
      {confirmRequestId !== null && confirmDecision !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
        >
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={handleCancelConfirm} />
          <div className="bg-[var(--bg-surface)] rounded-[24px] p-6 w-full max-w-md shadow-xl">
            <h3 className="text-base font-semibold text-[var(--text-primary)] mb-2">
              {confirmDecision === 'approve'
                ? 'Confirmer la validation'
                : 'Confirmer le refus'}
            </h3>
            <p className="text-sm text-[var(--text-secondary)] mb-4">
              {confirmDecision === 'approve'
                ? 'Êtes-vous sûr de vouloir valider cette demande de congé ?'
                : 'Êtes-vous sûr de vouloir refuser cette demande de congé ?'}
            </p>
            <Input
              label={messages.approvals.commentLabel}
              value={confirmComment}
              onChange={(e) => setConfirmComment(e.target.value)}
              placeholder="Motif ou précision pour l'agent"
              className="w-full mb-4"
            />
            {confirmComment.trim().length < 1 && (
              <p className="text-xs text-[var(--status-error)] mb-4">
                Un commentaire est obligatoire.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button icon={<ActionIcon name="cancel" />} type="button" variant="secondary" size="sm" onClick={handleCancelConfirm}>
                Annuler
              </Button>
              <Button
                icon={<ActionIcon name={confirmDecision === 'approve' ? 'approve' : 'reject'} />}
                type="button"
                variant="danger"
                size="sm"
                disabled={confirmComment.trim().length < 1}
                onClick={handleConfirmDecision}
              >
                Confirmer
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
