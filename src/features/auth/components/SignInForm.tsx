import { useState, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../../shared/api/http-client';
import { getMessages } from '../../../shared/i18n';
import type { AuthSessionResponse } from '../../../shared/types';
import { Alert } from '../../../shared/ui/Alert';
import { Button } from '../../../shared/ui/Button';
import { ActionIcon } from '../../../shared/ui/ActionIcon';
import { Input } from '../../../shared/ui/Input';

interface SignInFormProps {
  initialMatricule?: string;
  initialInfo?: string | null;
  onSuccess: (session: AuthSessionResponse, rememberMe: boolean) => void;
  onForgotPassword: () => void;
}

export function SignInForm({
  initialMatricule = '',
  initialInfo = null,
  onSuccess,
  onForgotPassword,
}: SignInFormProps) {
  const messages = getMessages('fr');
  const [matricule, setMatricule] = useState(initialMatricule);
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await apiRequest<AuthSessionResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ matricule, password, rememberMe }),
      });
      onSuccess(session, rememberMe);
    } catch (err) {
      setError(err instanceof Error ? err.message : messages.app.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">{messages.auth.title}</h2>
        <p className="text-sm text-[var(--text-secondary)]">{messages.auth.subtitle}</p>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {!error && initialInfo ? <Alert tone="success">{initialInfo}</Alert> : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label={messages.auth.matriculeLabel}
          placeholder={messages.auth.matriculePlaceholder}
          required
          value={matricule}
          onChange={(e) => setMatricule(e.target.value)}
          autoComplete="username"
        />
        <Input
          label={messages.auth.passwordLabel}
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
        <label className="inline-flex items-center gap-2 text-sm text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(event) => setRememberMe(event.target.checked)}
            className="h-4 w-4 rounded border-[var(--border-input-normal)] accent-[var(--accent-primary)]"
          />
          {messages.auth.rememberMe}
        </label>
        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={onForgotPassword}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
          >
            <ActionIcon name="reset-password" className="h-3.5 w-3.5" />
            {messages.auth.forgotPasswordLink}
          </button>
          <Button icon={<ActionIcon name="login" />} type="submit" disabled={submitting}>
            {messages.auth.signInButton}
          </Button>
        </div>
      </form>
    </section>
  );
}
