import { ArrowRight, CalendarCheck2, Clock3 } from 'lucide-react';
import { getMessages } from '../../../shared/i18n';

interface DashboardBentoCardsProps {
  balanceDays: number;
  monthlyAccrualDays: number;
  approvedDays: number;
  pendingDays: number;
  onStartNewRequest: () => void;
}

function GeometricEmblem() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true">
      <rect x="4" y="8" width="12" height="12" rx="4" transform="rotate(-12 4 8)" fill="#22C55E" />
      <rect x="16" y="4" width="12" height="12" rx="4" transform="rotate(8 16 4)" fill="#38BDF8" />
      <rect x="14" y="16" width="13" height="13" rx="4" transform="rotate(-6 14 16)" fill="#F43F5E" />
      <rect x="6" y="17" width="10" height="10" rx="3" fill="#A855F7" fillOpacity="0.9" />
    </svg>
  );
}

export function DashboardBentoCards({
  balanceDays,
  monthlyAccrualDays,
  approvedDays,
  pendingDays,
  onStartNewRequest,
}: DashboardBentoCardsProps) {
  const messages = getMessages('fr');
  const totalActiveDays = approvedDays + pendingDays;
  const projectedDays = Math.max(0, balanceDays - pendingDays);
  const balanceSegments = Math.max(0, Math.min(8, Math.round((balanceDays / 24) * 8)));
  const usedSegments = Math.max(0, Math.min(8, Math.round((totalActiveDays / 24) * 8)));
  const balancePercent = Math.min(100, Math.round((balanceDays / 24) * 100));

  return (
    <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
      {/* Card 1: Mon solde */}
      <div className="rounded-[24px] bg-[var(--pastel-lavender)] p-5 flex flex-col justify-between gap-5 border border-[var(--border-hairline)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center shadow-2xs text-[var(--text-primary)]">
              <CalendarCheck2 className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              {messages.balances.currentBalanceLabel}
            </span>
          </div>
          <span className="rounded-full bg-[var(--accent-primary)] px-3 py-1 text-xs font-medium text-[var(--bg-canvas)] font-mono-tabular whitespace-nowrap">
            +{monthlyAccrualDays} j / mois
          </span>
        </div>

        <div className="flex items-baseline gap-2">
          <span className="text-4xl font-bold font-mono-tabular tracking-tight text-[var(--text-primary)]">
            {balanceDays}
          </span>
          <span className="text-xs text-[var(--text-secondary)] font-mono-tabular">
            / 24 j annuels ({balancePercent}%)
          </span>
        </div>

        <div className="grid grid-cols-8 gap-1.5" aria-hidden="true">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={`bal-seg-${idx}`}
              className={`h-9 rounded-lg transition-colors ${
                idx < balanceSegments
                  ? 'bg-[var(--pastel-lavender-bar)]'
                  : 'border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/40'
              }`}
/>
          ))}
        </div>
      </div>

      {/* Card 2: Solde Prévisionnel */}
      <div className="rounded-[24px] bg-[var(--pastel-ice)] p-5 flex flex-col justify-between gap-5 border border-[var(--border-hairline)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center shadow-2xs text-[var(--text-primary)]">
              <Clock3 className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              {messages.balances.projectedBalanceLabel}
            </span>
          </div>
          <span className="rounded-full bg-[var(--accent-primary)] px-3 py-1 text-xs font-medium text-[var(--bg-canvas)] font-mono-tabular whitespace-nowrap">
            {pendingDays} j en attente
          </span>
        </div>

        <div className="flex items-baseline gap-2">
          <span className="text-4xl font-bold font-mono-tabular tracking-tight text-[var(--text-primary)]">
            {projectedDays}
          </span>
          <span className="text-xs text-[var(--text-secondary)] font-mono-tabular">
            / 24 j annuels
          </span>
        </div>

        <div className="grid grid-cols-8 gap-1.5" aria-hidden="true">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={`proj-seg-${idx}`}
              className={`h-9 rounded-lg transition-colors ${
                idx < usedSegments
                  ? 'bg-[var(--pastel-ice-bar)]'
                  : 'border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/40'
              }`}
/>
          ))}
        </div>
      </div>

      {/* Card 3: CTA */}
      <div className="rounded-[24px] bg-[var(--accent-primary)] text-[var(--bg-canvas)] p-5 flex flex-col justify-between gap-5 md:col-span-2 xl:col-span-1">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold leading-snug text-[var(--bg-canvas)]">
              Planifier vos prochains congés
            </h2>
            <p className="text-xs text-[var(--bg-canvas)]/70 leading-relaxed">
              Report intégral en fin d&apos;année, sans plafond ni expiration.
            </p>
          </div>
          <div className="shrink-0">
            <GeometricEmblem />
          </div>
        </div>

        <button
          type="button"
          onClick={onStartNewRequest}
          className="w-full rounded-full bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--text-primary)] hover:opacity-90 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>Poser un congé</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
