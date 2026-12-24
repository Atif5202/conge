import { useMemo } from 'react';
import { getMessages } from '../../../shared/i18n';
import { Button } from '../../../shared/ui/Button';
import { ActionIcon } from '../../../shared/ui/ActionIcon';
import { Input } from '../../../shared/ui/Input';
import { Select } from '../../../shared/ui/Select';
import type { LeaveStatus } from '../../../shared/types';

interface LeaveRequestFiltersProps {
  search: string;
  statusFilter: string;
  startDateFilter: string;
  endDateFilter: string;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  onReset: () => void;
}

export function LeaveRequestFilters({
  search,
  statusFilter,
  startDateFilter,
  endDateFilter,
  onSearchChange,
  onStatusChange,
  onStartDateChange,
  onEndDateChange,
  onReset,
}: LeaveRequestFiltersProps) {
  const messages = getMessages('fr');

  const statusOptions = useMemo(
    () => [
      { value: '', label: 'Tous les statuts' },
      { value: 'pending', label: messages.statuses.pending },
      { value: 'approved', label: messages.statuses.approved },
      { value: 'rejected', label: messages.statuses.rejected },
      { value: 'cancelled', label: messages.statuses.cancelled },
    ],
    [messages.statuses],
  );

  const hasFilters =
    search.length > 0 ||
    statusFilter.length > 0 ||
    startDateFilter.length > 0 ||
    endDateFilter.length > 0;

  // Compute filter container classes
  const filterClasses = `rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4`;

  return (
    <div className={filterClasses}>
      <div className="w-full grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1fr_auto_auto_auto_auto] gap-4 items-end">
        <div className="min-w-0">
          <Input
            label="Recherche"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={messages.leaveRequests.searchPlaceholder}
          />
        </div>

        <div className="min-w-0">
          <Select
            label="Statut"
            value={statusFilter}
            placeholderOption="Tous les statuts"
            options={statusOptions}
            onChange={(e) => onStatusChange(e.target.value)}
          />
        </div>

        <div className="min-w-0">
          <Input
            label="Date de début"
            type="date"
            value={startDateFilter}
            onChange={(e) => onStartDateChange(e.target.value)}
          />
        </div>

        <div className="min-w-0">
          <Input
            label="Date de fin"
            type="date"
            value={endDateFilter}
            onChange={(e) => onEndDateChange(e.target.value)}
          />
        </div>

        <div className="flex items-end">
          {hasFilters ? (
            <Button
              icon={<ActionIcon name="cancel" />}
              type="button"
              variant="secondary"
              size="sm"
              onClick={onReset}
              className="w-full xl:w-auto whitespace-nowrap"
            >
              Réinitialiser
            </Button>
          ) : (
            <div className="hidden xl:block h-[42px] w-[1px]" />
          )}
        </div>
      </div>
    </div>
  );
}