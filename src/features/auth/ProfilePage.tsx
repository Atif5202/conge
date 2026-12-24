import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest, ApiRequestError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { UserProfile } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { Input } from '../../shared/ui/Input';
import { ConfirmActionModal } from '../../shared/ui/ConfirmActionModal';
import { useAuth } from './AuthContext';

interface ProfilePageProps {}

export function ProfilePage({}: ProfilePageProps) {
  const messages = getMessages('fr');
  const { user, refreshProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword !== confirmPassword) {
      setError('Le nouveau mot de passe et sa confirmation ne correspondent pas.');
      return;
    }

    if (newPassword.length < 8) {
      setError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      setSuccess('Mot de passe modifié avec succès.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => setLogoutConfirmOpen(true);

  if (!user) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            Mon compte
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Gérez vos informations personnelles et votre mot de passe.
          </p>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {success ? <Alert tone="success">{success}</Alert> : null}

      {/* Informations du profil */}
      <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <h2 className="text-base font-semibold text-[var(--text-primary)] mb-4">
          Informations personnelles
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-label)]">Matricule</label>
            <p className="text-sm font-mono-tabular text-[var(--text-primary)]">
              {user.matricule}
            </p>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-label)]">Nom complet</label>
            <p className="text-sm text-[var(--text-primary)]">
              {user.firstName} {user.lastName}
            </p>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-label)]">E-mail</label>
            <p className="text-sm text-[var(--text-primary)]">{user.email}</p>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-label)]">Rôle</label>
            <p className="text-sm text-[var(--text-primary)]">
              {messages.roles[user.role]}
            </p>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-label)]">Équipe</label>
            <p className="text-sm text-[var(--text-primary)]">
              {user.teamName ?? 'Aucune'}
            </p>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-label)]">Fuseau horaire</label>
            <p className="text-sm text-[var(--text-primary)]">{user.timeZone}</p>
          </div>
        </div>
      </section>

      {/* Changement de mot de passe */}
      <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <h2 className="text-base font-semibold text-[var(--text-primary)] mb-4">
          Changer le mot de passe
        </h2>
        <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
          <div className="space-y-1">
            <Input
              id="current-password"
              label="Mot de passe actuel"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full"
            />
          </div>
          <div className="space-y-1">
            <Input
              id="new-password"
              label="Nouveau mot de passe"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full"
            />
          </div>
          <div className="space-y-1">
            <Input
              id="confirm-password"
              label="Confirmer le nouveau mot de passe"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full"
            />
          </div>
          <Button
            icon={<ActionIcon name="save" />}
            type="submit"
            variant="danger"
            size="md"
            disabled={submitting}
          >
            {submitting ? 'Enregistrement…' : 'Modifier le mot de passe'}
          </Button>
        </form>
      </section>

      <div className="pt-4">
        <Button
          icon={<ActionIcon name="logout" />}
          type="button"
          variant="secondary"
          size="md"
          onClick={handleLogout}
        >
          Se déconnecter
        </Button>
      </div>
      <ConfirmActionModal
        open={logoutConfirmOpen}
        title={messages.app.logout}
        message={messages.auth.confirmLogout}
        confirmLabel={messages.app.logout}
        cancelLabel={messages.app.cancel}
        confirmIcon="logout"
        onClose={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          void logout();
        }}
      />
    </div>
  );
}
