import { useId, type SelectHTMLAttributes } from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: SelectOption[];
  error?: string | null;
  placeholderOption?: string;
}

export function Select({
  label,
  options,
  error,
  placeholderOption,
  id,
  className = '',
  ...rest
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  // Determine the border class based on state
  let borderClass: string;
  if (error) {
    borderClass = 'border-[var(--border-input-error)]';
  } else {
    borderClass = 'border-[var(--border-input-normal)] hover:border-[var(--border-input-hover)] focus:border-[var(--border-input-focus)]';
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-xs font-medium text-[var(--text-label)] whitespace-nowrap">
        {label}
      </label>
      <select
        {...rest}
        id={selectId}
        aria-invalid={Boolean(error)}
        className={['w-full min-h-[42px] rounded-lg border bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-[var(--text-primary)] transition-colors duration-150 disabled:bg-[var(--bg-subtle)] disabled:cursor-not-allowed', borderClass, className]
          .filter(Boolean)
          .join(' ')}
      >
        {placeholderOption !== undefined ? <option value="">{placeholderOption}</option> : null}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error ? <p className="text-xs text-[var(--status-error)]">{error}</p> : null}
    </div>
  );
}