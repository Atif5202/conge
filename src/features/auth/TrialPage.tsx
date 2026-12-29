import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../../shared/ui/BrandMark';
import { Button } from '../../shared/ui/Button';
import { Input } from '../../shared/ui/Input';
import { Textarea } from '../../shared/ui/Textarea';
import { usePublicCompanyInfo } from '../legal/LegalPages';

interface PublicConfig {
  demoMode: boolean;
  trialEnabled: boolean;
  trialDays: number;
}

const DEMO_ACCOUNTS = [
  {
    role: 'Agent',
    matricule: 'DEMO-AGENT',
    password: 'DemoConge2026!',
    description: 'Créer, modifier et annuler une demande ; consulter son solde.',
  },
  {
    role: 'Manager',
    matricule: 'DEMO-MANAGER',
    password: 'DemoConge2026!',
    description: 'Valider ou refuser les demandes de son équipe ; voir le calendrier.',
  },
  {
    role: 'Administrateur',
    matricule: 'DEMO-ADMIN',
    password: 'DemoConge2026!',
    description: 'Gérer utilisateurs, soldes, jours fériés, audit et exports.',
  },
];

export function TrialPage() {
  const company = usePublicCompanyInfo();
  const [config, setConfig] = useState<PublicConfig>({
    demoMode: false,
    trialEnabled: true,
    trialDays: 14,
  });
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/public/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Partial<PublicConfig> | null) => {
        if (active && data) setConfig((prev) => ({ ...prev, ...data }));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const contactEmail = company.contactEmail || '';
  const mailto = contactEmail
    ? `mailto:${encodeURIComponent(contactEmail)}?subject=${encodeURIComponent('Demande d’essai – Gestion des Congés')}&body=${encodeURIComponent(
        `Nom : ${name}\nSociété : ${organization}\nE-mail : ${email}\n\nMessage :\n${message || 'Souhaite une mise à disposition d’essai.'}`,
      )}`
    : null;

  return (
    <div className="min-h-screen bg-[var(--bg-outer)] px-4 py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <BrandMark width={26} height={22} />
          <Link to="/connexion" className="text-xs font-medium text-[var(--text-secondary)] hover:underline">
            Connexion
          </Link>
        </div>

        <div className="rounded-[28px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 space-y-4 shadow-sm">
          <span className="inline-block rounded-full bg-[var(--pastel-lavender)] px-3 py-1 text-xs font-medium">
            Essai limité · {config.trialDays} jours
          </span>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
            Découvrez la gestion des congés dans votre entreprise
          </h1>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            L’essai donne accès à l’ensemble des parcours essentiels — demandes, validations, soldes,
            calendrier d’équipe et exports — sur un jeu de données fictives, sans engagement.
            À l’issue de la période d’essai, une configuration initiale de votre établissement est
            réalisée avant la mise en production.
          </p>
        </div>

        {!loading && config.demoMode ? (
          <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Démonstration vendeur (mode démo activé)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Trois comptes fictifs prêts à l’emploi, chargés par « node scripts/conge.mjs demo:seed ».
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {DEMO_ACCOUNTS.map((account) => (
                <div key={account.matricule} className="rounded-2xl border border-[var(--border-hairline)] p-4 space-y-2">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{account.role}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{account.description}</p>
                  <p className="text-xs font-mono">Matricule : <strong>{account.matricule}</strong></p>
                  <p className="text-xs font-mono">Mot de passe : <strong>{account.password}</strong></p>
                  <Link to={`/connexion?matricule=${account.matricule}`}>
                    <Button icon={null} variant="secondary" size="sm" className="w-full mt-2">
                      Utiliser ce compte
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {config.trialEnabled ? (
          <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Demander une période d’essai</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Renseignez vos coordonnées : un e-mail pré-rempli sera ouvert vers
                {contactEmail ? ` ${contactEmail}` : ' le responsable commercial'}.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input label="Nom et prénom" value={name} onChange={(e) => setName(e.target.value)} />
              <Input label="Société" value={organization} onChange={(e) => setOrganization(e.target.value)} />
              <Input label="E-mail professionnel" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <Textarea label="Effectif et besoins particuliers" value={message} onChange={(e) => setMessage(e.target.value)} rows={3} />
            {mailto ? (
              <a href={mailto}>
                <Button icon={null} variant="danger" size="sm" disabled={!name || !organization || !email}>
                  Envoyer ma demande d’essai
                </Button>
              </a>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                L’adresse de contact n’est pas encore configurée dans les paramètres de société.
              </p>
            )}
          </section>
        ) : null}

        <div className="flex flex-wrap gap-4 text-xs text-[var(--text-secondary)]">
          <Link to="/confidentialite" className="hover:underline">Politique de confidentialité</Link>
          <Link to="/mentions-legales" className="hover:underline">Mentions légales</Link>
        </div>
      </div>
    </div>
  );
}
