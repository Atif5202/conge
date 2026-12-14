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

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-xs font-medium text-[var(--text-secondary)]">
        {label}
      </label>
      <select
        id={selectId}
        aria-invalid={Boolean(error)}
        className={`w-full min-h-[42px] rounded-xl border bg-white px-3.5 py-2 text-sm text-[var(--text-primary)] transition-colors duration-150 disabled:bg-[var(--bg-subtle)] disabled:cursor-not-allowed ${
          error
            ? 'border-[var(--status-error)]'
            : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)] focus:border-[#141517]'
        } ${className}`}
        {...rest}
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
