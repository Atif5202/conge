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
    <aside className="hidden lg:flex lg:w-[220px] lg:flex-col lg:items-start lg:justify-between lg:bg-[#0f1115] text-white shrink-0 lg:h-screen lg:sticky lg:top-0 lg:overflow-y-auto border-r border-white/10">
      <div className="flex flex-col items-start gap-8 w-full px-4 pt-6 pb-12">
        <div className="flex items-center justify-center w-full">
          <button
            type="button"
            onClick={() => {
              navigate('/espace-personnel');
              onSelectTab('my-space');
            }}
            aria-label={messages.app.name}
            title={messages.app.name}
            className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/5 transition-colors cursor-pointer"
          >
            <BrandMark />
          </button>
        </div>

        <nav aria-label="Navigation latérale" className="flex flex-col items-start gap-1 w-full px-1">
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
                className={`flex items-center gap-3 rounded-lg px-3 py-2 transition-all duration-150 cursor-pointer w-full ${active ? 'bg-white/5 text-white border border-white/10' : 'text-[#94a3b8] hover:bg-white/5 hover:text-white'}`}
              >
                <div className={`flex h-8 w-8 items-center justify-center shrink-0 rounded-md ${active ? 'bg-white/10' : 'bg-transparent'}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <span className="text-xs font-medium whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-col items-start gap-4 px-4 pb-6">
        <div className="w-full h-[1px] bg-white/10 my-2" />
        <button
          type="button"
          onClick={() => {
            if (!window.confirm('Êtes-vous sûr de vouloir vous déconnecter ?')) {
              return;
            }
            onLogout();
          }}
          aria-label={messages.app.logout}
          title={messages.app.logout}
          className="flex items-center gap-3 rounded-lg px-3 py-2 transition-all duration-150 cursor-pointer w-full text-[#94a3b8] hover:bg-white/5 hover:text-white"
        >
          <LogOut className="h-5 w-5 shrink-0" />
          <span className="text-xs font-medium whitespace-nowrap">{messages.app.logout}</span>
        </button>

        <div
          title={`${user.firstName} ${user.lastName} · ${user.matricule}`}
          className="flex items-center gap-3 rounded-lg px-3 py-2 cursor-default group w-full"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1c1f26] border border-white/15 text-[10px] font-semibold tracking-tight text-white select-none">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-xs font-semibold text-white truncate">
              {user.firstName} {user.lastName}
            </span>
            <span className="text-[10px] text-[#64748b] truncate">
              {user.matricule}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
