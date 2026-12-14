import { useState, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../../shared/api/http-client';
import { getMessages } from '../../../shared/i18n';
import type { BootstrapStatusResponse } from '../../../shared/types';
import { Alert } from '../../../shared/ui/Alert';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';

interface BootstrapFormProps {
  demoMatricules: BootstrapStatusResponse['demoMatricules'];
  onBootstrapped: (infoMessage: string) => Promise<void>;
}

export function BootstrapForm({ demoMatricules, onBootstrapped }: BootstrapFormProps) {
  const messages = getMessages('fr');
  const [bootstrapPassword, setBootstrapPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest<{ initializedCount: number }>('/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ password: bootstrapPassword }),
      });
      setBootstrapPassword('');
      await onBootstrapped(
        'Accès initialisés. Connectez-vous avec votre matricule et le mot de passe défini.',
      );
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          {messages.auth.bootstrapTitle}
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">{messages.auth.bootstrapSubtitle}</p>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Mot de passe initial (8 caractères minimum)"
          type="password"
          required
          minLength={8}
          value={bootstrapPassword}
          onChange={(e) => setBootstrapPassword(e.target.value)}
          autoComplete="new-password"
        />
        <Button type="submit" disabled={submitting} className="w-full">
          {messages.auth.bootstrapButton}
        </Button>
      </form>

      {demoMatricules.length > 0 ? (
        <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            {messages.auth.bootstrapDemoListTitle}
          </p>
          <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
            {demoMatricules.map((item) => (
              <li key={item.matricule} className="flex items-center justify-between gap-2">
                <span className="font-mono-tabular text-[var(--text-primary)]">
                  {item.matricule}
                </span>
                <span>
                  {item.label} · {messages.roles[item.role]}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
