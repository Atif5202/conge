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

interface SuperAdminPageProps {}

export function SuperAdminPage({}: SuperAdminPageProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();

  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(10);
  const [users, setUsers] = useState<PaginatedResult<UserProfile> | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create client modal
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [createMatricule, setCreateMatricule] = useState<string>('');
  const [createFirstName, setCreateFirstName] = useState<string>('');
  const [createLastName, setCreateLastName] = useState<string>('');
  const [createEmail, setCreateEmail] = useState<string>('');
  const [createRole, setCreateRole] = useState<RoleCode>('agent');
  const [createPassword, setCreatePassword] = useState<string>('');
  const [createTeamId, setCreateTeamId] = useState<string>('');
  const [createLoading, setCreateLoading] = useState<boolean>(false);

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
  }, [page, pageSize, messages.app.unexpectedError]);

  useEffect(() => {
    void loadUsers();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadUsers]);

  const handleCreateClient = async () => {
    setError(null);
    setCreateLoading(true);
    try {
      await apiRequest<{ id: number }>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          matricule: createMatricule,
          firstName: createFirstName,
          lastName: createLastName,
          email: createEmail,
          role: createRole,
          teamId: createTeamId ? Number(createTeamId) : null,
          initialPassword: createPassword,
        }),
      });
      setFeedback('Compte client créé avec succès.');
      setCreateModalOpen(false);
      setCreateMatricule('');
      setCreateFirstName('');
      setCreateLastName('');
      setCreateEmail('');
      setCreateRole('agent');
      setCreatePassword('');
      setCreateTeamId('');
      setPage(1);
      void loadUsers();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setCreateLoading(false);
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
      header: 'Rôle',
      render: (row) => <span className="text-xs font-medium">{messages.roles[row.role]}</span>,
    },
    {
      key: 'status',
      header: 'Statut',
      render: (row) => (
        <span className={`text-xs font-medium ${row.isActive ? 'text-[var(--status-success)]' : 'text-[var(--status-error)]'}`}>
          {row.isActive ? 'Actif' : 'Inactif'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            Superadministration
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Créez et gérez les comptes clients de l'application.
          </p>
        </div>
        <Button
          type="button"
          variant="danger"
          size="sm"
          onClick={() => setCreateModalOpen(true)}
        >
          + Créer un client
        </Button>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <DataTable
          columns={columns}
          rows={users?.items ?? []}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Aucun client trouvé."
          page={users?.page ?? 1}
          totalPages={users?.totalPages ?? 1}
          total={users?.total ?? 0}
          onPageChange={setPage}
        />
      </div>

      {/* Create Client Modal */}
      <Modal
        open={createModalOpen}
        title="Créer un compte client"
        onClose={() => setCreateModalOpen(false)}
      >
        <form onSubmit={(e) => { e.preventDefault(); void handleCreateClient(); }} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                Matricule
              </label>
              <Input
                label=" "
                type="text"
                value={createMatricule}
                onChange={(e) => setCreateMatricule(e.target.value)}
                placeholder="Ex. MAT-0100"
                className="w-full"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                Rôle
              </label>
              <Select
                label=" "
                value={createRole}
                options={roleOptions}
                onChange={(e) => setCreateRole(e.target.value as RoleCode)}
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
                value={createFirstName}
                onChange={(e) => setCreateFirstName(e.target.value)}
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
                value={createLastName}
                onChange={(e) => setCreateLastName(e.target.value)}
                className="w-full"
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                E-mail
              </label>
              <Input
                label=" "
                type="email"
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
                placeholder="prenom.nom@entreprise.com"
                className="w-full"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                Mot de passe temporaire
              </label>
              <Input
                label=" "
                type="password"
                value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)}
                placeholder="••••••••"
                className="w-full"
              />
            </div>
          </div>
          <div className="pt-4 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setCreateModalOpen(false)}
              disabled={createLoading}
            >
              Annuler
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="sm"
              disabled={createLoading || !createMatricule || !createPassword}
            >
              {createLoading ? 'Création…' : 'Créer le compte'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
