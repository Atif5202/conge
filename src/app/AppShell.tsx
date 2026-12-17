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
  const [activeTab, setActiveTab] = useState<NavTab>('my-space');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // AppRoutes garantit que user est non-null avant de rendre AppShell.
  if (!user) {
    return null;
  }

  useEffect(() => {
    setActiveTab('my-space');
    setMobileMenuOpen(false);
  }, [user?.id]);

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
    <div className="min-h-screen lg:h-screen bg-white flex flex-col lg:overflow-hidden">
      <div className="w-full max-w-none flex flex-col lg:flex-row lg:h-full">
        <SidebarRail
          user={user}
          navItems={visibleNavItems}
          activeTab={activeTab}
          onSelectTab={selectTab}
          onLogout={() => void logout()}
        />

        <div className="flex-1 flex flex-col min-w-0 lg:h-screen lg:overflow-y-auto">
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

          <main className="flex-1 px-4 sm:px-8 pb-8 pt-2 w-full bg-white">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
