import { useState, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../../shared/api/http-client';
import { getMessages } from '../../../shared/i18n';
import type { BootstrapAdminInput } from '../../../shared/types';
import { Alert } from '../../../shared/ui/Alert';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';

interface BootstrapFormProps {
  setupTokenRequired: boolean;
  onBootstrapped: (matricule: string, infoMessage: string) => Promise<void>;
}

export function BootstrapForm({ setupTokenRequired, onBootstrapped }: BootstrapFormProps) {
  const messages = getMessages('fr');
  const [admin, setAdmin] = useState<BootstrapAdminInput>({
    matricule: 'MAT-0001',
    firstName: '',
    lastName: '',
    email: '',
    password: '',
  });
  const [setupToken, setSetupToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest<{ initializedCount: number; matricule: string }>('/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ ...admin, ...(setupTokenRequired ? { setupToken } : {}) }),
      });
      await onBootstrapped(
        admin.matricule,
        `Compte administrateur créé (${admin.matricule}). Connectez-vous avec ce matricule et le mot de passe défini.`,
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
          label="Matricule administrateur"
          required
          minLength={3}
          maxLength={32}
          value={admin.matricule}
          onChange={(e) => setAdmin({ ...admin, matricule: e.target.value })}
          autoComplete="username"
        />
        <Input
          label="Prénom"
          required
          maxLength={80}
          value={admin.firstName}
          onChange={(e) => setAdmin({ ...admin, firstName: e.target.value })}
          autoComplete="given-name"
        />
        <Input
          label="Nom"
          required
          maxLength={80}
          value={admin.lastName}
          onChange={(e) => setAdmin({ ...admin, lastName: e.target.value })}
          autoComplete="family-name"
        />
        <Input
          label="Adresse e-mail"
          type="email"
          required
          maxLength={160}
          value={admin.email}
          onChange={(e) => setAdmin({ ...admin, email: e.target.value })}
          autoComplete="email"
        />
        <Input
          label="Mot de passe (8 caractères minimum)"
          type="password"
          required
          minLength={8}
          maxLength={128}
          value={admin.password}
          onChange={(e) => setAdmin({ ...admin, password: e.target.value })}
          autoComplete="new-password"
        />
        {setupTokenRequired ? (
          <Input
            label="Jeton de première configuration"
            type="password"
            required
            minLength={32}
            maxLength={256}
            value={setupToken}
            onChange={(e) => setSetupToken(e.target.value)}
            autoComplete="off"
          />
        ) : null}
        <Button type="submit" disabled={submitting} className="w-full">
          {messages.auth.bootstrapButton}
        </Button>
      </form>

    </section>
  );
}
