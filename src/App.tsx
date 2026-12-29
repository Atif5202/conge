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
          document.documentElement.style.setProperty('--accent-primary', color);
          const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
          const hover = rgb.map((v) => Math.max(0, Math.round(v * 0.85)));
          document.documentElement.style.setProperty(
            '--accent-primary-hover',
            `#${hover.map((v) => v.toString(16).padStart(2, '0')).join('')}`,
          );
        }
        if (info.companyName) {
          document.title = `${info.companyName} — Gestion des Congés`;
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
