import { useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { CompanySettings } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { Input } from '../../shared/ui/Input';
import { Textarea } from '../../shared/ui/Textarea';

const WEEK_DAYS = [
  { value: 1, label: 'Lundi' },
  { value: 2, label: 'Mardi' },
  { value: 3, label: 'Mercredi' },
  { value: 4, label: 'Jeudi' },
  { value: 5, label: 'Vendredi' },
  { value: 6, label: 'Samedi' },
  { value: 0, label: 'Dimanche' },
];

const EMPTY_SETTINGS: Omit<CompanySettings, 'organizationId' | 'updatedAtUtc'> = {
  companyName: '',
  legalForm: '',
  siret: '',
  address: '',
  phone: '',
  contactEmail: '',
  timeZone: 'Europe/Paris',
  workingDays: [1, 2, 3, 4, 5],
  startTime: '09:00',
  endTime: '17:00',
  dailyHours: 7,
  accrualRule: '',
  privacyContactEmail: '',
  dpoName: '',
  customDomain: '',
  brandColor: '#DC2626',
  logoUrl: '',
};

type FormState = Omit<CompanySettings, 'organizationId' | 'updatedAtUtc'>;

export function CompanySettingsPage() {
  const messages = getMessages('fr');
  const [form, setForm] = useState<FormState>(EMPTY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<CompanySettings | null>('/admin/company-settings');
      if (res) {
        const { organizationId: _orgId, updatedAtUtc: _updated, ...rest } = res;
        setForm({ ...EMPTY_SETTINGS, ...rest });
      }
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleDay = (day: number) => {
    setForm((prev) => ({
      ...prev,
      workingDays: prev.workingDays.includes(day)
        ? prev.workingDays.filter((d) => d !== day)
        : [...prev.workingDays, day].sort((a, b) => a - b),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest<CompanySettings>('/admin/company-settings', {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      setFeedback('Paramètres de la société et des horaires enregistrés.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            Paramètres de société et d’horaires
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Identité, jours ouvrés, horaires, acquisition, mentions légales et personnalisation.
          </p>
        </div>
        <Button
          icon={null}
          variant="danger"
          size="sm"
          onClick={() => void handleSave()}
          disabled={saving || loading || form.workingDays.length === 0}
        >
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {feedback ? <Alert tone="success">{feedback}</Alert> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Identité de l’entreprise</h2>
          <Input label="Raison sociale" value={form.companyName} onChange={(e) => setField('companyName', e.target.value)} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Forme juridique" value={form.legalForm} onChange={(e) => setField('legalForm', e.target.value)} />
            <Input label="SIRET" value={form.siret} onChange={(e) => setField('siret', e.target.value)} />
          </div>
          <Textarea label="Adresse postale" value={form.address} onChange={(e) => setField('address', e.target.value)} rows={2} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Téléphone" value={form.phone} onChange={(e) => setField('phone', e.target.value)} />
            <Input label="E-mail de contact" type="email" value={form.contactEmail} onChange={(e) => setField('contactEmail', e.target.value)} />
          </div>
        </section>

        <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Horaires et jours ouvrés</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input label="Début de journée" type="time" value={form.startTime} onChange={(e) => setField('startTime', e.target.value)} />
            <Input label="Fin de journée" type="time" value={form.endTime} onChange={(e) => setField('endTime', e.target.value)} />
            <Input label="Heures / jour" type="number" step="0.25" min="0.5" max="12" value={String(form.dailyHours)} onChange={(e) => setField('dailyHours', Number(e.target.value))} />
          </div>
          <Input label="Fuseau horaire" value={form.timeZone} onChange={(e) => setField('timeZone', e.target.value)} hint="Ex. Europe/Paris, Africa/Antananarivo" />
          <div className="space-y-2">
            <span className="text-xs font-medium text-[var(--text-label)]">Jours ouvrés</span>
            <div className="flex flex-wrap gap-2">
              {WEEK_DAYS.map((day) => (
                <label
                  key={day.value}
                  className={`px-3 py-1.5 rounded-full border text-xs cursor-pointer ${
                    form.workingDays.includes(day.value)
                      ? 'bg-[var(--pastel-lavender)] border-[var(--border-strong)] font-medium'
                      : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mr-1.5"
                    checked={form.workingDays.includes(day.value)}
                    onChange={() => toggleDay(day.value)}
                  />
                  {day.label}
                </label>
              ))}
            </div>
          </div>
          <Textarea
            label="Règle d’acquisition et de report"
            value={form.accrualRule}
            onChange={(e) => setField('accrualRule', e.target.value)}
            rows={3}
            hint="Décrite dans la politique de congés affichée aux collaborateurs."
          />
        </section>

        <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Confidentialité et mentions légales</h2>
          <Input label="E-mail DPO / confidentialité" type="email" value={form.privacyContactEmail} onChange={(e) => setField('privacyContactEmail', e.target.value)} />
          <Input label="Nom du responsable de traitement / DPO" value={form.dpoName} onChange={(e) => setField('dpoName', e.target.value)} />
          <p className="text-xs text-[var(--text-secondary)]">
            Ces informations alimentent les pages publiques « Confidentialité » et « Mentions légales ».
          </p>
        </section>

        <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Personnalisation (option)</h2>
          <Input label="Domaine personnalisé" value={form.customDomain} onChange={(e) => setField('customDomain', e.target.value)} hint="Ex. conges.monentreprise.fr" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Couleur d’accent (#RRGGBB)" value={form.brandColor} onChange={(e) => setField('brandColor', e.target.value)} />
            <Input label="URL du logo" value={form.logoUrl} onChange={(e) => setField('logoUrl', e.target.value)} />
          </div>
        </section>
      </div>
    </div>
  );
}
