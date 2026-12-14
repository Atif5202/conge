import { useMemo } from 'react';
import { getMessages } from '../../../shared/i18n';
import type { LeaveRequestItem } from '../../../shared/types';
import { Select, type SelectOption } from '../../../shared/ui/Select';

const MONTH_SHORT_FR = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Juin',
  'Juil',
  'Août',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
];

function formatShortYearMonth(ym: string): string {
  const [year, monthStr] = ym.split('-');
  const idx = Number(monthStr) - 1;
  return `${MONTH_SHORT_FR[idx] ?? monthStr} ${year.slice(2)}`;
}

interface LeaveStatsChartProps {
  requests: LeaveRequestItem[];
  monthOptions: SelectOption[];
  selectedMonth: string;
  onMonthChange: (nextMonth: string) => void;
}

export function LeaveStatsChart({
  requests,
  monthOptions,
  selectedMonth,
  onMonthChange,
}: LeaveStatsChartProps) {
  const messages = getMessages('fr');

  const chartMonths = useMemo(() => {
    const baseOptions = monthOptions.slice(0, 8);
    const maxScale = 10;
    return baseOptions.map((opt) => {
      const monthReqs = requests.filter((r) => r.startDate.slice(0, 7) === opt.value);
      const approved = monthReqs
        .filter((r) => r.status === 'approved')
        .reduce((sum, r) => sum + r.workingDays, 0);
      const pending = monthReqs
        .filter((r) => r.status === 'pending')
        .reduce((sum, r) => sum + r.workingDays, 0);
      const approvedPct = Math.min(80, Math.round((approved / maxScale) * 100));
      const pendingPct = Math.min(100 - approvedPct, Math.round((pending / maxScale) * 100));
      return {
        ym: opt.value,
        label: formatShortYearMonth(opt.value),
        approved,
        pending,
        approvedPct,
        pendingPct,
      };
    });
  }, [monthOptions, requests]);

  return (
    <div className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-5 sm:p-6 flex flex-col justify-between gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="text-base font-semibold text-[#141517]">Statistiques</h2>
          <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f6f8] px-2.5 py-1">
              <span
                className="h-2 w-2 rounded-full bg-[var(--pastel-ice-bar)]"
                aria-hidden="true"
              />
              <span>Validés</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f6f8] px-2.5 py-1">
              <span
                className="h-2 w-2 rounded-full bg-[var(--pastel-pink-bar)]"
                aria-hidden="true"
              />
              <span>En attente</span>
            </span>
          </div>
        </div>

        <div className="w-44">
          <Select
            label={messages.app.monthFilterLabel}
            value={selectedMonth}
            placeholderOption={messages.app.allMonths}
            options={monthOptions}
            onChange={(e) => onMonthChange(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-8 gap-2 sm:gap-3 pt-2 items-end">
        {chartMonths.map((bar) => (
          <div key={bar.ym} className="flex flex-col items-center gap-2">
            <div className="w-full max-w-[44px] h-40 rounded-2xl overflow-hidden bg-hatched-bar border border-[#eef0f4] flex flex-col justify-end p-0.5 gap-0.5">
              {bar.pending > 0 ? (
                <div
                  style={{ height: `${Math.max(18, bar.pendingPct)}%` }}
                  className="w-full rounded-xl bg-[var(--pastel-pink-bar)] flex items-center justify-center"
                  title={`${bar.pending} j en attente`}
                >
                  <span className="rounded-full bg-[#141517] px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold text-white">
                    {bar.pending}j
                  </span>
                </div>
              ) : null}
              {bar.approved > 0 ? (
                <div
                  style={{ height: `${Math.max(18, bar.approvedPct)}%` }}
                  className="w-full rounded-xl bg-[var(--pastel-ice-bar)] flex items-center justify-center"
                  title={`${bar.approved} j validés`}
                >
                  <span className="rounded-full bg-[#141517] px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold text-white">
                    {bar.approved}j
                  </span>
                </div>
              ) : null}
            </div>
            <span className="text-[11px] font-mono-tabular text-[var(--text-muted)] whitespace-nowrap">
              {bar.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
