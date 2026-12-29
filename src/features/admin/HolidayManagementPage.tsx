import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { HolidayItem } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { DataTable, type TableColumn } from '../../shared/ui/DataTable';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';
import { ConfirmActionModal } from '../../shared/ui/ConfirmActionModal';
import { useAuth } from '../auth/AuthContext';

interface HolidayManagementPageProps {}

export function HolidayManagementPage({}: HolidayManagementPageProps) {
  const messages = getMessages('fr');

  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create/Edit modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingHoliday, setEditingHoliday] = useState<HolidayItem | null>(null);
  const [holidayDate, setHolidayDate] = useState<string>('');
  const [label, setLabel] = useState<string>('');
  const [modalLoading, setModalLoading] = useState<boolean>(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [deleteLoading, setDeleteLoading] = useState<boolean>(false);
  const [importYear, setImportYear] = useState<number>(new Date().getUTCFullYear());
  const [includeAlsaceMoselle, setIncludeAlsaceMoselle] = useState<boolean>(false);
  const [importLoading, setImportLoading] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);

  const loadHolidays = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ items: HolidayItem[] }>(
        '/admin/holidays',
        { signal: controller.signal },
      );
      setHolidays(res.items);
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
    void loadHolidays();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadHolidays]);

  const openCreate = () => {
    setModalMode('create');
    setEditingHoliday(null);
    setHolidayDate('');
    setLabel('');
    setModalOpen(true);
  };

  const openEdit = (row: HolidayItem) => {
    setModalMode('edit');
    setEditingHoliday(row);
    setHolidayDate(row.holidayDate);
    setLabel(row.label);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setModalLoading(true);
    setError(null);
    try {
      if (modalMode === 'create') {
        await apiRequest('/admin/holidays', {
          method: 'POST',
          body: JSON.stringify({ holidayDate, label }),
        });
        setFeedback(messages.admin.holidayCreated);
      } else if (editingHoliday) {
        await apiRequest(`/admin/holidays/${editingHoliday.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ holidayDate, label }),
        });
        setFeedback(messages.admin.holidayUpdated);
      }
      setModalOpen(false);
      setEditingHoliday(null);
      void loadHolidays();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setModalLoading(false);
    }
  };

  const handleDelete = async () => {
    if (pendingDeleteId === null) return;
    setError(null);
    setDeleteLoading(true);
    try {
      await apiRequest(`/admin/holidays/${pendingDeleteId}`, { method: 'DELETE' });
      setFeedback(messages.admin.holidayDeleted);
      setPendingDeleteId(null);
      void loadHolidays();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
      setPendingDeleteId(null);
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleImportLegal = async () => {
    setImportLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const result = await apiRequest<{ imported: number; skipped: number }>(
        '/admin/holidays/import-legal',
        {
          method: 'POST',
          body: JSON.stringify({ year: importYear, includeAlsaceMoselle }),
        },
      );
      setFeedback(
        `${result.imported} jour(s) férié(s) légal(aux) importé(s) pour ${importYear} `
        + `(${result.skipped} déjà présent(s)).`,
      );
      void loadHolidays();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setImportLoading(false);
    }
  };

  const columns: TableColumn<HolidayItem>[] = [
    {
      key: 'holidayDate',
      header: 'Date',
      render: (row) => (
        <span className="font-mono-tabular font-medium">{row.holidayDate}</span>
      ),
    },
    {
      key: 'label',
      header: 'Libellé',
      render: (row) => <span>{row.label}</span>,
    },
    {
      key: 'actions',
      header: messages.common.actions,
      align: 'right',
      render: (row) => (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openEdit(row)}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <ActionIcon name="edit" className="mr-1 inline h-3.5 w-3.5" />
            {messages.admin.editHolidayButton}
          </button>
          <button
            type="button"
            onClick={() => setPendingDeleteId(row.id)}
            className="px-2.5 py-1.5 rounded-lg border border-[#fecaca] bg-[#fff1f2] text-xs font-medium text-[var(--status-error)] hover:bg-[#ffe4e6]"
          >
            <ActionIcon name="delete" className="mr-1 inline h-3.5 w-3.5" />
            {messages.admin.deleteHolidayButton}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            {messages.admin.holidaysTitle}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Gérez les jours fériés exclus du calcul des jours ouvrés.
          </p>
        </div>
        <Button
          icon={<ActionIcon name="add-calendar" />}
          type="button"
          variant="danger"
          size="sm"
          onClick={openCreate}
        >
          {messages.admin.addHolidayButton}
        </Button>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Jours fériés légaux français
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Importez automatiquement les 11 jours fériés légaux d’une année (dates calculées,
            Pâques incluses). Les dates déjà enregistrées sont conservées.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label htmlFor="legal-year" className="text-xs font-medium text-[var(--text-secondary)] block">
              Année
            </label>
            <Input
              id="legal-year"
              label=" "
              type="number"
              min={2000}
              max={2100}
              value={String(importYear)}
              onChange={(e) => setImportYear(Number(e.target.value))}
              className="w-28"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] pb-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeAlsaceMoselle}
              onChange={(e) => setIncludeAlsaceMoselle(e.target.checked)}
            />
            Régime Alsace-Moselle (Vendredi saint, 26 décembre)
          </label>
          <Button
            type="button"
            icon={null}
            variant="secondary"
            size="sm"
            onClick={() => void handleImportLegal()}
            disabled={importLoading || importYear < 2000 || importYear > 2100}
          >
            {importLoading ? 'Import…' : 'Importer les jours fériés légaux'}
          </Button>
        </div>
      </div>

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <DataTable
          columns={columns}
          rows={holidays}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Aucun jour férié trouvé."
        />
      </div>

      {/* Create/Edit Modal */}
      <Modal
        open={modalOpen}
        title={
          modalMode === 'create'
            ? messages.admin.addHolidayButton
            : 'Modifier le jour férié'
        }
        onClose={() => setModalOpen(false)}
      >
        <form className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                Date
              </label>
              <Input
                label=" "
                type="date"
                value={holidayDate}
                onChange={(e) => setHolidayDate(e.target.value)}
                className="w-full"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                Libellé
              </label>
              <Input
                label=" "
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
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
              disabled={modalLoading || !holidayDate || !label}
            >
              {modalLoading ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      </Modal>
      <ConfirmActionModal
        open={pendingDeleteId !== null}
        title={messages.admin.deleteHolidayButton}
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
