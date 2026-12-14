import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../shared/api/http-client';
import { formatMessage, getMessages } from '../../shared/i18n';
import type { HalfDayOption, HolidayItem, LeaveTypeItem } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { Input } from '../../shared/ui/Input';
import { Select } from '../../shared/ui/Select';
import { calculateWorkingDays } from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';

interface LeaveRequestFormProps {
  availableDays: number;
  onCreated: () => void;
}

const ACCEPTED_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 Mo

export function LeaveRequestForm({ availableDays, onCreated }: LeaveRequestFormProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeItem[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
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

  useEffect(() => {
    const loadRefs = async () => {
      try {
        const [typesRes, holidaysRes] = await Promise.all([
          apiRequest<{ items: LeaveTypeItem[] }>('/leave-requests/types'),
          apiRequest<{ items: HolidayItem[] }>('/admin/holidays'),
        ]);
        setLeaveTypes(typesRes.items);
        if (typesRes.items.length > 0) {
          setLeaveTypeId(String(typesRes.items[0].id));
        }
        setHolidays(holidaysRes.items);
      } catch {
        // Error surfaced cleanly on submit if references missing
      }
    };
    void loadRefs();
  }, []);

  const holidayDates = useMemo(() => new Set(holidays.map((h) => h.holidayDate)), [holidays]);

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

    if (estimatedDays <= 0) {
      setError(messages.leaveRequests.zeroWorkingDaysError);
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
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setError(null);
    setSuccess(null);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    const invalid = selected.filter(
      (f) => !ACCEPTED_FILE_TYPES.includes(f.type) || f.size > MAX_FILE_SIZE,
    );
    if (invalid.length > 0) {
      setError(
        'Seuls les fichiers image (JPEG, PNG, WebP) ou PDF de moins de 10 Mo sont acceptés.',
      );
      return;
    }
    setFiles(selected);
    setError(null);
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const hasDates = Boolean(startDate && endDate);

  return (
    <section
      id="nouvelle-demande"
      className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-6 space-y-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          {messages.leaveRequests.newRequestTitle}
        </h2>
        <span className="rounded-full bg-[var(--pastel-lavender)] px-3 py-1 text-xs font-medium text-[#141517] font-mono-tabular">
          Solde : {availableDays} j
        </span>
      </div>

      {messages.leaveRequests.newRequestSubtitle && (
        <p className="text-sm text-[var(--text-secondary)]">
          {messages.leaveRequests.newRequestSubtitle}
        </p>
      )}

      {error ? <Alert tone="error">{error}</Alert> : null}
      {success ? <Alert tone="success">{success}</Alert> : null}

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
          onChange={(e) => setLeaveTypeId(e.target.value)}
        />

        <Input
          id="leave-start-date"
          label={messages.leaveRequests.startDateLabel}
          type="date"
          required
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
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
          onChange={(e) => setEndDate(e.target.value)}
        />

        {/* Raison (champ de texte, visible dès qu'un type est sélectionné) */}
        {typeSelected && (
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Raison <span className="text-[var(--status-error)]">*</span>
            </label>
            <textarea
              id="leave-reason"
              className="w-full min-h-[96px] rounded-xl border bg-white px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-150 border-[var(--border-hairline)] hover:border-[var(--border-strong)] focus:border-[#141517]"
              placeholder="Précisez le motif de votre absence"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        )}

        {/* Téléchargement de documents (image ou PDF) */}
        <div className="md:col-span-2">
          <label className="text-xs font-medium text-[var(--text-secondary)]">
            Téléchargements de documents (veuillez lire les fichiers de support)
            <span className="text-[var(--status-error)]">*</span>
          </label>
          <div className="mt-2 rounded-xl border border-[var(--border-hairline)] bg-white p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors hover:border-[var(--border-strong)] hover:bg-[#fafbfc]">
            <input
              id="file-upload"
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.pdf"
              ref={fileInputRef}
              className="sr-only"
              onChange={handleFileChange}
            />
            <label
              htmlFor="file-upload"
              className="flex flex-col items-center gap-1 text-sm text-[var(--text-secondary)] cursor-pointer"
            >
              <span className="text-[var(--text-primary)] font-medium">
                Importer un ou plusieurs fichiers (image ou PDF)
              </span>
              <span className="text-xs">JPEG, PNG, WebP ou PDF (max 10 Mo)</span>
            </label>
          </div>
          {files.length > 0 && (
            <div className="mt-3 space-y-1">
              {files.map((f, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border border-[#eef0f4] bg-[#fafbfc] text-xs"
                >
                  <span className="truncate max-w-[200px]">
                    {f.name} ({Math.round(f.size / 1024)} Ko)
                  </span>
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    className="text-[var(--status-error)] hover:underline"
                  >
                    Retirer
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Durée et date de retour (en bas du formulaire) */}
        {hasDates && estimatedDays > 0 && (
          <div className="md:col-span-2 flex items-center justify-between gap-4 pt-2 border-t border-[var(--border-hairline)]">
            <div className="text-sm">
              <span className="text-[var(--text-secondary)]">Durée :</span>
              <span className="ml-1 font-mono-tabular font-semibold text-[var(--text-primary)]">
                {estimatedDays} j ouvré{estimatedDays > 1 ? 's' : ''}
              </span>
            </div>
            <div className="text-sm">
              <span className="text-[var(--text-secondary)]">Date de retour :</span>
              <span className="ml-1 font-mono-tabular font-semibold text-[var(--text-primary)]">
                {new Date(endDate).toLocaleDateString('fr-FR', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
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
            <Button type="button" variant="secondary" size="sm" onClick={handleCancel}>
              {messages.leaveRequests.cancelButton}
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="sm"
              disabled={submitting || insufficientBalance || !typeSelected || !reason.trim()}
            >
              {messages.leaveRequests.submitButton}
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
