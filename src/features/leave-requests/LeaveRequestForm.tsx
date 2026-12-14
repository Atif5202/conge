import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../shared/api/http-client';
import { formatMessage, getMessages } from '../../shared/i18n';
import type { HalfDayOption, HolidayItem, LeaveTypeItem } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { Input } from '../../shared/ui/Input';
import { Select } from '../../shared/ui/Select';
import { calculateWorkingDays } from '../../shared/working-days';

interface LeaveRequestFormProps {
  availableDays: number;
  onCreated: () => void;
}

export function LeaveRequestForm({ availableDays, onCreated }: LeaveRequestFormProps) {
  const messages = getMessages('fr');
  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeItem[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [leaveTypeId, setLeaveTypeId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [halfDay, setHalfDay] = useState<HalfDayOption>('none');
  const [reason, setReason] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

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

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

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

    setSubmitting(true);
    try {
      await apiRequest('/leave-requests', {
        method: 'POST',
        body: JSON.stringify({
          leaveTypeId: Number(leaveTypeId),
          startDate,
          endDate,
          halfDay,
          reason,
        }),
      });
      setSuccess(messages.leaveRequests.submittedSuccess);
      setStartDate('');
      setEndDate('');
      setHalfDay('none');
      setReason('');
      onCreated();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  };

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

      {error ? <Alert tone="error">{error}</Alert> : null}
      {success ? <Alert tone="success">{success}</Alert> : null}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Select
          label={messages.leaveRequests.typeLabel}
          value={leaveTypeId}
          required
          options={leaveTypes.map((t) => ({ value: String(t.id), label: t.label }))}
          onChange={(e) => setLeaveTypeId(e.target.value)}
        />

        <Select
          label={messages.leaveRequests.halfDayLabel}
          value={halfDay}
          options={[
            { value: 'none', label: messages.halfDay.none },
            { value: 'morning', label: messages.halfDay.morning },
            { value: 'afternoon', label: messages.halfDay.afternoon },
          ]}
          onChange={(e) => setHalfDay(e.target.value as HalfDayOption)}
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

        <div className="md:col-span-2">
          <Input
            label={messages.leaveRequests.reasonLabel}
            placeholder={messages.leaveRequests.reasonPlaceholder}
            required
            minLength={3}
            maxLength={400}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        <div className="md:col-span-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[var(--border-hairline)]">
          <div className="text-sm">
            <span className="text-[var(--text-secondary)]">
              {messages.leaveRequests.estimatedDaysLabel} :{' '}
            </span>
            <span
              className={`font-mono-tabular font-semibold ${
                insufficientBalance ? 'text-[var(--status-error)]' : 'text-[var(--text-primary)]'
              }`}
            >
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

          <Button type="submit" disabled={submitting || insufficientBalance}>
            {messages.leaveRequests.submitButton}
          </Button>
        </div>
      </form>
    </section>
  );
}
