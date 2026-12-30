import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../../shared/ui/BrandMark';

export interface PublicCompanyInfo {
  companyName: string;
  legalForm: string;
  siret: string;
  address: string;
  phone: string;
  contactEmail: string;
  privacyContactEmail: string;
  dpoName: string;
  customDomain: string;
  brandColor: string;
  logoUrl: string;
  organizationName: string;
}

const DEFAULT_COMPANY: PublicCompanyInfo = {
  companyName: 'Gestion des Congés',
  legalForm: '',
  siret: '',
  address: '',
  phone: '',
  contactEmail: '',
  privacyContactEmail: '',
  dpoName: '',
  customDomain: '',
  brandColor: '#141517',
  logoUrl: '',
  organizationName: '',
};

export function usePublicCompanyInfo(): PublicCompanyInfo {
  const [info, setInfo] = useState<PublicCompanyInfo>(DEFAULT_COMPANY);
  useEffect(() => {
    let active = true;
    fetch('/api/public/company-settings')
      .then((res) => (res.ok ? res.json() : DEFAULT_COMPANY))
      .then((data: Partial<PublicCompanyInfo>) => {
        if (active) setInfo({ ...DEFAULT_COMPANY, ...data });
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  return info;
}

function LegalLayout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--bg-outer)] px-4 py-10">
      <div className="mx-auto max-w-3xl rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 shadow-sm space-y-6">
        <div className="flex items-center justify-between gap-4">
          <BrandMark width={26} height={22} />
          <Link to="/connexion" className="text-xs font-medium text-[var(--text-secondary)] hover:underline">
            Retour à la connexion
          </Link>
        </div>
        <h1 className="text-2xl font-semibold text-[var(--text-primary)]">{title}</h1>
        <div className="space-y-4 text-sm leading-relaxed text-[var(--text-secondary)]">{children}</div>
        <div className="border-t border-[var(--border-hairline)] pt-4 flex flex-wrap gap-4 text-xs text-[var(--text-secondary)]">
          <Link to="/confidentialite" className="hover:underline">Politique de confidentialité</Link>
          <Link to="/mentions-legales" className="hover:underline">Mentions légales</Link>
          <Link to="/essai" className="hover:underline">Essai limité</Link>
        </div>
      </div>
    </div>
  );
}

export function PrivacyPolicyPage() {
  const company = usePublicCompanyInfo();
  const contact = company.privacyContactEmail || company.contactEmail || 'l’administrateur de votre établissement';
  return (
    <LegalLayout title="Politique de confidentialité">
      <p>
        La présente politique décrit le traitement des données personnelles effectué par
        <strong> {company.companyName}</strong> dans le cadre de l’application de gestion des congés.
      </p>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">1. Responsable de traitement</h2>
      <p>
        {company.companyName}{company.legalForm ? ` (${company.legalForm})` : ''}
        {company.siret ? `, SIRET ${company.siret}` : ''}
        {company.address ? `, ${company.address}` : ''}.
        {company.dpoName ? ` Responsable de la protection des données : ${company.dpoName}.` : ''}{' '}
        Contact : {contact}.
      </p>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">2. Données collectées et finalités</h2>
      <ul className="list-disc pl-5 space-y-1">
        <li>Identité et coordonnées professionnelles (matricule, nom, prénom, adresse e-mail, équipe) : gestion des comptes et des validations.</li>
        <li>Demandes de congés (dates, type, motif, pièces jointes PDF) : instruction, suivi des soldes et calendrier d’équipe.</li>
        <li>Soldes, transactions et journal d’audit : traçabilité des décisions et conformité.</li>
        <li>Journaux techniques et sessions : sécurité, disponibilité et détection des abus.</li>
      </ul>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">3. Base légale et durée de conservation</h2>
      <p>
        Le traitement est nécessaire à l’exécution du contrat de travail et au respect des obligations
        légales de l’employeur. Les données sont conservées pour la durée nécessaire à la gestion des
        congés et à la justification des soldes, puis archivées ou supprimées selon la politique de
        conservation définie par l’établissement.
      </p>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">4. Destinataires et sous-traitants</h2>
      <p>
        Les données sont accessibles uniquement aux collaborateurs habilités selon leur rôle
        (agent, manager, RH, administrateur) et, le cas échéant, à l’hébergeur et au prestataire
        d’envoi d’e-mails. Elles ne sont pas vendues ni cédées à des tiers à des fins commerciales.
      </p>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">5. Sécurité</h2>
      <p>
        Mots de passe hachés (scrypt), sessions à durée limitée, contrôle d’accès par rôle et par
        équipe, protection CSRF, limitation de débit, sauvegardes quotidiennes et journal d’audit.
      </p>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">6. Vos droits</h2>
      <p>
        Vous disposez d’un droit d’accès, de rectification, de limitation, d’opposition et
        d’effacement de vos données, ainsi que du droit de définir des directives post-mortem.
        Adressez votre demande à {contact}. Vous pouvez également introduire une réclamation
        auprès de l’autorité de contrôle compétente (CNIL en France).
      </p>
    </LegalLayout>
  );
}

export function LegalNoticePage() {
  const company = usePublicCompanyInfo();
  return (
    <LegalLayout title="Mentions légales">
      <h2 className="text-base font-semibold text-[var(--text-primary)]">Éditeur de l’application</h2>
      <p>
        {company.companyName}{company.legalForm ? ` — ${company.legalForm}` : ''}
        {company.siret ? `, immatriculée sous le numéro SIRET ${company.siret}` : ''}
        {company.address ? `, ${company.address}` : ''}
        {company.phone ? `, téléphone : ${company.phone}` : ''}
        {company.contactEmail ? `, e-mail : ${company.contactEmail}` : ''}.
      </p>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">Hébergement</h2>
      <p>
        Les données sont hébergées sur l’infrastructure configurée par l’établissement
        {company.customDomain ? ` et accessibles via ${company.customDomain}` : ''}. Les coordonnées
        complètes de l’hébergeur sont précisées dans le contrat de services souscrit par la société.
      </p>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">Propriété intellectuelle</h2>
      <p>
        L’interface, les textes, les éléments graphiques et le code de l’application sont protégés
        par le droit d’auteur. Toute reproduction ou utilisation non autorisée est interdite.
      </p>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">Données personnelles</h2>
      <p>
        Consultez notre <Link to="/confidentialite" className="underline">politique de confidentialité</Link>{' '}
        pour connaître les modalités de traitement de vos données.
      </p>
    </LegalLayout>
  );
}
