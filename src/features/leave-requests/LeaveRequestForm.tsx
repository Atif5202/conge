import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../shared/api/http-client';
import { formatMessage, getMessages } from '../../shared/i18n';
import { REQUESTABLE_LEAVE_TYPE_CODES } from '../../shared/leave-types';
import type { HalfDayOption, LeaveTypeItem } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { Input } from '../../shared/ui/Input';
import { Select } from '../../shared/ui/Select';
import { Textarea } from '../../shared/ui/Textarea';
import {
  calculateWorkingDays,
  formatIsoDateLabel,
  getCurrentIsoDateInTimeZone,
  getNextWorkingDay,
} from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';

interface LeaveRequestFormProps {
  availableDays: number;
  onCreated: () => void;
}

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 Mo
const MAX_FILE_COUNT = 10;

function isPdfFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.pdf') &&
    (!file.type || file.type === 'application/pdf');
}

export function LeaveRequestForm({ availableDays, onCreated }: LeaveRequestFormProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeItem[]>([]);
  const [leaveTypeId, setLeaveTypeId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [halfDay, setHalfDay] = useState<HalfDayOption>('none');
  const [reason, setReason] = useState<string>('');
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const successAlertRef = useRef<HTMLDivElement>(null);
  const [holidayDates, setHolidayDates] = useState<Set<string>>(new Set());
  const formDirtyRef = useRef<boolean>(false);

  useEffect(() => {
    const loadRefs = async () => {
      try {
        const [typesRes, holidaysRes] = await Promise.all([
          apiRequest<{ items: LeaveTypeItem[] }>('/leave-requests/types'),
          apiRequest<{ items: Array<{ holidayDate: string }> }>('/admin/holidays'),
        ]);
        const items = typesRes.items.filter((t) => REQUESTABLE_LEAVE_TYPE_CODES.has(t.code));
        setLeaveTypes(items);
        if (items.length > 0) {
          setLeaveTypeId(String(items[0].id));
        }
        const holidays = new Set(holidaysRes.items.map((h) => h.holidayDate));
        setHolidayDates(holidays);
      } catch (err) {
        setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
      }
    };
    void loadRefs();
  }, [messages.app.unexpectedError]);

  // Rend l'alerte de confirmation visible même quand le formulaire a été
  // rempli jusqu'en bas : on amène l'alerte dans le champ de vision.
  useEffect(() => {
    if (success) {
      successAlertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [success]);

  // Avertissement en cas de modifications non sauvegardées avant de quitter la page.
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (formDirtyRef.current) {
        event.preventDefault();
        event.returnValue = 'Vous avez des modifications non sauvegardées. Êtes-vous sûr de vouloir quitter ?';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const estimatedDays = useMemo(() => {
    if (!startDate || !endDate || startDate > endDate) {
      return 0;
    }
    return calculateWorkingDays({
      startDate,
      endDate,
      halfDay,
      holidayDates,
    });
  }, [startDate, endDate, halfDay, holidayDates]);

  const insufficientBalance = estimatedDays > 0 && estimatedDays > availableDays;
  const minimumStartDate = user
    ? getNextWorkingDay(getCurrentIsoDateInTimeZone(user.timeZone), holidayDates)
    : null;
  const returnToWorkDate = endDate ? getNextWorkingDay(endDate, holidayDates) : null;

  const agentName = user ? `${user.firstName} ${user.lastName}` : '';
  const typeSelected = leaveTypeId.length > 0;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!typeSelected) {
      setError('Veuillez sélectionner un type d’absence.');
      return;
    }

    if (!minimumStartDate || startDate < minimumStartDate) {
      setError(
        `La date de début doit être au plus tôt le ${
          minimumStartDate ? formatIsoDateLabel(minimumStartDate) : 'prochain jour ouvré'
        }.`,
      );
      return;
    }

    if (estimatedDays <= 0) {
      setError(messages.leaveRequests.zeroWorkingDaysError);
      return;
    }

    if (estimatedDays > 30) {
      setError('La durée maximale d’une demande est de 30 jours ouvrés.');
      return;
    }

    if (insufficientBalance) {
      setError(
        formatMessage(messages.leaveRequests.insufficientBalanceError, {
          available: availableDays,
          requested: estimatedDays,
        }),
      );
      return;
    }

    if (!reason.trim()) {
      setError('La raison est obligatoire.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('leaveTypeId', leaveTypeId);
      formData.append('startDate', startDate);
      formData.append('endDate', endDate);
      formData.append('halfDay', halfDay);
      formData.append('reason', reason);
      for (const file of files) {
        formData.append('attachments', file);
      }

      await apiRequest('/leave-requests', {
        method: 'POST',
        body: formData,
      });
      setSuccess(messages.leaveRequests.submittedSuccess);
      setStartDate('');
      setEndDate('');
      setHalfDay('none');
      setReason('');
      setFiles([]);
      formDirtyRef.current = false;
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      onCreated();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    setStartDate('');
    setEndDate('');
    setHalfDay('none');
    setReason('');
    setFiles([]);
    formDirtyRef.current = false;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setError(null);
    setSuccess(null);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    if (selected.length > MAX_FILE_COUNT) {
      setError('Vous pouvez joindre 10 fichiers PDF au maximum.');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }
    const invalid = selected.filter(
      (f) => !isPdfFile(f) || f.size > MAX_FILE_SIZE,
    );
    if (invalid.length > 0) {
      setError('Seuls les fichiers PDF de moins de 10 Mo sont acceptés.');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }
    setFiles(selected);
    formDirtyRef.current = true;
    setError(null);
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    formDirtyRef.current = true;
  };

  const hasDates = Boolean(startDate && endDate);

  return (
    <section
      id="nouvelle-demande"
      className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 text-base font-semibold text-[var(--text-primary)]">
          {messages.leaveRequests.newRequestTitle}
        </h2>
        <span className="rounded-full bg-[var(--pastel-lavender)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] font-mono-tabular">
          Solde : {availableDays} j
        </span>
      </div>

      {messages.leaveRequests.newRequestSubtitle && (
        <p className="text-sm text-[var(--text-secondary)]">
          {messages.leaveRequests.newRequestSubtitle}
        </p>
      )}

      {error ? <Alert tone="error">{error}</Alert> : null}
      {success ? (
        <div ref={successAlertRef} className="scroll-mt-6">
          <Alert tone="success">
            <span className="font-semibold">{success}</span>
            <span className="mt-1 block text-xs">
              Votre demande sera traitée par votre responsable hiérarchique.
            </span>
          </Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Nom de l'agent (pré-rempli, non modifiable) */}
        <Select
          label={messages.leaveRequests.nameLabel}
          value={String(user?.id ?? '')}
          disabled
          options={[
            { value: String(user?.id ?? ''), label: agentName },
          ]}
          onChange={() => {}}
        />

        <Select
          label={messages.leaveRequests.typeLabel}
          value={leaveTypeId}
          required
          options={leaveTypes.map((t) => ({ value: String(t.id), label: t.label }))}
          onChange={(e) => {
            setLeaveTypeId(e.target.value);
            formDirtyRef.current = true;
          }}
        />

        <Input
          id="leave-start-date"
          label={messages.leaveRequests.startDateLabel}
          type="date"
          min={minimumStartDate ?? undefined}
          required
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
            formDirtyRef.current = true;
            if (!endDate || endDate < e.target.value) {
              setEndDate(e.target.value);
            }
          }}
        />

        <Input
          label={messages.leaveRequests.endDateLabel}
          type="date"
          required
          min={startDate || undefined}
          value={endDate}
          onChange={(e) => {
            setEndDate(e.target.value);
            formDirtyRef.current = true;
          }}
        />

        {/* Raison (champ de texte, visible dès qu'un type est sélectionné) */}
        {typeSelected && (
          <div className="md:col-span-2">
            <Textarea
              id="leave-reason"
              label={`${messages.leaveRequests.reasonLabel} *`}
              placeholder={messages.leaveRequests.reasonPlaceholder}
              required
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                formDirtyRef.current = true;
              }}
            />
          </div>
        )}

        {/* Téléchargement de documents PDF */}
        <div className="md:col-span-2">
          <label htmlFor="file-upload" className="text-xs font-medium text-[var(--text-secondary)]">
            {messages.leaveRequests.attachmentsLabel}
          </label>
          <div className="mt-2 rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors hover:border-[var(--border-input-hover)] hover:bg-[var(--bg-subtle)]">
            <input
              id="file-upload"
              type="file"
              multiple
              accept=".pdf,application/pdf"
              ref={fileInputRef}
              className="sr-only"
              onChange={handleFileChange}
            />
            <label
              htmlFor="file-upload"
              className="flex flex-col items-center gap-1 text-center text-sm text-[var(--text-secondary)] cursor-pointer"
            >
              <span className="block text-[var(--text-primary)] font-medium">
                {messages.leaveRequests.uploadAttachments}
              </span>{' '}
              <span className="block text-xs">{messages.leaveRequests.uploadAttachmentsHint}</span>
            </label>
          </div>
          {files.length > 0 && (
            <div className="mt-3 space-y-1">
              {files.map((f, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs"
                >
                  <span className="truncate max-w-[200px]">
                    {f.name} ({Math.round(f.size / 1024)} Ko)
                  </span>
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    className="inline-flex items-center gap-1 text-[var(--status-error)] hover:underline"
                  >
                    <ActionIcon name="delete" className="h-3.5 w-3.5" />
                    Retirer
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Durée estimée et date de reprise */}
        {hasDates && estimatedDays > 0 && (
          <div className="md:col-span-2 flex flex-col items-start justify-between gap-2 pt-2 border-t border-[var(--border-hairline)] sm:flex-row sm:items-center sm:gap-4">
            <div className="text-sm">
              <span className="text-[var(--text-secondary)]">Durée estimée :</span>
              <span className="ml-1 font-mono-tabular font-semibold text-[var(--text-primary)]">
                {estimatedDays} j ouvré{estimatedDays > 1 ? 's' : ''}
              </span>
            </div>
            <div className="text-sm">
              <span className="text-[var(--text-secondary)]">{messages.leaveRequests.returnDateLabel} :</span>
              <span className="ml-1 font-mono-tabular font-semibold text-[var(--text-primary)]">
                {returnToWorkDate
                  ? formatIsoDateLabel(returnToWorkDate)
                  : '—'}
              </span>
            </div>
          </div>
        )}

        <div className="md:col-span-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[var(--border-hairline)]">
          <div className="text-sm">
            <span className="text-[var(--text-secondary)]">
              {messages.leaveRequests.estimatedDaysLabel} :{' '}
            </span>
            <span
              className={`font-mono-tabular font-semibold ${
                insufficientBalance ? 'text-[var(--status-error)]' : 'text-[var(--text-primary)]'
              }`}>
              {estimatedDays} j
            </span>
            {insufficientBalance ? (
              <p className="text-xs text-[var(--status-error)] mt-1">
                {formatMessage(messages.leaveRequests.insufficientBalanceError, {
                  available: availableDays,
                  requested: estimatedDays,
                })}
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button icon={<ActionIcon name="cancel" />} type="button" variant="secondary" size="sm" onClick={handleCancel}>
              {messages.leaveRequests.cancelButton}
            </Button>
            <Button
              icon={<ActionIcon name="send" />}
              type="submit"
              variant="danger"
              size="sm"
              disabled={submitting || insufficientBalance || !typeSelected || !reason.trim()}
            >
              Envoyer la demande
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
