import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { getPreferredTheme, setTheme, type ThemeMode } from '../../shared/theme';
import { getMessages } from '../../shared/i18n';
import { BrandMark } from '../../shared/ui/BrandMark';
import { Alert } from '../../shared/ui/Alert';
import { useAuth } from './AuthContext';
import { PasswordResetForm } from './components/PasswordResetForm';
import { SignInForm } from './components/SignInForm';

type AuthView = 'login' | 'reset';

export function LoginPage() {
  const messages = getMessages('fr');
  const { loginWithSession, authError } = useAuth();
  const [theme, setThemeMode] = useState<ThemeMode>(() => (typeof document !== 'undefined' && document.documentElement.classList.contains('dark') ? 'dark' : getPreferredTheme()));

  const [view, setView] = useState<AuthView>('login');
  const [searchParams] = useSearchParams();
  const [prefillMatricule, setPrefillMatricule] = useState(
    () => searchParams.get('matricule') ?? '',
  );
  const [statusInfo, setStatusInfo] = useState<string | null>(null);
  const [companyLogo, setCompanyLogo] = useState<string | null>(
    () => document.documentElement.dataset.companyLogo ?? null,
  );

  useEffect(() => {
    const syncLogo = () => setCompanyLogo(document.documentElement.dataset.companyLogo ?? null);
    window.addEventListener('company-branding-updated', syncLogo);
    return () => window.removeEventListener('company-branding-updated', syncLogo);
  }, []);

  const handleThemeToggle = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    setTheme(next);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-outer)] flex flex-col items-center justify-center px-4 py-10 relative">
      <button
        type="button"
        onClick={handleThemeToggle}
        aria-label={theme === 'dark' ? 'Activer le mode clair' : 'Activer le mode sombre'}
        title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
        className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors"
      >
        {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>
      <div className="w-full max-w-4xl rounded-[28px] bg-dot-grid shadow-[0_24px_64px_-16px_rgba(0,0,0,0.2)] border border-[var(--border-hairline)] overflow-hidden grid grid-cols-1 md:grid-cols-[0.88fr_1.12fr]">
        <div className="bg-[#141517] text-white p-8 flex flex-col justify-center gap-8">
          <div className="space-y-6">
            {companyLogo ? (
              <img
                src={companyLogo}
                alt="Logo de l’entreprise"
                className="h-10 max-w-[180px] object-contain"
              />
            ) : (
              <BrandMark width={28} height={24} />
            )}
            <div className="space-y-2">
              <h1 className="text-2xl tracking-tight text-white">
                <span className="font-normal">Gestion </span>
                <span className="font-bold">des Congés</span>
              </h1>
              <p className="text-sm text-[#b8bec9] leading-relaxed">{messages.app.tagline}</p>
            </div>
          </div>

          {/* <div className="space-y-3 rounded-2xl bg-[#1e2024] border border-white/10 p-4 text-xs text-[#d1d5db]">
            <p className="font-semibold text-white">Règles d&apos;acquisition</p>
            <p className="leading-relaxed">
              2 jours acquis par mois, cumulés sans plafond ni remise à zéro en fin d&apos;année.
            </p>
          </div> */}
        </div>

        <div className="p-6 sm:p-8 flex flex-col justify-center">
          {authError ? <Alert tone="error">{authError}</Alert> : null}
          {view === 'login' ? (
            <SignInForm
              key={prefillMatricule}
              initialMatricule={prefillMatricule}
              initialInfo={statusInfo}
              onSuccess={(session, rememberMe) => loginWithSession(session, rememberMe)}
              onForgotPassword={() => {
                setStatusInfo(null);
                setView('reset');
              }}
            />
          ) : (
            <PasswordResetForm
              onBackToLogin={() => setView('login')}
              onResetComplete={(updatedMatricule, infoMessage) => {
                setPrefillMatricule(updatedMatricule);
                setStatusInfo(infoMessage);
                setView('login');
              }}
            />
          )}
        </div>
      </div>
      <nav className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-[var(--text-secondary)]">
        <Link to="/essai" className="hover:underline">Essai limité</Link>
        <Link to="/confidentialite" className="hover:underline">Politique de confidentialité</Link>
        <Link to="/mentions-legales" className="hover:underline">Mentions légales</Link>
      </nav>
    </div>
  );
}
