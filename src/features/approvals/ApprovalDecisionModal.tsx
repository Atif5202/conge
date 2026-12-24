import { useEffect, useState, type FormEvent } from 'react';
import { getUserFriendlyErrorMessage } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { LeaveRequestItem } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';
import { formatIsoDateLabel } from '../../shared/working-days';

interface ApprovalDecisionModalProps {
  request: LeaveRequestItem | null;
  decision: 'approve' | 'reject' | null;
  onClose: () => void;
  onSubmit: (requestId: number, decision: 'approve' | 'reject', comment: string) => Promise<void>;
}

export function ApprovalDecisionModal({
  request,
  decision,
  onClose,
  onSubmit,
}: ApprovalDecisionModalProps) {
  const messages = getMessages('fr');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setComment('');
    setError(null);
  }, [request, decision]);

  const open = Boolean(request && decision);
  const title =
    decision === 'approve'
      ? messages.approvals.modalTitleApprove
      : messages.approvals.modalTitleReject;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!request || !decision) {
      return;
    }
    if (comment.trim().length < 1) {
      setError(messages.approvals.commentRequiredError);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(request.id, decision, comment);
      onClose();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err, messages.app.unexpectedError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} title={title} onClose={onClose}>
      {request && decision ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="text-sm text-[var(--text-secondary)] space-y-1">
            <p>
              <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                {request.matricule}
              </span>{' '}
              · {request.agentName}
            </p>
            <p>
              {request.leaveTypeLabel} · {formatIsoDateLabel(request.startDate)} -{' '}
              {formatIsoDateLabel(request.endDate)} ({request.workingDays} j)
            </p>
          </div>

          {error ? <Alert tone="error">{error}</Alert> : null}

          <Input
            label={messages.approvals.commentLabel}
            required
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Motif ou précision pour l'agent"
          />

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button icon={<ActionIcon name="cancel" />} variant="secondary" onClick={onClose} disabled={submitting}>
              {messages.app.cancel}
            </Button>
            <Button
              icon={<ActionIcon name={decision === 'reject' ? 'reject' : 'approve'} />}
              type="submit"
              variant={decision === 'reject' ? 'danger' : 'primary'}
              disabled={submitting}
            >
              {decision === 'approve'
                ? messages.approvals.approveButton
                : messages.approvals.rejectButton}
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
