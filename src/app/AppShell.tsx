import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { getVisibleNavItems, type NavTab } from './navigation';
import { SidebarRail } from './SidebarRail';
import { TopHeader } from './TopHeader';

/**
 * Layout principal de l'application (sidebar + header + zone de contenu).
 * Reçoit les routes internes en tant que children.
 * Ne gère pas l'authentification : c'est le rôle de AppRoutes.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, balanceDays, logout } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<NavTab>(
    user?.role === 'manager' ? 'manager-dashboard' : 'my-space',
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setActiveTab(user?.role === 'manager' ? 'manager-dashboard' : 'my-space');
    setMobileMenuOpen(false);
  }, [user?.id]);

  // AppRoutes garantit que user est non-null avant de rendre AppShell.
  if (!user) {
    return null;
  }

  const visibleNavItems = getVisibleNavItems(user.role);

  const selectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const jumpToNewRequest = () => {
    navigate('/espace-personnel');
    setActiveTab('my-space');
    setMobileMenuOpen(false);
    window.setTimeout(() => {
      const formEl = document.getElementById('nouvelle-demande');
      if (formEl) {
        formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      const startInput = document.getElementById('leave-start-date');
      if (startInput instanceof HTMLInputElement) {
        startInput.focus();
      }
    }, 60);
  };

  return (
    <div className="min-h-screen lg:fixed lg:inset-0 lg:h-screen bg-[var(--bg-canvas)] flex flex-col lg:overflow-hidden">
      <div className="w-full max-w-none flex flex-col lg:flex-row lg:h-full lg:min-h-0">
        <SidebarRail
          user={user}
          navItems={visibleNavItems}
          activeTab={activeTab}
          onSelectTab={selectTab}
          onLogout={() => void logout()}
        />

        <div className="flex-1 flex flex-col min-w-0 lg:h-full lg:min-h-0 lg:overflow-hidden bg-[var(--bg-canvas)]">
          <TopHeader
            user={user}
            balanceDays={balanceDays}
            navItems={visibleNavItems}
            activeTab={activeTab}
            mobileMenuOpen={mobileMenuOpen}
            onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
            onSelectTab={selectTab}
            onJumpToNewRequest={jumpToNewRequest}
            onLogout={() => void logout()}
          />

          <main className="flex-1 lg:min-h-0 lg:overflow-y-auto px-4 sm:px-8 pb-8 pt-2 w-full bg-[var(--bg-canvas)]">
            {children}
            <footer className="mt-10 pt-4 border-t border-[var(--border-hairline)] flex flex-wrap gap-4 text-xs text-[var(--text-secondary)]">
              <a href="/confidentialite" className="hover:underline">Confidentialité</a>
              <a href="/mentions-legales" className="hover:underline">Mentions légales</a>
              <a href="/essai" className="hover:underline">Essai limité</a>
            </footer>
          </main>
        </div>
      </div>
    </div>
  );
}
