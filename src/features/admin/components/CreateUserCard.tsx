import { useState, type FormEvent } from 'react';
import { apiRequest, ApiRequestError } from '../../../shared/api/http-client';
import { getMessages } from '../../../shared/i18n';
import type { RoleCode, TeamItem } from '../../../shared/types';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';
import { Select } from '../../../shared/ui/Select';

interface CreateUserCardProps {
  teams: TeamItem[];
  onSuccess: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

export function CreateUserCard({ teams, onSuccess, onError }: CreateUserCardProps) {
  const messages = getMessages('fr');
  const [newMatricule, setNewMatricule] = useState('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<RoleCode>('agent');
  const [newTeamId, setNewTeamId] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const handleCreateUser = async (event: FormEvent) => {
    event.preventDefault();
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
      setNewPassword('');
      await onSuccess('Agent créé.');
    } catch (err) {
      onError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    }
  };

  return (
    <section className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-6 space-y-4">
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
            { value: 'admin', label: messages.roles.admin },
          ]}
          onChange={(e) => setNewRole(e.target.value as RoleCode)}
        />
        <Select
          label="Équipe"
          value={newTeamId}
          placeholderOption="Aucune équipe"
          options={teams.map((t) => ({ value: String(t.id), label: t.name }))}
          onChange={(e) => setNewTeamId(e.target.value)}
        />
        <Input
          label="Mot de passe initial"
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        <div className="sm:col-span-2 flex items-end justify-end">
          <Button type="submit">{messages.admin.createUserButton}</Button>
        </div>
      </form>
    </section>
  );
}
