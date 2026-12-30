import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { TeamItem, UserProfile } from '../../shared/types';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';
import { Select } from '../../shared/ui/Select';
import { useToast } from '../../shared/ui/Toast';
import { ConfirmActionModal } from '../../shared/ui/ConfirmActionModal';

interface TeamManagementPageProps {}

export function TeamManagementPage({}: TeamManagementPageProps) {
  const messages = getMessages('fr');
  const { toast } = useToast();

  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const [viewTeam, setViewTeam] = useState<TeamItem | null>(null);
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingTeam, setEditingTeam] = useState<TeamItem | null>(null);
  const [name, setName] = useState<string>('');
  const [managerUserId, setManagerUserId] = useState<number | null>(null);
  const [memberUserIds, setMemberUserIds] = useState<number[]>([]);
  const [memberSearch, setMemberSearch] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [modalLoading, setModalLoading] = useState<boolean>(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [deleteLoading, setDeleteLoading] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);

  const loadTeams = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const teamsRes = await apiRequest<{ items: TeamItem[] }>('/admin/teams', {
        signal: controller.signal,
      });
      const allUsers: UserProfile[] = [];
      let page = 1;
      let totalPages = 1;
      while (page <= totalPages) {
        const usersRes = await apiRequest<{
          items: UserProfile[];
          totalPages: number;
        }>(`/admin/users?page=${page}&pageSize=100`, { signal: controller.signal });
        allUsers.push(...usersRes.items);
        totalPages = usersRes.totalPages;
        page += 1;
      }
      setTeams(teamsRes.items);
      setUsers(allUsers);
    } catch (err) {
      if (isAbortError(err)) {
        return;
      }
      toast({
        type: 'error',
        message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError,
      });
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [messages.app.unexpectedError, toast]);

  useEffect(() => {
    void loadTeams();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadTeams]);

  const managerOptions = useMemo(() => {
    return users
      .filter((u) => (u.role === 'manager' || u.role === 'admin') && u.isActive)
      .map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName} (${u.matricule})` }));
  }, [users]);

  const agentOptions = useMemo(() => {
    return users
      .filter((u) => u.role === 'agent' && u.isActive)
      .map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName} (${u.matricule})` }));
  }, [users]);

  const filteredAgentOptions = useMemo(() => {
    if (!memberSearch) return agentOptions;
    const s = memberSearch.toLowerCase();
    return agentOptions.filter((a) => a.label.toLowerCase().includes(s));
  }, [agentOptions, memberSearch]);

  const isMemberSelected = (id: number) => memberUserIds.includes(id);

  const toggleMember = (id: number) => {
    setMemberUserIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const openCreate = () => {
    setModalMode('create');
    setEditingTeam(null);
    setName('');
    setManagerUserId(null);
    setMemberUserIds([]);
    setMemberSearch('');
    setModalOpen(true);
  };

  const openEdit = (row: TeamItem) => {
    setModalMode('edit');
    setEditingTeam(row);
    setName(row.name);
    setManagerUserId(row.managerUserId ?? null);
    setMemberUserIds(
      users
        .filter((u) => u.teamId === row.id && u.role === 'agent' && u.isActive)
        .map((u) => u.id),
    );
    setMemberSearch('');
    setModalOpen(true);
  };

  const handleSave = async () => {
    setModalLoading(true);
    try {
      if (modalMode === 'create') {
        const res = await apiRequest<{ items: TeamItem[] }>('/admin/teams', {
          method: 'POST',
          body: JSON.stringify({ name, managerUserId }),
        });
        const newTeam = res.items.find((team) => team.name === name);
        if (!newTeam) {
          throw new Error('L’équipe créée est introuvable.');
        }
        if (memberUserIds.length > 0) {
          await apiRequest(`/admin/teams/${newTeam.id}/members`, {
            method: 'PUT',
            body: JSON.stringify({ agentUserIds: memberUserIds }),
          });
        }
        toast({ type: 'success', message: messages.admin.teamCreated });
      } else if (editingTeam) {
        await apiRequest(`/admin/teams/${editingTeam.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name, managerUserId }),
        });
        await apiRequest(`/admin/teams/${editingTeam.id}/members`, {
          method: 'PUT',
          body: JSON.stringify({ agentUserIds: memberUserIds }),
        });
        toast({ type: 'success', message: messages.admin.teamUpdated });
      }
      setModalOpen(false);
      setEditingTeam(null);
      void loadTeams();
    } catch (err) {
      toast({
        type: 'error',
        message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError,
      });
    } finally {
      setModalLoading(false);
    }
  };

  const handleDelete = async () => {
    if (pendingDeleteId === null) return;
    setDeleteLoading(true);
    try {
      await apiRequest(`/admin/teams/${pendingDeleteId}`, { method: 'DELETE' });
      toast({ type: 'success', message: messages.admin.teamDeleted });
      setPendingDeleteId(null);
      void loadTeams();
    } catch (err) {
      setPendingDeleteId(null);
      toast({
        type: 'error',
        message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError,
      });
    } finally {
      setDeleteLoading(false);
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
        <span className="text-[var(--text-secondary)]">{row.managerName ?? '—'}</span>
      ),
    },
    {
      key: 'members',
      header: messages.admin.teamMembersLabel,
      render: (row) => <span className="font-mono-tabular text-xs">{row.memberCount}</span>,
    },
    {
      key: 'actions',
      header: messages.common.actions,
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5 sm:gap-2 flex-nowrap">
          <button
            type="button"
            onClick={() => setViewTeam(row)}
            className="inline-flex items-center whitespace-nowrap px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <ActionIcon name="view" className="mr-1 inline h-3.5 w-3.5 shrink-0" />
            Voir
          </button>
          <button
            type="button"
            onClick={() => openEdit(row)}
            className="inline-flex items-center whitespace-nowrap px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <ActionIcon name="edit" className="mr-1 inline h-3.5 w-3.5 shrink-0" />
            {messages.admin.editUserButton}
          </button>
          <button
            type="button"
            onClick={() => setPendingDeleteId(row.id)}
            className="inline-flex items-center whitespace-nowrap px-2.5 py-1.5 rounded-lg border border-[#fecaca] bg-[#fff1f2] text-xs font-medium text-[var(--status-error)] hover:bg-[#ffe4e6] cursor-pointer"
          >
            <ActionIcon name="delete" className="mr-1 inline h-3.5 w-3.5 shrink-0" />
            {messages.common.delete}
          </button>
        </div>
      ),
    },
  ];

  const filteredTeams = useMemo(() => {
    if (!search) return teams;
    const s = search.toLowerCase();
    return teams.filter(
      (t) =>
        t.name.toLowerCase().includes(s) ||
        t.managerName?.toLowerCase().includes(s),
    );
  }, [teams, search]);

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
          icon={<ActionIcon name="add" />}
          type="button"
          variant="danger"
          size="sm"
          onClick={openCreate}
        >
          {messages.admin.createTeamButton}
        </Button>
      </div>

      <div className="flex items-end gap-4">
        <Input
          label={messages.admin.searchLabel}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={messages.admin.searchPlaceholder}
          className="w-full md:w-80"
        />
      </div>

      {loading ? (
        <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
          <div className="flex items-center justify-center py-8 text-[var(--text-secondary)] text-sm">
            Chargement…
          </div>
        </div>
      ) : (
        <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <DataTable
            columns={columns}
            rows={filteredTeams}
            rowKey={(row) => row.id}
            loading={loading}
            minWidthClass="min-w-[460px]"
            emptyMessage="Aucune équipe trouvée."
          />
        </div>
      )}

      <Modal open={!!viewTeam} title="Détail équipe" onClose={() => setViewTeam(null)}>
        {viewTeam ? (
          <div className="space-y-2 text-sm">
            <p>
              <span className="text-[var(--text-secondary)]">Nom:</span>{' '}
              <span className="font-medium">{viewTeam.name}</span>
            </p>
            <p>
              <span className="text-[var(--text-secondary)]">Manager:</span>{' '}
              <span className="font-medium">{viewTeam.managerName ?? '—'}</span>
            </p>
            <p>
              <span className="text-[var(--text-secondary)]">Membres:</span>{' '}
              <span className="font-medium">{viewTeam.memberCount}</span>
            </p>
            <ul className="list-disc pl-5 text-[var(--text-secondary)]">
              {users
                .filter((member) => member.teamId === viewTeam.id && member.role === 'agent' && member.isActive)
                .map((member) => (
                  <li key={member.id}>
                    {member.firstName} {member.lastName} ({member.matricule})
                  </li>
                ))}
            </ul>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={modalOpen}
        title={
          modalMode === 'create'
            ? messages.admin.createTeamButton
            : 'Modifier l\'équipe'
        }
        onClose={() => setModalOpen(false)}
      >
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void handleSave(); }}>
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
                placeholderOption="Aucun manager"
                options={managerOptions.map((m) => ({ value: String(m.value), label: m.label }))}
                onChange={(e) =>
                  setManagerUserId(e.target.value ? Number(e.target.value) : null)
                }
                className="w-full"
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                Membres de l'équipe (agents)
              </label>
              <div className="flex items-end gap-2">
                <Input
                  label=" "
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Rechercher un agent…"
                  className="w-full sm:w-80"
                />
              </div>
              <div className="max-h-60 overflow-y-auto border rounded-lg p-2 space-y-1 bg-[var(--bg-subtle)]">
                {filteredAgentOptions.map((agent) => (
                  <label
                    key={agent.value}
                    className="flex items-center gap-2 text-sm cursor-pointer select-none hover:bg-[var(--bg-surface)]/50 rounded p-1"
                  >
                    <input
                      type="checkbox"
                      checked={isMemberSelected(agent.value)}
                      onChange={() => toggleMember(agent.value)}
                      className="rounded text-[var(--accent-primary)] focus:ring-0"
                    />
                    <span>{agent.label}</span>
                  </label>
                ))}
                {filteredAgentOptions.length === 0 && (
                  <p className="text-xs text-[var(--text-secondary)]">Aucun agent disponible.</p>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {memberUserIds.length} agent(s) sélectionné(s)
              </p>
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
              type="submit"
              variant="danger"
              size="sm"
              disabled={modalLoading || !name.trim()}
            >
              {modalLoading ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      </Modal>
      <ConfirmActionModal
        open={pendingDeleteId !== null}
        title={messages.common.delete}
        message={messages.common.confirmDelete}
        confirmLabel={messages.common.delete}
        cancelLabel={messages.app.cancel}
        loading={deleteLoading}
        onClose={() => setPendingDeleteId(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
