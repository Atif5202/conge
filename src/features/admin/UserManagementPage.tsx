import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { PaginatedResult, RoleCode, TeamItem, UserProfile } from '../../shared/types';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';
import { Select } from '../../shared/ui/Select';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../../shared/ui/Toast';
import { getAgentTeamOptions } from './agent-team-options';

interface UserManagementPageProps {}

export function UserManagementPage({}: UserManagementPageProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const { toast } = useToast();

  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(10);
  const [search, setSearch] = useState<string>('');
  const [users, setUsers] = useState<PaginatedResult<UserProfile> | null>(null);
  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Create modal
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [createMatricule, setCreateMatricule] = useState<string>('');
  const [createFirstName, setCreateFirstName] = useState<string>('');
  const [createLastName, setCreateLastName] = useState<string>('');
  const [createEmail, setCreateEmail] = useState<string>('');
  const [createRole, setCreateRole] = useState<RoleCode>('agent');
  const [createTeamId, setCreateTeamId] = useState<number | null>(null);
  const [createPassword, setCreatePassword] = useState<string>('');
  const [createLoading, setCreateLoading] = useState<boolean>(false);

  // View modal
  const [viewUser, setViewUser] = useState<UserProfile | null>(null);

  // Edit modal
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [editUser, setEditUser] = useState<UserProfile | null>(null);
  const [editFirstName, setEditFirstName] = useState<string>('');
  const [editLastName, setEditLastName] = useState<string>('');
  const [editEmail, setEditEmail] = useState<string>('');
  const [editRole, setEditRole] = useState<RoleCode>('agent');
  const [editTeamId, setEditTeamId] = useState<number | null>(null);
  const [editIsActive, setEditIsActive] = useState<boolean>(true);
  const [editLoading, setEditLoading] = useState<boolean>(false);

  // Reset password modal
  const [resetModalOpen, setResetModalOpen] = useState<boolean>(false);
  const [resetUserId, setResetUserId] = useState<number | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState<string>('');
  const [resetLoading, setResetLoading] = useState<boolean>(false);

  // Deactivate/activate modal
  const [deactivateModalOpen, setDeactivateModalOpen] = useState<boolean>(false);
  const [deactivateUserId, setDeactivateUserId] = useState<number | null>(null);
  const [deactivateLoading, setDeactivateLoading] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);

  const roleOptions = useMemo(
    () => [
      { value: 'agent', label: messages.roles.agent },
      { value: 'manager', label: messages.roles.manager },
      { value: 'hr', label: messages.roles.hr },
      { value: 'admin', label: messages.roles.admin },
    ],
    [messages.roles],
  );

  const teamsOptions = useMemo(() => {
    return teams.map((t) => ({ value: String(t.id), label: t.name }));
  }, [teams]);

  const createTeamOptions = useMemo(() => {
    return createRole === 'agent'
      ? getAgentTeamOptions(teams, user?.organizationId ?? null)
      : teams.map((team) => ({ value: String(team.id), label: team.name }));
  }, [createRole, teams, user?.organizationId]);

  const loadTeams = useCallback(async () => {
    try {
      const res = await apiRequest<{ items: TeamItem[] }>('/admin/teams');
      setTeams(res.items);
    } catch (err) {
      toast({
        type: 'error',
        message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError,
      });
    }
  }, [messages.app.unexpectedError, toast]);

  useEffect(() => {
    void loadTeams();
  }, [loadTeams]);

  const loadUsers = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (search) {
        params.set('matricule', search);
      }
      const res = await apiRequest<PaginatedResult<UserProfile>>(
        `/admin/users?${params.toString()}`,
        { signal: controller.signal },
      );
      const filteredItems = res.items.filter((u) => u.role !== 'superadmin');
      setUsers({
        ...res,
        items: filteredItems,
        total: Math.max(0, res.total - (res.items.length - filteredItems.length)),
      });
    } catch (err) {
      if (isAbortError(err)) {
        return;
      }
      toast({ type: 'error', message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError });
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [page, pageSize, search, messages.app.unexpectedError]);

  useEffect(() => {
    void loadUsers();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadUsers]);

  const openEdit = (row: UserProfile) => {
    setEditUser(row);
    setEditFirstName(row.firstName);
    setEditLastName(row.lastName);
    setEditEmail(row.email);
    setEditRole(row.role);
    setEditTeamId(row.teamId ?? null);
    setEditIsActive(row.isActive);
    setEditModalOpen(true);
  };

  const openResetPassword = (userId: number) => {
    setResetUserId(userId);
    setResetNewPassword('');
    setResetModalOpen(true);
  };

  const openDeactivate = (userId: number) => {
    setDeactivateUserId(userId);
    setDeactivateModalOpen(true);
  };

  const handleCreateUser = async () => {
    if (!createMatricule.trim() || !createFirstName.trim() || !createLastName.trim() || !createEmail.trim() || !createPassword.trim()) {
      toast({ type: 'error', message: 'Veuillez remplir tous les champs obligatoires.' });
      return;
    }
    if (createRole === 'agent' && createTeamId === null) {
      toast({ type: 'error', message: 'Sélectionnez une équipe gérée par un manager ou un administrateur actif de votre établissement.' });
      return;
    }
    if (createPassword.length < 8) {
      toast({ type: 'error', message: 'Le mot de passe initial doit contenir au moins 8 caractères.' });
      return;
    }
    setCreateLoading(true);
    try {
      await apiRequest('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          matricule: createMatricule.trim(),
          firstName: createFirstName.trim(),
          lastName: createLastName.trim(),
          email: createEmail.trim(),
          role: createRole,
          teamId: createTeamId,
          timeZone: 'Europe/Paris',
          initialPassword: createPassword,
        }),
      });
      toast({ type: 'success', message: 'Utilisateur créé avec succès.' });
      setCreateModalOpen(false);
      setCreateMatricule('');
      setCreateFirstName('');
      setCreateLastName('');
      setCreateEmail('');
      setCreateRole('agent');
      setCreateTeamId(null);
      setCreatePassword('');
      setPage(1);
      void loadUsers();
    } catch (err) {
      toast({ type: 'error', message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError });
    } finally {
      setCreateLoading(false);
    }
  };

  const handleSaveUser = async () => {
    if (!editUser) return;
    setEditLoading(true);
    try {
      await apiRequest(`/admin/users/${editUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: editFirstName,
          lastName: editLastName,
          email: editEmail,
          role: editUser.role === 'admin' ? undefined : editRole,
          teamId: editTeamId,
          isActive: editIsActive,
        }),
      });
      toast({ type: 'success', message: messages.admin.userUpdated });
      setEditModalOpen(false);
      setEditUser(null);
      setPage(1);
      void loadUsers();
    } catch (err) {
      toast({ type: 'error', message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError });
    } finally {
      setEditLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (resetUserId === null) return;
    setResetLoading(true);
    try {
      await apiRequest(`/admin/users/${resetUserId}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetNewPassword }),
      });
      toast({ type: 'success', message: messages.admin.passwordResetSuccess });
      setResetModalOpen(false);
      setResetUserId(null);
      setResetNewPassword('');
    } catch (err) {
      toast({ type: 'error', message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError });
    } finally {
      setResetLoading(false);
    }
  };

  const handleDeactivate = async () => {
    if (deactivateUserId === null) return;
    setDeactivateLoading(true);
    try {
      const user = users?.items.find((u) => u.id === deactivateUserId);
      const isActive = user ? user.isActive : true;
      await apiRequest(`/admin/users/${deactivateUserId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !isActive }),
      });
      toast({
        type: 'success',
        message: !isActive ? messages.admin.userReactivated : messages.admin.userDeleted,
      });
      setDeactivateModalOpen(false);
      setDeactivateUserId(null);
      setPage(1);
      void loadUsers();
    } catch (err) {
      toast({ type: 'error', message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError });
    } finally {
      setDeactivateLoading(false);
    }
  };

  const columns: TableColumn<UserProfile>[] = [
    {
      key: 'matricule',
      header: 'Matricule',
      render: (row) => <span className="font-mono-tabular font-medium">{row.matricule}</span>,
    },
    {
      key: 'name',
      header: 'Nom',
      render: (row) => <span>{row.firstName} {row.lastName}</span>,
    },
    {
      key: 'role',
      header: messages.admin.userRoleLabel,
      render: (row) => <span className="text-xs font-medium">{messages.roles[row.role]}</span>,
    },
    {
      key: 'team',
      header: 'Équipe',
      render: (row) => (
        <span className="text-[var(--text-secondary)]">
          {row.teamName ?? '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: messages.common.actions,
      align: 'right',
      render: (row) => {
        const isSelf = row.id === user?.id;
        return (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setViewUser(row)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"><ActionIcon name="view" className="h-3.5 w-3.5" />Voir</button>
            <button type="button" onClick={() => openEdit(row)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"><ActionIcon name="edit" className="h-3.5 w-3.5" />{messages.admin.editUserButton}</button>
            {!isSelf && (
              <button type="button" onClick={() => openResetPassword(row.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"><ActionIcon name="reset-password" className="h-3.5 w-3.5" />{messages.admin.resetPasswordButton}</button>
            )}
            {!isSelf && (
              <button type="button" onClick={() => openDeactivate(row.id)} className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium ${row.isActive ? 'border-[#fecaca] bg-[#fff1f2] text-[var(--status-error)] hover:bg-[#ffe4e6]' : 'border-[#bbf7d0] bg-[#f0fdf4] text-[var(--status-success)] hover:bg-[#dcfce7]'}`}>
                <ActionIcon name={row.isActive ? 'deactivate' : 'activate'} className="mr-1 inline h-3.5 w-3.5" />
                {row.isActive ? messages.admin.deactivateUserButton : messages.admin.activateUserButton}
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            Utilisateurs
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Gestion des agents, rôles et équipes.
          </p>
        </div>
        <Button icon={<ActionIcon name="add-user" />} type="button" variant="danger" size="sm" onClick={() => setCreateModalOpen(true)}>
          Créer un utilisateur
        </Button>
      </div>

      <div className="flex items-end gap-4">
        <Input
          label={messages.admin.searchLabel}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder={messages.admin.searchPlaceholder}
          className="w-full"
        />
      </div>

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <DataTable
          columns={columns}
          rows={users?.items ?? []}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Aucun utilisateur trouvé."
          page={users?.page ?? 1}
          totalPages={users?.totalPages ?? 1}
          total={users?.total ?? 0}
          onPageChange={setPage}
        />
      </div>

      {/* Edit User Modal */}
      <Modal
        open={editModalOpen}
        title="Modifier l'utilisateur"
        onClose={() => setEditModalOpen(false)}
      >
        {editUser && (
          <form className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)] block">
                  Matricule
                </label>
                <Input
                  label=" "
                  type="text"
                  value={editUser.matricule}
                  disabled
                  className="w-full"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)] block">
                  Prénom
                </label>
                <Input
                  label=" "
                  type="text"
                  value={editFirstName}
                  onChange={(e) => setEditFirstName(e.target.value)}
                  className="w-full"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)] block">
                  Nom
                </label>
                <Input
                  label=" "
                  type="text"
                  value={editLastName}
                  onChange={(e) => setEditLastName(e.target.value)}
                  className="w-full"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)] block">
                  E-mail
                </label>
                <Input
                  label=" "
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)] block">
                  Rôle
                </label>
                <Select
                  label=" "
                  value={editRole}
                  options={editUser?.role === 'admin'
                    ? roleOptions.filter((option) => option.value === 'admin')
                    : roleOptions.filter((option) => option.value !== 'admin')}
                  disabled={editUser?.role === 'admin'}
                  onChange={(e) => setEditRole(e.target.value as RoleCode)}
                  className="w-full"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)] block">
                  Équipe
                </label>
                <Select
                  label=" "
                  value={String(editTeamId ?? '')}
                  options={teamsOptions.map((t) => ({ value: String(t.value), label: t.label }))}
                  onChange={(e) =>
                    setEditTeamId(e.target.value ? Number(e.target.value) : null)
                  }
                  className="w-full"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)] block">
                  Actif
                </label>
                <Select
                  label=" "
                  value={editIsActive ? 'true' : 'false'}
                  options={[
                    { value: 'true', label: 'Oui' },
                    { value: 'false', label: 'Non' },
                  ]}
                  onChange={(e) => setEditIsActive(e.target.value === 'true')}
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
                onClick={() => setEditModalOpen(false)}
                disabled={editLoading}
              >
                Annuler
              </Button>
              <Button
                icon={<ActionIcon name="edit" />}
                type="button"
                variant="danger"
                size="sm"
                onClick={handleSaveUser}
                disabled={editLoading}
              >
                {editLoading ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={resetModalOpen}
        title="Réinitialiser le mot de passe"
        onClose={() => setResetModalOpen(false)}
      >
        <form className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-secondary)] block">
              Nouveau mot de passe
            </label>
            <Input
              label=" "
              type="password"
              value={resetNewPassword}
              onChange={(e) => setResetNewPassword(e.target.value)}
              minLength={8}
              className="w-full"
            />
          </div>
          <div className="pt-4 flex items-center justify-end gap-2">
            <Button
              icon={<ActionIcon name="cancel" />}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setResetModalOpen(false)}
              disabled={resetLoading}
            >
              Annuler
            </Button>
            <Button
              icon={<ActionIcon name="reset-password" />}
              type="button"
              variant="danger"
              size="sm"
              onClick={handleResetPassword}
              disabled={resetLoading || resetNewPassword.length < 8}
            >
              {resetLoading ? 'Enregistrement…' : messages.admin.resetPasswordButton}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!viewUser} title="Détail utilisateur" onClose={() => setViewUser(null)}>
        {viewUser ? (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div><p className="text-xs text-[var(--text-secondary)]">Matricule</p><p className="font-medium">{viewUser.matricule}</p></div>
              <div><p className="text-xs text-[var(--text-secondary)]">Rôle</p><p className="font-medium">{messages.roles[viewUser.role]}</p></div>
              <div><p className="text-xs text-[var(--text-secondary)]">Prénom</p><p className="font-medium">{viewUser.firstName}</p></div>
              <div><p className="text-xs text-[var(--text-secondary)]">Nom</p><p className="font-medium">{viewUser.lastName}</p></div>
              <div className="col-span-2"><p className="text-xs text-[var(--text-secondary)]">Email</p><p className="font-medium">{viewUser.email}</p></div>
              <div><p className="text-xs text-[var(--text-secondary)]">Équipe</p><p className="font-medium">{viewUser.teamName ?? '—'}</p></div>
              <div><p className="text-xs text-[var(--text-secondary)]">Statut</p><p className="font-medium">{viewUser.isActive ? 'Actif' : 'Inactif'}</p></div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Create User Modal */}
      <Modal
        open={createModalOpen}
        title="Créer un utilisateur"
        onClose={() => setCreateModalOpen(false)}
      >
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void handleCreateUser(); }}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="create-user-matricule" className="text-xs font-medium text-[var(--text-secondary)] block">Matricule</label>
              <input
                id="create-user-matricule"
                type="text"
                value={createMatricule}
                onChange={(e) => setCreateMatricule(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm"
                required
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="create-user-role" className="text-xs font-medium text-[var(--text-secondary)] block">Rôle</label>
              <select
                id="create-user-role"
                value={createRole}
                onChange={(e) => {
                  setCreateRole(e.target.value as RoleCode);
                  setCreateTeamId(null);
                }}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm"
              >
                {roleOptions.filter((r) => r.value !== 'superadmin' && r.value !== 'admin').map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="create-user-first-name" className="text-xs font-medium text-[var(--text-secondary)] block">Prénom</label>
              <input
                id="create-user-first-name"
                type="text"
                value={createFirstName}
                onChange={(e) => setCreateFirstName(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm"
                required
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="create-user-last-name" className="text-xs font-medium text-[var(--text-secondary)] block">Nom</label>
              <input
                id="create-user-last-name"
                type="text"
                value={createLastName}
                onChange={(e) => setCreateLastName(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm"
                required
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <label htmlFor="create-user-email" className="text-xs font-medium text-[var(--text-secondary)] block">E-mail</label>
              <input
                id="create-user-email"
                type="email"
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm"
                required
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <label htmlFor="create-user-team" className="text-xs font-medium text-[var(--text-secondary)] block">
                {createRole === 'agent' ? 'Équipe (manager)' : 'Équipe'}
              </label>
              <select
                id="create-user-team"
                value={createTeamId ?? ''}
                onChange={(e) => setCreateTeamId(e.target.value ? Number(e.target.value) : null)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm"
                required={createRole === 'agent'}
              >
                <option value="">
                  {createRole === 'agent' ? 'Sélectionnez un manager' : 'Aucune équipe'}
                </option>
                {createTeamOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {createRole === 'agent' && createTeamOptions.length === 0 ? (
                <p className="text-xs text-[var(--status-warning)]">
                  Aucune équipe n’est associée à un manager ou un administrateur actif de votre établissement. Affectez d’abord un responsable actif à une équipe.
                </p>
              ) : null}
            </div>
            <div className="space-y-1 md:col-span-2">
              <Input
                label="Mot de passe initial"
                type="password"
                minLength={8}
                value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)}
                className="w-full"
                required
              />
            </div>
          </div>

          <div className="pt-4 flex items-center justify-end gap-2">
            <Button icon={<ActionIcon name="cancel" />} type="button" variant="secondary" size="sm" onClick={() => setCreateModalOpen(false)} disabled={createLoading}>
              Annuler
            </Button>
            <Button icon={<ActionIcon name="add-user" />} type="submit" variant="danger" size="sm" disabled={createLoading}>
              {createLoading ? 'Création…' : 'Créer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Deactivate/Activate Modal */}
      <Modal
        open={deactivateModalOpen}
        title={
          users?.items.find((u) => u.id === deactivateUserId)?.isActive
            ? 'Désactiver l\'utilisateur'
            : 'Réactiver l\'utilisateur'
        }
        onClose={() => setDeactivateModalOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--text-primary)]">
            {users?.items.find((u) => u.id === deactivateUserId)?.isActive
              ? "Êtes-vous sûr de vouloir désactiver cet utilisateur ?"
              : "Êtes-vous sûr de vouloir réactiver cet utilisateur ?"}
          </p>
          <div className="pt-4 flex items-center justify-end gap-2">
            <Button
              icon={<ActionIcon name="cancel" />}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setDeactivateModalOpen(false)}
              disabled={deactivateLoading}
            >
              Annuler
            </Button>
            <Button
              icon={<ActionIcon name={users?.items.find((u) => u.id === deactivateUserId)?.isActive ? 'deactivate' : 'activate'} />}
              type="button"
              variant="danger"
              size="sm"
              onClick={handleDeactivate}
              disabled={deactivateLoading}
            >
              {deactivateLoading ? 'Enregistrement…' : 'Confirmer'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
