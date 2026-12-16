import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { TeamItem, UserProfile } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';
import { Select } from '../../shared/ui/Select';
import { useAuth } from '../auth/AuthContext';

interface TeamManagementPageProps {}

export function TeamManagementPage({}: TeamManagementPageProps) {
  const messages = getMessages('fr');

  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [viewTeam, setViewTeam] = useState<TeamItem | null>(null);
  // Create/Edit modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingTeam, setEditingTeam] = useState<TeamItem | null>(null);
  const [name, setName] = useState<string>('');
  const [managerUserId, setManagerUserId] = useState<number | null>(null);
  const [modalLoading, setModalLoading] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);

  const loadTeams = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const [teamsRes, usersRes] = await Promise.all([
        apiRequest<{ items: TeamItem[] }>('/admin/teams', { signal: controller.signal }),
        apiRequest<{ items: UserProfile[] }>('/admin/users?page=1&pageSize=100', {
          signal: controller.signal,
        }),
      ]);
      setTeams(teamsRes.items);
      setUsers(usersRes.items);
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
  }, []);

  useEffect(() => {
    void loadTeams();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadTeams]);

  const managerOptions = useMemo(() => {
    return users
      .filter((u) => u.role === 'manager' || u.role === 'admin')
      .map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName} (${u.matricule})` }));
  }, [users]);

  const openCreate = () => {
    setModalMode('create');
    setEditingTeam(null);
    setName('');
    setManagerUserId(null);
    setModalOpen(true);
  };

  const openEdit = (row: TeamItem) => {
    setModalMode('edit');
    setEditingTeam(row);
    setName(row.name);
    setManagerUserId(row.managerUserId ?? null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setModalLoading(true);
    setError(null);
    try {
      if (modalMode === 'create') {
        await apiRequest('/admin/teams', {
          method: 'POST',
          body: JSON.stringify({ name, managerUserId }),
        });
        setFeedback(messages.admin.teamCreated);
      } else if (editingTeam) {
        await apiRequest(`/admin/teams/${editingTeam.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name, managerUserId }),
        });
        setFeedback(messages.admin.teamUpdated);
      }
      setModalOpen(false);
      setEditingTeam(null);
      void loadTeams();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setModalLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm(messages.common.confirmDelete)) {
      return;
    }
    setError(null);
    try {
      await apiRequest(`/admin/teams/${id}`, { method: 'DELETE' });
      setFeedback(messages.admin.teamDeleted);
      void loadTeams();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    }
  };

  const columns: TableColumn<TeamItem>[] = [
    {
      key: 'name',
      header: messages.admin.teamNameLabel,
      render: (row) => <span>{row.name}</span>,
    },
    {
      key: 'manager',
      header: messages.admin.teamManagerLabel,
      render: (row) => (
        <span className="text-[var(--text-secondary)]">
          {row.managerName ?? '—'}
        </span>
      ),
    },
    {
      key: 'members',
      header: messages.admin.teamMembersLabel,
      render: (row) => (
        <span className="font-mono-tabular text-xs">{row.memberCount}</span>
      ),
    },
    {
      key: 'actions',
      header: messages.common.actions,
      align: 'right',
      render: (row) => (
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setViewTeam(row)} className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-white text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]">Voir</button>
          <button type="button" onClick={() => openEdit(row)} className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-white text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]">{messages.admin.editUserButton}</button>
          <button type="button" onClick={() => handleDelete(row.id)} className="px-2.5 py-1.5 rounded-lg border border-[#fecaca] bg-[#fff1f2] text-xs font-medium text-[var(--status-error)] hover:bg-[#ffe4e6]">{messages.common.delete}</button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            {messages.admin.teamsTitle}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Gérez les équipes et leurs managers.
          </p>
        </div>
        <Button
          type="button"
          variant="danger"
          size="sm"
          onClick={openCreate}
        >
          {messages.admin.createTeamButton}
        </Button>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-white overflow-hidden">
        <DataTable
          columns={columns}
          rows={teams}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Aucune équipe trouvée."
        />
      </div>

      <Modal open={!!viewTeam} title="Détail équipe" onClose={() => setViewTeam(null)}>
        {viewTeam ? (
          <div className="space-y-2 text-sm">
            <p><span className="text-[var(--text-secondary)]">Nom:</span> <span className="font-medium">{viewTeam.name}</span></p>
            <p><span className="text-[var(--text-secondary)]">Manager:</span> <span className="font-medium">{viewTeam.managerName ?? '—'}</span></p>
            <p><span className="text-[var(--text-secondary)]">Membres:</span> <span className="font-medium">{viewTeam.memberCount}</span></p>
          </div>
        ) : null}
      </Modal>

      {/* Create/Edit Modal */}
      <Modal
        open={modalOpen}
        title={
          modalMode === 'create'
            ? messages.admin.createTeamButton
            : 'Modifier l\'équipe'
        }
        onClose={() => setModalOpen(false)}
      >
        <form className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                {messages.admin.teamNameLabel}
              </label>
              <Input
                label=" "
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                {messages.admin.teamManagerLabel}
              </label>
              <Select
                label=" "
                value={String(managerUserId ?? '')}
                options={managerOptions.map((m) => ({ value: String(m.value), label: m.label }))}
                onChange={(e) =>
                  setManagerUserId(e.target.value ? Number(e.target.value) : null)
                }
                className="w-full"
              />
            </div>
          </div>
          <div className="pt-4 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setModalOpen(false)}
              disabled={modalLoading}
            >
              Annuler
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={handleSave}
              disabled={modalLoading || !name}
            >
              {modalLoading ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
