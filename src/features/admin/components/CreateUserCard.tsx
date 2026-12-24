import { useState, useEffect, useMemo, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../../shared/api/http-client';
import { getMessages } from '../../../shared/i18n';
import type { RoleCode, TeamItem } from '../../../shared/types';
import { Button } from '../../../shared/ui/Button';
import { ActionIcon } from '../../../shared/ui/ActionIcon';
import { Input } from '../../../shared/ui/Input';
import { Select } from '../../../shared/ui/Select';
import { useAuth } from '../../auth/AuthContext';
import { getAgentTeamOptions } from '../agent-team-options';

interface CreateUserCardProps {
  teams: TeamItem[];
  onSuccess: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

export function CreateUserCard({ teams, onSuccess, onError }: CreateUserCardProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [newMatricule, setNewMatricule] = useState('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<RoleCode>('agent');
  const [newTeamId, setNewTeamId] = useState<string>('');
  const [newPassword, setNewPassword] = useState('');

  const teamOptions = useMemo(() => {
    return newRole === 'agent'
      ? getAgentTeamOptions(teams, user?.organizationId ?? null)
      : teams.map((team) => ({ value: String(team.id), label: team.name }));
  }, [newRole, teams, user?.organizationId]);

  useEffect(() => {
    // Quand le rôle change, on réinitialise l'équipe pour éviter les résidus.
    setNewTeamId('');
  }, [newRole]);

  const handleCreateUser = async (event: FormEvent) => {
    event.preventDefault();
    if (newRole === 'agent' && !newTeamId) {
      onError('Sélectionnez une équipe gérée par un manager ou un administrateur actif de votre établissement.');
      return;
    }

    try {
      await apiRequest('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          matricule: newMatricule,
          firstName: newFirstName,
          lastName: newLastName,
          email: newEmail,
          role: newRole,
          teamId: newTeamId ? Number(newTeamId) : null,
          timeZone: 'Europe/Paris',
          initialPassword: newPassword,
        }),
      });
      setNewMatricule('');
      setNewFirstName('');
      setNewLastName('');
      setNewEmail('');
      setNewTeamId('');
      setNewPassword('');
      await onSuccess('Utilisateur créé.');
    } catch (err) {
      onError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    }
  };

  return (
    <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
        {messages.admin.usersTitle}
      </h3>
      <form
        onSubmit={handleCreateUser}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
      >
        <Input
          label="Matricule"
          placeholder="MAT-0401"
          required
          value={newMatricule}
          onChange={(e) => setNewMatricule(e.target.value)}
        />
        <Input
          label="Prénom"
          required
          value={newFirstName}
          onChange={(e) => setNewFirstName(e.target.value)}
        />
        <Input
          label="Nom"
          required
          value={newLastName}
          onChange={(e) => setNewLastName(e.target.value)}
        />
        <Input
          label="E-mail"
          type="email"
          required
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
        />
        <Select
          label="Rôle"
          value={newRole}
          options={[
            { value: 'agent', label: messages.roles.agent },
            { value: 'manager', label: messages.roles.manager },
            { value: 'hr', label: messages.roles.hr },
          ]}
          onChange={(e) => setNewRole(e.target.value as RoleCode)}
        />
        <Select
          label={newRole === 'agent' ? 'Équipe (manager)' : 'Équipe'}
          value={newTeamId}
          placeholderOption={newRole === 'agent' ? 'Sélectionnez un manager' : 'Aucune équipe'}
          options={teamOptions}
          required={newRole === 'agent'}
          disabled={newRole === 'agent' && teamOptions.length === 0}
          onChange={(e) => setNewTeamId(e.target.value)}
        />
        {newRole === 'agent' && teamOptions.length === 0 ? (
          <p className="text-xs text-[var(--status-warning)] sm:col-span-2 lg:col-span-3">
            Aucune équipe n’est associée à un manager ou un administrateur actif de votre établissement. Affectez d’abord un responsable actif à une équipe.
          </p>
        ) : null}
        <Input
          label="Mot de passe initial"
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        <div className="sm:col-span-2 flex items-end justify-end">
          <Button icon={<ActionIcon name="add-user" />} type="submit">{messages.admin.createUserButton}</Button>
        </div>
      </form>
    </section>
  );
}
