import { useState, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../../shared/api/http-client';
import { getMessages } from '../../../shared/i18n';
import type { HolidayItem } from '../../../shared/types';
import { Button } from '../../../shared/ui/Button';
import { ActionIcon } from '../../../shared/ui/ActionIcon';
import { Input } from '../../../shared/ui/Input';

interface HolidayConfigCardProps {
  holidays: HolidayItem[];
  onSuccess: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

export function HolidayConfigCard({ holidays, onSuccess, onError }: HolidayConfigCardProps) {
  const messages = getMessages('fr');
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayLabel, setHolidayLabel] = useState('');

  const handleAddHoliday = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await apiRequest('/admin/holidays', {
        method: 'POST',
        body: JSON.stringify({ holidayDate, label: holidayLabel }),
      });
      setHolidayDate('');
      setHolidayLabel('');
      await onSuccess('Jour férié ajouté.');
    } catch (err) {
      onError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    }
  };

  return (
    <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
        {messages.admin.holidaysTitle}
      </h3>
      <form onSubmit={handleAddHoliday} className="flex flex-wrap items-end gap-3">
        <Input
          label={messages.admin.holidayDateLabel}
          type="date"
          required
          value={holidayDate}
          onChange={(e) => setHolidayDate(e.target.value)}
        />
        <Input
          label={messages.admin.holidayLabelInput}
          required
          value={holidayLabel}
          onChange={(e) => setHolidayLabel(e.target.value)}
        />
        <Button icon={<ActionIcon name="add-calendar" />} type="submit">{messages.admin.addHolidayButton}</Button>
      </form>
      <p className="text-xs text-[var(--text-secondary)]">
        {holidays.length} jour(s) férié(s) configuré(s).
      </p>
    </section>
  );
}
