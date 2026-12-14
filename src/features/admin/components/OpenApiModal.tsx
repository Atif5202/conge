import { getMessages } from '../../../shared/i18n';
import { Modal } from '../../../shared/ui/Modal';

interface OpenApiModalProps {
  open: boolean;
  openApiJson: string;
  onClose: () => void;
}

export function OpenApiModal({ open, openApiJson, onClose }: OpenApiModalProps) {
  const messages = getMessages('fr');

  return (
    <Modal open={open} title={messages.admin.openApiButton} onClose={onClose}>
      <pre className="max-h-96 overflow-auto rounded-[var(--radius-md)] bg-[#f8f9fb] p-3 text-xs font-mono-tabular text-[var(--text-primary)] border border-[var(--border-hairline)]">
        {openApiJson || messages.app.loading}
      </pre>
    </Modal>
  );
}
