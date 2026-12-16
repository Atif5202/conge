import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { PaginatedResult, RoleCode, UserProfile } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';
import { Select } from '../../shared/ui/Select';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useAuth } from '../auth/AuthContext';

interface UserManagementPageProps {}

export function UserManagementPage({}: UserManagementPageProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();

  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(10);
  const [search, setSearch] = useState<string>('');
  const [users, setUsers] = useState<PaginatedResult<UserProfile> | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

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
      { value: 'superadmin', label: messages.roles.superadmin },
    ],
    [messages.roles],
  );

  const teamsOptions = useMemo(() => {
    if (!users) return [];
    return users.items
      .filter((u) => u.teamId !== null)
      .map((u) => ({ value: u.teamId!, label: u.teamName ?? '' }));
  }, [users]);

  const loadUsers = useCallback(async () => {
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
      if (search) {
        params.set('matricule', search);
      }
      const res = await apiRequest<PaginatedResult<UserProfile>>(
        `/admin/users?${params.toString()}`,
        { signal: controller.signal },
      );
      setUsers(res);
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

  const handleSaveUser = async () => {
    if (!editUser) return;
    setEditLoading(true);
    setError(null);
    try {
      await apiRequest(`/admin/users/${editUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: editFirstName,
          lastName: editLastName,
          email: editEmail,
          role: editRole,
          teamId: editTeamId,
          isActive: editIsActive,
        }),
      });
      setFeedback(messages.admin.userUpdated);
      setEditModalOpen(false);
      setEditUser(null);
      setPage(1);
      void loadUsers();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setEditLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (resetUserId === null) return;
    setResetLoading(true);
    setError(null);
    try {
      await apiRequest(`/admin/users/${resetUserId}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetNewPassword }),
      });
      setFeedback(messages.admin.passwordResetSuccess);
      setResetModalOpen(false);
      setResetUserId(null);
      setResetNewPassword('');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setResetLoading(false);
    }
  };

  const handleDeactivate = async () => {
    if (deactivateUserId === null) return;
    setDeactivateLoading(true);
    setError(null);
    try {
      const user = users?.items.find((u) => u.id === deactivateUserId);
      const isActive = user ? user.isActive : true;
      await apiRequest(`/admin/users/${deactivateUserId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !isActive }),
      });
      setFeedback(
        !isActive
          ? messages.admin.userReactivated
          : messages.admin.userDeleted,
      );
      setDeactivateModalOpen(false);
      setDeactivateUserId(null);
      setPage(1);
      void loadUsers();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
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
      key: 'email',
      header: 'E-mail',
      render: (row) => <span className="text-[var(--text-secondary)]">{row.email}</span>,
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
      key: 'status',
      header: messages.admin.userStatusLabel,
      render: (row) => (
        <span
          className={`text-xs font-medium ${
            row.isActive
              ? 'text-[var(--status-success)]'
              : 'text-[var(--status-error)]'
          }`}
        >
          {row.isActive ? messages.admin.userActive : messages.admin.userInactive}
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
            <button
              type="button"
              onClick={() => openEdit(row)}
              className="text-xs text-[#141517] hover:text-[#374151] underline underline-offset-2"
            >
              {messages.admin.editUserButton}
            </button>
            {!isSelf && (
              <button
                type="button"
                onClick={() => openResetPassword(row.id)}
                className="text-xs text-[#141517] hover:text-[#374151] underline underline-offset-2"
              >
                {messages.admin.resetPasswordButton}
              </button>
            )}
            {!isSelf && (
              <button
                type="button"
                onClick={() => openDeactivate(row.id)}
                className={`text-xs underline underline-offset-2 ${
                  row.isActive
                    ? 'text-[var(--status-error)] hover:text-[var(--status-error)]/80'
                    : 'text-[var(--status-success)] hover:text-[var(--status-success)]/80'
                }`}
              >
                {row.isActive
                  ? messages.admin.deactivateUserButton
                  : messages.admin.activateUserButton}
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
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <div className="flex items-end gap-4">
        <Input
          label={messages.admin.searchLabel}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder={messages.admin.searchPlaceholder}
          className="w-full md:w-64"
        />
      </div>

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-white overflow-hidden">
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
                  options={roleOptions}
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
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setEditModalOpen(false)}
                disabled={editLoading}
              >
                Annuler
              </Button>
              <Button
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
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setResetModalOpen(false)}
              disabled={resetLoading}
            >
              Annuler
            </Button>
            <Button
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
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setDeactivateModalOpen(false)}
              disabled={deactivateLoading}
            >
              Annuler
            </Button>
            <Button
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
