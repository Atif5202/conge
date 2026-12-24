import { useState, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../../shared/api/http-client';
import { getMessages } from '../../../shared/i18n';
import { Alert } from '../../../shared/ui/Alert';
import { Button } from '../../../shared/ui/Button';
import { ActionIcon } from '../../../shared/ui/ActionIcon';
import { Input } from '../../../shared/ui/Input';

interface PasswordResetFormProps {
  onBackToLogin: () => void;
  onResetComplete: (matricule: string, infoMessage: string) => void;
}

export function PasswordResetForm({ onBackToLogin, onResetComplete }: PasswordResetFormProps) {
  const messages = getMessages('fr');
  const [step, setStep] = useState<'request' | 'confirm'>('request');
  const [matricule, setMatricule] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleRequest = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ accepted: boolean; emailConfigured: boolean }>(
        '/auth/password-reset/request',
        {
          method: 'POST',
          body: JSON.stringify({ matricule }),
        },
      );
      if (!res.emailConfigured) {
        setInfo(messages.auth.resetEmailUnavailable);
        return;
      }
      setInfo(messages.auth.resetRequestedInfo);
      setStep('confirm');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      await apiRequest<{ updated: boolean }>('/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({
          matricule,
          token,
          newPassword,
        }),
      });
      onResetComplete(matricule.toUpperCase(), messages.auth.resetSuccessInfo);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          {messages.auth.resetTitle}
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">{messages.auth.resetSubtitle}</p>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {info ? <Alert tone="success">{info}</Alert> : null}

      {step === 'request' ? (
        <form onSubmit={handleRequest} className="space-y-4">
          <Input
            label={messages.auth.matriculeLabel}
            placeholder={messages.auth.matriculePlaceholder}
            required
            value={matricule}
            onChange={(e) => setMatricule(e.target.value)}
          />
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={onBackToLogin}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:underline cursor-pointer"
            >
              <ActionIcon name="back" className="h-3.5 w-3.5" />
              {messages.auth.backToLogin}
            </button>
            <Button icon={<ActionIcon name="send" />} type="submit" disabled={submitting}>
              {messages.auth.resetRequestButton}
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleConfirm} className="space-y-4">
          <Input
            label={messages.auth.matriculeLabel}
            required
            value={matricule}
            onChange={(e) => setMatricule(e.target.value)}
          />
          <Input
            label={messages.auth.resetTokenLabel}
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
          <Input
            label={messages.auth.newPasswordLabel}
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
          />
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={onBackToLogin}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:underline cursor-pointer"
            >
              <ActionIcon name="back" className="h-3.5 w-3.5" />
              {messages.auth.backToLogin}
            </button>
            <Button icon={<ActionIcon name="save" />} type="submit" disabled={submitting}>
              {messages.auth.resetConfirmButton}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
