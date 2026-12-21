import { useId, type TextareaHTMLAttributes } from 'react';

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string | null;
  hint?: string;
}

export function Textarea({ label, error, hint, id, className = '', ...rest }: TextareaProps) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;

  let borderClass: string;
  if (error) {
    borderClass = 'border-[var(--border-input-error)]';
  } else {
    borderClass = 'border-[var(--border-input-normal)] hover:border-[var(--border-input-hover)] focus:border-[var(--border-input-focus)]';
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={textareaId} className="text-xs font-medium text-[var(--text-label)]">
        {label}
      </label>
      <textarea
        id={textareaId}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${textareaId}-error` : hint ? `${textareaId}-hint` : undefined}
        className={[
          'w-full min-h-[96px] rounded-lg border bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--placeholder-color)] transition-colors duration-150 disabled:bg-[var(--bg-subtle)] disabled:cursor-not-allowed',
          borderClass,
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      />
      {error ? (
        <p id={`${textareaId}-error`} className="text-xs text-[var(--status-error)]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${textareaId}-hint`} className="text-xs text-[var(--text-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
