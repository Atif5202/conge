import { LogOut, Menu, Plus, X } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { getMessages } from '../shared/i18n';
import type { UserProfile } from '../shared/types';
import { Button } from '../shared/ui/Button';
import type { NavItemConfig, NavTab } from './navigation';

const TAB_TO_PATH: Record<NavTab, string> = {
  'my-space': '/espace-personnel',
  'my-requests': '/mes-demandes',
  calendar: '/calendrier',
  approvals: '/approbations',
  hr: '/rh',
  admin: '/admin',
  'admin-users': '/admin/users',
  'admin-leave-types': '/admin/leave-types',
  'admin-teams': '/admin/teams',
  'admin-holidays': '/admin/holidays',
  'admin-balance-adjust': '/admin/balances/adjust',
  'admin-workflow': '/admin/workflow-config',
  'admin-dashboard': '/admin/dashboard',
  'super-admin': '/super-admin',
};

interface TopHeaderProps {
  user: UserProfile;
  balanceDays: number;
  navItems: NavItemConfig[];
  activeTab: NavTab;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  onSelectTab: (tab: NavTab) => void;
  onJumpToNewRequest: () => void;
  onLogout: () => void;
}

export function TopHeader({
  user,
  balanceDays,
  navItems,
  activeTab,
  mobileMenuOpen,
  onToggleMobileMenu,
  onSelectTab,
  onJumpToNewRequest,
  onLogout,
}: TopHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const messages = getMessages('fr');
  const activeItem = navItems.find((item) => item.id === activeTab);

  // Synchronise activeTab avec l'URL actuelle
  const pathToTab: Record<string, NavTab> = {
    '/espace-personnel': 'my-space',
    '/mes-demandes': 'my-requests',
    '/calendrier': 'calendar',
    '/approbations': 'approvals',
    '/rh': 'hr',
    '/admin': 'admin',
    '/admin/users': 'admin-users',
    '/admin/leave-types': 'admin-leave-types',
    '/admin/teams': 'admin-teams',
    '/admin/holidays': 'admin-holidays',
    '/admin/balances/adjust': 'admin-balance-adjust',
    '/admin/workflow-config': 'admin-workflow',
    '/admin/dashboard': 'admin-dashboard',
    '/super-admin': 'super-admin',
  };
  const pathTab = pathToTab[location.pathname];
  if (pathTab && pathTab !== activeTab) {
    onSelectTab(pathTab);
  }

  const handleTabClick = (tab: NavTab) => {
    navigate(TAB_TO_PATH[tab]);
    onSelectTab(tab);
  };

  return (
    <>
      <header className="px-4 sm:px-8 pt-5 pb-4 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onToggleMobileMenu}
              aria-label="Menu"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white text-[var(--text-primary)] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-[26px] leading-tight tracking-tight text-[var(--text-primary)] truncate">
                <span className="font-normal">Gestion </span>
                <span className="font-bold">
                  {activeItem && activeItem.id !== 'my-space'
                    ? `· ${activeItem.label}`
                    : 'des Congés'}
                </span>
              </h1>
              <p className="hidden sm:block text-xs text-[var(--text-secondary)] font-mono-tabular mt-0.5 truncate">
                {user.matricule} · {user.firstName} {user.lastName} · {messages.roles[user.role]}
                {user.teamName ? ` · ${user.teamName}` : ''} · Solde : {balanceDays} j
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Button variant="secondary" size="sm" onClick={onLogout}>
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{messages.app.logout}</span>
            </Button>
            <Button variant="danger" size="sm" onClick={onJumpToNewRequest}>
              <Plus className="h-3.5 w-3.5" />
              <span>Créer une demande</span>
            </Button>
          </div>
        </div>

        <nav
          aria-label="Navigation principale"
          className="hidden lg:flex items-center gap-2.5 overflow-x-auto pb-0.5"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabClick(item.id)}
                className={`px-5 py-2.5 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
                  active
                    ? 'bg-[#141517] text-white shadow-xs'
                    : 'bg-[#f5f6f8] text-[#374151] hover:bg-[#ebedf2]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {mobileMenuOpen ? (
        <nav
          aria-label="Navigation mobile"
          className="lg:hidden border-y border-[var(--border-hairline)] bg-white px-4 py-3 flex flex-wrap gap-2"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabClick(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium cursor-pointer ${
                  active
                    ? 'bg-[#141517] text-white'
                    : 'bg-[#f5f6f8] text-[var(--text-secondary)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      ) : null}
    </>
  );
}
