import { getMessages } from '../../../shared/i18n';
import { Button } from '../../../shared/ui/Button';
import { Modal } from '../../../shared/ui/Modal';

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  loading?: boolean;
}

export function ConfirmActionModal({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
  loading = false,
}: ConfirmActionModalProps) {
  const messages = getMessages('fr');

  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
    >
      <div className="space-y-4">
        <p className="text-sm text-[var(--text-primary)]">
          {message}
        </p>
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={loading}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant="danger"
            size="sm"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Suppression…' : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
