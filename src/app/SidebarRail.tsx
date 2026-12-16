import { LogOut } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { getMessages } from '../shared/i18n';
import type { UserProfile } from '../shared/types';
import { BrandMark } from '../shared/ui/BrandMark';
import type { NavItemConfig, NavTab } from './navigation';

interface SidebarRailProps {
  user: UserProfile;
  navItems: NavItemConfig[];
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onLogout: () => void;
}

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

const PATH_TO_TAB: Record<string, NavTab> = {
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

export function SidebarRail({
  user,
  navItems,
  activeTab,
  onSelectTab,
  onLogout,
}: SidebarRailProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const messages = getMessages('fr');
  const initials = `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();

  // Synchronise activeTab avec l'URL actuelle
  const pathTab = PATH_TO_TAB[location.pathname];
  if (pathTab && pathTab !== activeTab) {
    onSelectTab(pathTab);
  }

  const handleTabClick = (tab: NavTab) => {
    navigate(TAB_TO_PATH[tab]);
    onSelectTab(tab);
  };

  return (
    <aside className="hidden lg:flex lg:w-[200px] lg:flex-col lg:items-start lg:justify-between lg:py-6 lg:bg-[var(--bg-rail)] text-white shrink-0">
      <div className="flex flex-col items-start gap-7 w-full px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            navigate('/espace-personnel');
            onSelectTab('my-space');
          }}
          aria-label={messages.app.name}
          title={messages.app.name}
          className="flex h-11 w-11 items-center justify-center rounded-2xl hover:bg-[var(--bg-rail-hover)] transition-colors cursor-pointer"
        >
          <BrandMark />
        </button>

        <nav aria-label="Navigation latérale" className="flex flex-col items-start gap-2 w-full px-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabClick(item.id)}
                aria-label={item.label}
                title={item.label}
                className={`flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors cursor-pointer w-full ${active ? 'bg-[var(--bg-rail-active)] text-white ring-1 ring-white/15' : 'text-[#9ca3af] hover:bg-[var(--bg-rail-hover)] hover:text-white'}`}
              >
                <div className="flex h-9 w-9 items-center justify-center shrink-0">
                  <Icon className="h-[18px] w-[18px]" />
                </div>
                <span className="text-xs font-medium whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-col items-start gap-3 px-3 pb-3">
        <button
          type="button"
          onClick={onLogout}
          aria-label={messages.app.logout}
          title={messages.app.logout}
          className="flex h-10 w-10 items-center justify-center rounded-full text-[#9ca3af] hover:bg-[var(--bg-rail-hover)] hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="h-[18px] w-[18px]" />
        </button>

        <div
          title={`${user.firstName} ${user.lastName} · ${user.matricule}`}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[#2b2e34] border border-white/15 text-xs font-semibold tracking-tight text-white select-none"
        >
          {initials}
        </div>
      </div>
    </aside>
  );
}
