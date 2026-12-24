import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { getMessages } from '../../shared/i18n';
import type {
  ManualBalanceAdjustmentItem,
  PaginatedResult,
  UserProfile,
} from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';
import { Select } from '../../shared/ui/Select';
import { useAuth } from '../auth/AuthContext';

interface ManualBalanceAdjustmentPageProps {}

export function ManualBalanceAdjustmentPage({}: ManualBalanceAdjustmentPageProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();

  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(10);
  const [searchUserId, setSearchUserId] = useState<number | null>(null);
  const [adjustments, setAdjustments] = useState<PaginatedResult<ManualBalanceAdjustmentItem> | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [adjustUserId, setAdjustUserId] = useState<number | null>(null);
  const [daysDelta, setDaysDelta] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [modalLoading, setModalLoading] = useState<boolean>(false);
  const [userSearch, setUserSearch] = useState<string>('');
  const [adjustableUsers, setAdjustableUsers] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState<boolean>(false);
  const debouncedUserSearch = useDebouncedValue(userSearch, 250);

  const abortRef = useRef<AbortController | null>(null);
  const usersAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!modalOpen) {
      return;
    }

    usersAbortRef.current?.abort();
    const controller = new AbortController();
    usersAbortRef.current = controller;
    setUsersLoading(true);
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (debouncedUserSearch.trim()) {
      params.set('matricule', debouncedUserSearch.trim());
    }

    void apiRequest<PaginatedResult<UserProfile>>(`/admin/users?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((result) => {
        setAdjustableUsers(result.items.filter((candidate) => candidate.role === 'agent' && candidate.isActive));
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) {
          setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
        }
      })
      .finally(() => {
        if (usersAbortRef.current === controller) {
          setUsersLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [modalOpen, debouncedUserSearch, messages.app.unexpectedError]);

  const loadAdjustments = useCallback(async () => {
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
      if (searchUserId) {
        params.set('userId', String(searchUserId));
      }
      const res = await apiRequest<PaginatedResult<ManualBalanceAdjustmentItem>>(
        `/admin/balances/adjustments?${params.toString()}`,
        { signal: controller.signal },
      );
      setAdjustments(res);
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
  }, [page, pageSize, searchUserId, messages.app.unexpectedError]);

  useEffect(() => {
    void loadAdjustments();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadAdjustments]);

  const handleCreate = async () => {
    const parsedDaysDelta = Number(daysDelta);
    if (!adjustUserId || !Number.isFinite(parsedDaysDelta) || parsedDaysDelta === 0 || reason.trim().length < 3) {
      setError('Sélectionnez un agent, un delta non nul et un motif d’au moins 3 caractères.');
      return;
    }
    setModalLoading(true);
    setError(null);
    try {
      await apiRequest('/admin/balances/adjust', {
        method: 'POST',
        body: JSON.stringify({
          userId: adjustUserId,
          daysDelta: parsedDaysDelta,
          reason: reason.trim(),
        }),
      });
      setFeedback(messages.admin.adjustmentCreated);
      setModalOpen(false);
      setAdjustUserId(null);
      setDaysDelta('');
      setReason('');
      setUserSearch('');
      setPage(1);
      void loadAdjustments();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setModalLoading(false);
    }
  };

  const columns: TableColumn<ManualBalanceAdjustmentItem>[] = [
    {
      key: 'userId',
      header: messages.admin.adjustmentUserLabel,
      render: (row) => (
        <span className="font-mono-tabular font-medium">
          {row.matricule}
        </span>
      ),
    },
    {
      key: 'agentName',
      header: 'Agent',
      render: (row) => <span>{row.agentName}</span>,
    },
    {
      key: 'daysDelta',
      header: messages.admin.adjustmentDaysLabel,
      align: 'right',
      render: (row) => (
        <span
          className={`font-mono-tabular font-semibold ${
            row.daysDelta > 0 ? 'text-[var(--status-success)]' : 'text-[var(--status-error)]'
          }`}
        >
          {row.daysDelta > 0 ? `+${row.daysDelta}` : row.daysDelta} j
        </span>
      ),
    },
    {
      key: 'balanceAfter',
      header: 'Solde après',
      align: 'right',
      render: (row) => <span className="font-mono-tabular text-xs">{row.balanceAfter} j</span>,
    },
    {
      key: 'reason',
      header: messages.admin.adjustmentReasonLabel,
      render: (row) => (
        <span className="text-xs text-[var(--text-secondary)] max-w-[200px] truncate">
          {row.reason}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Date',
      render: (row) => (
        <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
          {row.createdAtUtc}
        </span>
      ),
    },
    {
      key: 'adjustedBy',
      header: 'Ajusté par',
      render: (row) => <span>{row.adjustedByMatricule ?? '—'}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            {messages.admin.manualAdjustmentTitle}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Ajustez manuellement le solde de congé d'un agent.
          </p>
        </div>
        <Button
          icon={<ActionIcon name="edit" />}
          type="button"
          variant="danger"
          size="sm"
          onClick={() => setModalOpen(true)}
        >
          {messages.admin.adjustBalanceButton}
        </Button>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <DataTable
          columns={columns}
          rows={adjustments?.items ?? []}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Aucun ajustement trouvé."
          page={adjustments?.page ?? 1}
          totalPages={adjustments?.totalPages ?? 1}
          total={adjustments?.total ?? 0}
          onPageChange={setPage}
        />
      </div>

      {/* Create Modal */}
      <Modal
        open={modalOpen}
        title="Ajuster le solde"
        onClose={() => setModalOpen(false)}
      >
        <form className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                Utilisateur
              </label>
              <Input
                label="Rechercher un agent"
                value={userSearch}
                onChange={(event) => {
                  setUserSearch(event.target.value);
                  setAdjustUserId(null);
                }}
                placeholder="Matricule"
                className="w-full"
              />
              <Select
                label=" "
                value={String(adjustUserId ?? '')}
                placeholderOption={usersLoading ? 'Chargement…' : 'Sélectionner un agent'}
                options={adjustableUsers.map((candidate) => ({
                  value: String(candidate.id),
                  label: `${candidate.firstName} ${candidate.lastName} (${candidate.matricule})`,
                }))}
                onChange={(event) =>
                  setAdjustUserId(event.target.value ? Number(event.target.value) : null)
                }
                className="w-full"
                disabled={usersLoading}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                {messages.admin.adjustmentDaysLabel}
              </label>
              <Input
                label=" "
                type="number"
                value={daysDelta}
                onChange={(e) => setDaysDelta(e.target.value)}
                placeholder="Ex. 5 ou -3"
                className="w-full"
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                {messages.admin.adjustmentReasonLabel}
              </label>
              <Input
                label=" "
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Motif de l'ajustement"
                className="w-full"
              />
            </div>
          </div>
          <div className="pt-4 flex items-center justify-end gap-2">
            <Button
              icon={<ActionIcon name="cancel" />}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setModalOpen(false)}
              disabled={modalLoading}
            >
              Annuler
            </Button>
            <Button
              icon={<ActionIcon name="save" />}
              type="button"
              variant="danger"
              size="sm"
              onClick={handleCreate}
              disabled={
                modalLoading ||
                !adjustUserId ||
                !Number.isFinite(Number(daysDelta)) ||
                Number(daysDelta) === 0 ||
                reason.trim().length < 3
              }
            >
              {modalLoading ? 'Enregistrement…' : 'Ajuster'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
