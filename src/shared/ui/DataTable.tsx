import type { ReactNode } from 'react';
import { formatMessage, getMessages } from '../i18n';
import { Button } from './Button';
import { ActionIcon } from './ActionIcon';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  noWrap?: boolean;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  emptyMessage?: string;
  minWidthClass?: string;
  page?: number;
  totalPages?: number;
  total?: number;
  onPageChange?: (nextPage: number) => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyMessage,
  minWidthClass = 'min-w-[720px]',
  page = 1,
  totalPages = 1,
  total = rows.length,
  onPageChange,
}: DataTableProps<T>) {
  const messages = getMessages('fr');

  if (loading) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <div className="space-y-3" aria-busy="true" aria-label={messages.app.loading}>
          <div className="h-4 w-1/3 rounded-lg bg-[var(--bg-subtle)]" />
          <div className="h-9 w-full rounded-lg bg-[var(--bg-subtle)]" />
          <div className="h-9 w-full rounded-lg bg-[var(--bg-subtle)]" />
          <div className="h-9 w-full rounded-lg bg-[var(--bg-subtle)]" />
        </div>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
        <p className="text-sm text-[var(--text-secondary)]">
          {emptyMessage ?? messages.app.noData}
        </p>
      </div>
    );
  }

  return (
    <div className="data-table-shell rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className={`data-table w-full ${minWidthClass} border-collapse text-left text-sm`}>
          <thead>
            <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`px-5 py-3.5 text-xs font-semibold text-[var(--text-secondary)] whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                className="hover:bg-[var(--bg-subtle)]/70 transition-colors duration-100"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-5 py-3.5 align-middle text-[var(--text-primary)] ${
                      col.noWrap !== false ? 'whitespace-nowrap' : ''
                    } ${col.align === 'right' ? 'text-right tabular-nums' : 'text-left'}`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {onPageChange && totalPages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] px-5 py-3 bg-[var(--bg-subtle)]">
          <p className="text-xs text-[var(--text-secondary)] tabular-nums">
            {formatMessage(messages.app.pageSummary, { page, totalPages, total })}
          </p>
          <div className="flex items-center gap-2">
            <Button
              icon={<ActionIcon name="previous" />}
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              {messages.app.previousPage}
            </Button>
            <Button
              icon={<ActionIcon name="next" />}
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              {messages.app.nextPage}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
