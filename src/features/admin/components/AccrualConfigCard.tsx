import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../../shared/api/http-client';
import { formatMessage, getMessages } from '../../../shared/i18n';
import type { AppConfigItem } from '../../../shared/types';
import { Button } from '../../../shared/ui/Button';
import { ActionIcon } from '../../../shared/ui/ActionIcon';
import { Input } from '../../../shared/ui/Input';
import { getCurrentYearMonthUtc } from '../../../shared/working-days';

interface AccrualConfigCardProps {
  config: AppConfigItem | null;
  onSuccess: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

export function AccrualConfigCard({ config, onSuccess, onError }: AccrualConfigCardProps) {
  const messages = getMessages('fr');
  const [monthlyRateInput, setMonthlyRateInput] = useState(
    String(config?.monthlyAccrualDays ?? 2),
  );
  const [accrualPeriod, setAccrualPeriod] = useState(getCurrentYearMonthUtc());

  useEffect(() => {
    if (config) {
      setMonthlyRateInput(String(config.monthlyAccrualDays));
    }
  }, [config]);

  const handleSaveConfig = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await apiRequest<AppConfigItem>('/admin/config', {
        method: 'PATCH',
        body: JSON.stringify({ monthlyAccrualDays: Number(monthlyRateInput) }),
      });
      await onSuccess("Paramètre d'acquisition mis à jour.");
    } catch (err) {
      onError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    }
  };

  const handleRunAccrual = async () => {
    try {
      const res = await apiRequest<{ periodKey: string; creditedCount: number; rate: number }>(
        '/admin/accrual/run',
        {
          method: 'POST',
          body: JSON.stringify({ periodKey: accrualPeriod }),
        },
      );
      await onSuccess(
        formatMessage(messages.admin.accrualSuccess, { credited: res.creditedCount }),
      );
    } catch (err) {
      onError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    }
  };

  return (
    <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
        {messages.admin.configTitle}
      </h3>
      <form onSubmit={handleSaveConfig} className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Input
            label={messages.admin.monthlyRateLabel}
            type="number"
            step="0.5"
            min="0.5"
            max="10"
            required
            value={monthlyRateInput}
            onChange={(e) => setMonthlyRateInput(e.target.value)}
          />
        </div>
        <Button icon={<ActionIcon name="save" />} type="submit">{messages.app.save}</Button>
      </form>

      <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Input
            label="Période (YYYY-MM)"
            value={accrualPeriod}
            onChange={(e) => setAccrualPeriod(e.target.value)}
          />
        </div>
        <Button icon={<ActionIcon name="execute" />} variant="secondary" onClick={() => void handleRunAccrual()}>
          {messages.admin.runAccrualButton}
        </Button>
      </div>
    </section>
  );
}
