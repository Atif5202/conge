import { useEffect } from 'react';
import { AppRoutes } from './app/routes';
import { AuthProvider } from './features/auth/AuthContext';
import { AppErrorBoundary } from './shared/ui/AppErrorBoundary';
import { ToastProvider } from './shared/ui/Toast';

function useCompanyBranding(): void {
  useEffect(() => {
    let active = true;
    fetch('/api/public/company-settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((info: { brandColor?: string; companyName?: string; logoUrl?: string } | null) => {
        if (!active || !info) return;
        const color = info.brandColor;
        if (color && /^#[0-9A-Fa-f]{6}$/.test(color)) {
          // On ne fixe que la couleur de marque : le thème clair/sombre garde la main
          // sur --accent-primary pour préserver le contraste des boutons et badges.
          document.documentElement.style.setProperty('--brand-color', color);
        }
        if (info.companyName) {
          const trimmedName = info.companyName.trim();
          document.title =
            trimmedName.toLowerCase() === 'gestion des congés'
              ? trimmedName
              : `${trimmedName} — Gestion des Congés`;
        }
        if (info.logoUrl && /^https?:\/\//.test(info.logoUrl)) {
          document.documentElement.dataset.companyLogo = info.logoUrl;
          window.dispatchEvent(new Event('company-branding-updated'));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
}

export default function App() {
  useCompanyBranding();
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
