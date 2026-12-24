import { getMessages } from '../i18n';
import { ActionIcon, type ActionIconName } from './ActionIcon';
import { Button } from './Button';
import { Modal } from './Modal';

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  loading?: boolean;
  confirmIcon?: ActionIconName;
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
  confirmIcon = 'delete',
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
            icon={<ActionIcon name="cancel" />}
            type="button"
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={loading}
          >
            {cancelLabel}
          </Button>
          <Button
            icon={<ActionIcon name={confirmIcon} />}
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
