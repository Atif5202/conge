import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { LeaveTypeItem } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';
import { Select } from '../../shared/ui/Select';
import { ConfirmActionModal } from '../../shared/ui/ConfirmActionModal';
import { useAuth } from '../auth/AuthContext';

interface LeaveTypeManagementPageProps {}

export function LeaveTypeManagementPage({}: LeaveTypeManagementPageProps) {
  const messages = getMessages('fr');

  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(10);
  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [viewType, setViewType] = useState<LeaveTypeItem | null>(null);
  // Create/Edit modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingType, setEditingType] = useState<LeaveTypeItem | null>(null);
  const [code, setCode] = useState<string>('');
  const [label, setLabel] = useState<string>('');
  const [isActive, setIsActive] = useState<boolean>(true);
  const [isSystem, setIsSystem] = useState<boolean>(false);
  const [modalLoading, setModalLoading] = useState<boolean>(false);
  const [pendingDelete, setPendingDelete] = useState<LeaveTypeItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);

  const loadTypes = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ items: LeaveTypeItem[] }>(
        '/admin/leave-types',
        { signal: controller.signal },
      );
      setLeaveTypes(res.items);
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
    void loadTypes();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadTypes]);

  const openCreate = () => {
    setModalMode('create');
    setEditingType(null);
    setCode('');
    setLabel('');
    setIsActive(true);
    setIsSystem(false);
    setModalOpen(true);
  };

  const openEdit = (row: LeaveTypeItem) => {
    setModalMode('edit');
    setEditingType(row);
    setCode(row.code);
    setLabel(row.label);
    setIsActive(row.isActive);
    setIsSystem(row.isSystem);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setModalLoading(true);
    setError(null);
    try {
      if (modalMode === 'create') {
        await apiRequest('/admin/leave-types', {
          method: 'POST',
          body: JSON.stringify({ code, label, isActive, isSystem }),
        });
        setFeedback(messages.admin.leaveTypeCreated);
      } else if (editingType) {
        await apiRequest(`/admin/leave-types/${editingType.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ label, isActive, isSystem }),
        });
        setFeedback(messages.admin.leaveTypeUpdated);
      }
      setModalOpen(false);
      setEditingType(null);
      void loadTypes();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setModalLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setError(null);
    setFeedback(null);
    setDeleteLoading(true);
    try {
      await apiRequest(`/admin/leave-types/${pendingDelete.id}`, { method: 'DELETE' });
      setFeedback(messages.admin.leaveTypeDeleted);
      setPendingDelete(null);
      void loadTypes();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
      setPendingDelete(null);
    } finally {
      setDeleteLoading(false);
    }
  };

  const columns: TableColumn<LeaveTypeItem>[] = [
    {
      key: 'code',
      header: messages.admin.leaveTypeCodeLabel,
      render: (row) => <span className="font-mono-tabular font-medium">{row.code}</span>,
    },
    {
      key: 'label',
      header: messages.admin.leaveTypeLabelLabel,
      render: (row) => <span>{row.label}</span>,
    },
    {
      key: 'isActive',
      header: messages.admin.leaveTypeIsActiveLabel,
      render: (row) => (
        <span className="text-xs font-medium">
          {row.isActive ? 'Oui' : 'Non'}
        </span>
      ),
    },
    {
      key: 'isSystem',
      header: messages.admin.leaveTypeIsSystemLabel,
      render: (row) => (
        <span className="text-xs font-medium">
          {row.isSystem ? 'Oui' : 'Non'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: messages.common.actions,
      align: 'right',
      render: (row) => (
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setViewType(row)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"><ActionIcon name="view" className="h-3.5 w-3.5" />Voir</button>
          <button type="button" onClick={() => openEdit(row)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"><ActionIcon name="edit" className="h-3.5 w-3.5" />{messages.admin.editUserButton}</button>
          {!row.isSystem && (
            <button
              type="button"
              onClick={() => setPendingDelete(row)}
              aria-label={`Supprimer le type de congé ${row.label}`}
              className="px-2.5 py-1.5 rounded-lg border border-[#fecaca] bg-[#fff1f2] text-xs font-medium text-[var(--status-error)] hover:bg-[#ffe4e6]"
            >
              <ActionIcon name="delete" className="mr-1 inline h-3.5 w-3.5" />
              {messages.common.delete}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            {messages.admin.leaveTypesTitle}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Gérez les types de congé disponibles pour les agents.
          </p>
        </div>
        <Button
          icon={<ActionIcon name="add" />}
          type="button"
          variant="danger"
          size="sm"
          onClick={openCreate}
        >
          {messages.admin.createLeaveTypeButton}
        </Button>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <DataTable
          columns={columns}
          rows={leaveTypes}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Aucun type de congé trouvé."
        />
      </div>

      <Modal open={!!viewType} title="Détail type de congé" onClose={() => setViewType(null)}>
        {viewType ? (
          <div className="space-y-2 text-sm">
            <p><span className="text-[var(--text-secondary)]">Code:</span> <span className="font-medium">{viewType.code}</span></p>
            <p><span className="text-[var(--text-secondary)]">Libellé:</span> <span className="font-medium">{viewType.label}</span></p>
            <p><span className="text-[var(--text-secondary)]">Actif:</span> <span className="font-medium">{viewType.isActive ? 'Oui' : 'Non'}</span></p>
            <p><span className="text-[var(--text-secondary)]">Système:</span> <span className="font-medium">{viewType.isSystem ? 'Oui' : 'Non'}</span></p>
          </div>
        ) : null}
      </Modal>
      <ConfirmActionModal
        open={pendingDelete !== null}
        title={messages.common.delete}
        message={pendingDelete
          ? `${messages.common.confirmDelete}\n\n${pendingDelete.code} — ${pendingDelete.label}`
          : messages.common.confirmDelete}
        confirmLabel={messages.common.delete}
        cancelLabel={messages.app.cancel}
        loading={deleteLoading}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => void handleDelete()}
      />

      {/* Create/Edit Modal */}
      <Modal
        open={modalOpen}
        title={
          modalMode === 'create'
            ? messages.admin.createLeaveTypeButton
            : 'Modifier le type de congé'
        }
        onClose={() => setModalOpen(false)}
      >
        <form className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                {messages.admin.leaveTypeCodeLabel}
              </label>
              <Input
                label=" "
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="CP"
                disabled={modalMode === 'edit'}
                className="w-full"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                {messages.admin.leaveTypeLabelLabel}
              </label>
              <Input
                label=" "
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                {messages.admin.leaveTypeIsActiveLabel}
              </label>
                <Select
                  label=" "
                  value={isActive ? 'true' : 'false'}
                  options={[
                    { value: 'true', label: 'Oui' },
                    { value: 'false', label: 'Non' },
                  ]}
                  onChange={(e) => setIsActive(e.target.value === 'true')}
                  className="w-full"
                />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                {messages.admin.leaveTypeIsSystemLabel}
              </label>
                <Select
                  label=" "
                  value={isSystem ? 'true' : 'false'}
                  options={[
                    { value: 'true', label: 'Oui' },
                    { value: 'false', label: 'Non' },
                  ]}
                  onChange={(e) => setIsSystem(e.target.value === 'true')}
                  disabled={modalMode === 'edit'}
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
              onClick={handleSave}
              disabled={modalLoading || !code || !label}
            >
              {modalLoading ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
