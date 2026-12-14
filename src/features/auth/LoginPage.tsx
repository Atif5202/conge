import { useEffect, useState } from 'react';
import { apiRequest } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { BootstrapStatusResponse } from '../../shared/types';
import { BrandMark } from '../../shared/ui/BrandMark';
import { Alert } from '../../shared/ui/Alert';
import { useAuth } from './AuthContext';
import { BootstrapForm } from './components/BootstrapForm';
import { PasswordResetForm } from './components/PasswordResetForm';
import { SignInForm } from './components/SignInForm';

type AuthView = 'login' | 'reset';

export function LoginPage() {
  const messages = getMessages('fr');
  const { loginWithSession } = useAuth();

  const [view, setView] = useState<AuthView>('login');
  const [bootstrap, setBootstrap] = useState<BootstrapStatusResponse | null>(null);
  const [prefillMatricule, setPrefillMatricule] = useState('');
  const [statusInfo, setStatusInfo] = useState<string | null>(null);

  const loadBootstrapStatus = async () => {
    try {
      const status = await apiRequest<BootstrapStatusResponse>('/auth/bootstrap-status');
      setBootstrap(status);
    } catch {
      setBootstrap({
        needsBootstrap: false,
        setupAvailable: false,
        setupTokenRequired: false,
      });
    }
  };

  useEffect(() => {
    void loadBootstrapStatus();
  }, []);

  return (
    <div className="min-h-screen bg-[var(--bg-outer)] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-4xl rounded-[28px] bg-dot-grid shadow-[0_24px_64px_-16px_rgba(20,21,23,0.18)] border border-white/70 overflow-hidden grid grid-cols-1 md:grid-cols-[0.88fr_1.12fr]">
        <div className="bg-[#141517] text-white p-8 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <BrandMark width={28} height={24} />
            <div className="space-y-2">
              <h1 className="text-2xl tracking-tight text-white">
                <span className="font-normal">Gestion </span>
                <span className="font-bold">des Congés</span>
              </h1>
              <p className="text-sm text-[#b8bec9] leading-relaxed">{messages.app.tagline}</p>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl bg-[#1e2024] border border-white/10 p-4 text-xs text-[#d1d5db]">
            <p className="font-semibold text-white">Règles d&apos;acquisition</p>
            <p className="leading-relaxed">
              2 jours acquis par mois, cumulés sans plafond ni remise à zéro en fin d&apos;année.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-8 flex flex-col justify-center">
          {bootstrap?.needsBootstrap && !bootstrap.setupAvailable ? (
            <Alert tone="error">{messages.auth.bootstrapUnavailable}</Alert>
          ) : bootstrap?.needsBootstrap ? (
            <BootstrapForm
              setupTokenRequired={bootstrap.setupTokenRequired}
              onBootstrapped={async (matricule, infoMessage) => {
                setPrefillMatricule(matricule);
                setStatusInfo(infoMessage);
                await loadBootstrapStatus();
              }}
            />
          ) : view === 'login' ? (
            <SignInForm
              key={prefillMatricule}
              initialMatricule={prefillMatricule}
              initialInfo={statusInfo}
              onSuccess={loginWithSession}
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
    </div>
  );
}
