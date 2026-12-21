import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { getMessages } from '../i18n';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function Modal({ open, title, onClose, children }: ModalProps) {
  const messages = getMessages('fr');

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#141517]/45 backdrop-blur-[3px] p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-heading"
    >
      <div className="w-full max-w-lg max-h-[calc(100vh-2rem)] flex flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[0_24px_80px_-24px_rgba(0,0,0,0.35)] overflow-hidden">
        <div className="flex shrink-0 items-start justify-between gap-4 px-6 py-5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <h2 id="modal-heading" className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={messages.app.close}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}
