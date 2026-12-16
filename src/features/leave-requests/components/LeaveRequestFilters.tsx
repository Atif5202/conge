import { useMemo } from 'react';
import { getMessages } from '../../../shared/i18n';
import { Button } from '../../../shared/ui/Button';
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

  return (
    <div
      className={`rounded-[24px] border border-[var(--border-hairline)] bg-white p-5 space-y-4 ${hasFilters ? 'border-[#141517]/30' : ''}`}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-4 items-end">
        <div className="xl:col-span-4">
          <Input
            label="Recherche"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={messages.leaveRequests.searchPlaceholder}
          />
        </div>

        <div className="xl:col-span-2">
          <Select
            label="Statut"
            value={statusFilter}
            placeholderOption="Tous les statuts"
            options={statusOptions}
            onChange={(e) => onStatusChange(e.target.value)}
          />
        </div>

        <div className="xl:col-span-2">
          <Input
            label="Date de début"
            type="date"
            value={startDateFilter}
            onChange={(e) => onStartDateChange(e.target.value)}
          />
        </div>

        <div className="xl:col-span-2">
          <Input
            label="Date de fin"
            type="date"
            value={endDateFilter}
            onChange={(e) => onEndDateChange(e.target.value)}
          />
        </div>

        <div className="xl:col-span-2 flex items-end">
          {hasFilters ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onReset}
              className="w-full"
            >
              Réinitialiser
            </Button>
          ) : (
            <div className="hidden xl:block h-[42px]" />
          )}
        </div>
      </div>
    </div>
  );
}
