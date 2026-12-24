import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { ApprovalWorkflowConfigItem } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';
import { useAuth } from '../auth/AuthContext';

interface WorkflowConfigPageProps {}

export function WorkflowConfigPage({}: WorkflowConfigPageProps) {
  const messages = getMessages('fr');

  const [configs, setConfigs] = useState<ApprovalWorkflowConfigItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Edit modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingKey, setEditingKey] = useState<string>('');
  const [configKey, setConfigKey] = useState<string>('');
  const [configValue, setConfigValue] = useState<string>('');
  const [modalLoading, setModalLoading] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);

  const loadConfigs = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<ApprovalWorkflowConfigItem[]>(
        '/admin/workflow-config',
        { signal: controller.signal },
      );
      setConfigs(res);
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
    void loadConfigs();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadConfigs]);

  const openEdit = (row: ApprovalWorkflowConfigItem) => {
    setEditingKey(row.configKey);
    setConfigKey(row.configKey);
    setConfigValue(row.configValue);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setModalLoading(true);
    setError(null);
    try {
      await apiRequest('/admin/workflow-config', {
        method: 'PATCH',
        body: JSON.stringify({ configKey, configValue }),
      });
      setFeedback(messages.admin.configUpdated);
      setModalOpen(false);
      setEditingKey('');
      void loadConfigs();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setModalLoading(false);
    }
  };

  const columns: TableColumn<ApprovalWorkflowConfigItem>[] = [
    {
      key: 'configKey',
      header: messages.admin.configKeyLabel,
      render: (row) => <span className="font-mono-tabular font-medium">{row.configKey}</span>,
    },
    {
      key: 'configValue',
      header: messages.admin.configValueLabel,
      render: (row) => <span>{row.configValue}</span>,
    },
    {
      key: 'updatedAt',
      header: 'Mis à jour le',
      render: (row) => (
        <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
          {row.updatedAtUtc}
        </span>
      ),
    },
    {
      key: 'actions',
      header: messages.common.actions,
      align: 'right',
      render: (row) => (
        <button
          type="button"
          onClick={() => openEdit(row)}
          className="inline-flex items-center gap-1 text-xs text-[var(--text-primary)] hover:text-[#374151] underline underline-offset-2"
        >
          <ActionIcon name="edit" className="h-3.5 w-3.5" />
          {messages.admin.editUserButton}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            {messages.admin.approvalWorkflowTitle}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Configurez les règles de workflow d'approbation des congés.
          </p>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <DataTable
          columns={columns}
          rows={configs}
          rowKey={(row) => row.configKey}
          loading={loading}
          emptyMessage="Aucune configuration trouvée."
        />
      </div>

      {/* Edit Modal */}
      <Modal
        open={modalOpen}
        title="Modifier la configuration"
        onClose={() => setModalOpen(false)}
      >
        <form className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-secondary)] block">
              Clé
            </label>
            <Input
              label=" "
              type="text"
              value={configKey}
              disabled
              className="w-full"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-secondary)] block">
              {messages.admin.configValueLabel}
            </label>
            <Input
              label=" "
              type="text"
              value={configValue}
              onChange={(e) => setConfigValue(e.target.value)}
              className="w-full"
            />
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
              disabled={modalLoading || !configValue}
            >
              {modalLoading ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
