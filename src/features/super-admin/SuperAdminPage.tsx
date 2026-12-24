import { useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiRequestError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { OrganizationItem, UserProfile } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';

interface EstablishmentForm {
  name: string;
  code: string;
  matricule: string;
  firstName: string;
  lastName: string;
  email: string;
  initialPassword: string;
}

const emptyForm: EstablishmentForm = {
  name: '',
  code: '',
  matricule: '',
  firstName: '',
  lastName: '',
  email: '',
  initialPassword: '',
};

export function SuperAdminPage() {
  const messages = getMessages('fr');
  const [organizations, setOrganizations] = useState<OrganizationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<EstablishmentForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiRequest<{ items: OrganizationItem[] }>('/super-admin/organizations');
      setOrganizations(response.items);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setLoading(false);
    }
  }, [messages.app.unexpectedError]);

  useEffect(() => {
    void loadOrganizations();
  }, [loadOrganizations]);

  const updateForm = (field: keyof EstablishmentForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleCreate = async () => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const result = await apiRequest<{ organization: OrganizationItem; admin: UserProfile }>(
        '/super-admin/organizations',
        {
          method: 'POST',
          body: JSON.stringify({
            name: form.name,
            code: form.code,
            admin: {
              matricule: form.matricule,
              firstName: form.firstName,
              lastName: form.lastName,
              email: form.email,
              initialPassword: form.initialPassword,
            },
          }),
        },
      );
      setFeedback(`Établissement créé. Compte admin : ${result.admin.matricule}.`);
      setForm(emptyForm);
      setModalOpen(false);
      await loadOrganizations();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  };

  const columns: TableColumn<OrganizationItem>[] = [
    { key: 'name', header: 'Établissement', render: (row) => <span className="font-medium">{row.name}</span> },
    { key: 'code', header: 'Code', render: (row) => <span className="font-mono-tabular">{row.code}</span> },
    {
      key: 'status',
      header: 'Statut',
      render: (row) => (
        <span className={row.isActive ? 'text-[var(--status-success)]' : 'text-[var(--status-error)]'}>
          {row.isActive ? 'Actif' : 'Inactif'}
        </span>
      ),
    },
    {
      key: 'created',
      header: 'Créé le',
      render: (row) => <span>{new Date(row.createdAtUtc).toLocaleDateString('fr-FR')}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Superadministration</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Créez les établissements et leur compte administrateur initial.
          </p>
        </div>
        <Button icon={<ActionIcon name="add" />} type="button" size="sm" onClick={() => setModalOpen(true)}>
          + Créer un établissement
        </Button>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <div className="overflow-hidden rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <DataTable
          columns={columns}
          rows={organizations}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Aucun établissement n’a encore été créé."
        />
      </div>

      <Modal
        open={modalOpen}
        title="Créer un établissement"
        onClose={() => {
          if (!submitting) setModalOpen(false);
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreate();
          }}
          className="max-h-[75vh] space-y-4 overflow-y-auto"
        >
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Établissement</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Nom" value={form.name} onChange={(event) => updateForm('name', event.target.value)} required />
            <Input label="Code" value={form.code} onChange={(event) => updateForm('code', event.target.value)} required />
          </div>

          <h2 className="pt-2 text-sm font-semibold text-[var(--text-primary)]">Administrateur initial</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Matricule" value={form.matricule} onChange={(event) => updateForm('matricule', event.target.value)} required />
            <Input label="E-mail" type="email" value={form.email} onChange={(event) => updateForm('email', event.target.value)} required />
            <Input label="Prénom" value={form.firstName} onChange={(event) => updateForm('firstName', event.target.value)} required />
            <Input label="Nom" value={form.lastName} onChange={(event) => updateForm('lastName', event.target.value)} required />
            <Input
              label="Mot de passe initial"
              type="password"
              value={form.initialPassword}
              onChange={(event) => updateForm('initialPassword', event.target.value)}
              minLength={8}
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button icon={<ActionIcon name="cancel" />} type="button" variant="secondary" size="sm" onClick={() => setModalOpen(false)} disabled={submitting}>
              Annuler
            </Button>
            <Button icon={<ActionIcon name="save" />} type="submit" size="sm" disabled={submitting}>
              {submitting ? 'Création…' : 'Créer l’établissement'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
