import { Building2, Calendar, CheckSquare, FileText, History, LayoutDashboard, ScrollText, Shield, Users, type LucideIcon } from 'lucide-react';
import { getMessages } from '../shared/i18n';
import type { RoleCode } from '../shared/types';

export type NavTab = 'my-space' | 'my-requests' | 'calendar' | 'manager-dashboard' | 'approvals' | 'hr' | 'admin' | 'super-admin' | 'admin-users' | 'admin-leave-types' | 'admin-teams' | 'admin-calendar' | 'admin-company' | 'admin-audit' | 'admin-dashboard';

const TAB_TO_PATH: Record<NavTab, string> = {
  'my-space': '/espace-personnel',
  'my-requests': '/mes-demandes',
  calendar: '/calendrier',
  'manager-dashboard': '/manager',
  approvals: '/approbations',
  hr: '/rh',
  admin: '/admin',
  'admin-users': '/admin/users',
  'admin-leave-types': '/admin/leave-types',
  'admin-teams': '/admin/teams',
  'admin-calendar': '/admin/calendrier',
  'admin-company': '/admin/entreprise',
  'admin-audit': '/admin/audit',
  'admin-dashboard': '/admin',
  'super-admin': '/super-admin',
};

export function getPathForNavTab(tab: NavTab): string {
  return TAB_TO_PATH[tab];
}

export function getDefaultPathForRole(role: RoleCode): string {
  if (role === 'admin') return '/admin';
  if (role === 'superadmin') return '/super-admin';
  if (role === 'hr') return '/rh';
  if (role === 'manager') return '/manager';
  return '/espace-personnel';
}

export interface NavItemConfig {
  id: NavTab;
  label: string;
  icon: LucideIcon;
  visible: boolean;
}

export function getVisibleNavItems(role: RoleCode): NavItemConfig[] {
  const messages = getMessages('fr');
  const isEmployee = role === 'agent' || role === 'manager' || role === 'hr';
  const isManager = role === 'manager';
  const isHr = role === 'hr';
  const isAdmin = role === 'admin';
  const isSuperAdmin = role === 'superadmin';

  const items: NavItemConfig[] = [
    { id: 'manager-dashboard', label: messages.nav.managerDashboard, icon: LayoutDashboard, visible: isManager },
    { id: 'my-space', label: messages.nav.mySpace, icon: FileText, visible: isEmployee },
    { id: 'my-requests', label: messages.nav.myRequests, icon: History, visible: isEmployee },
    { id: 'calendar', label: messages.nav.calendar, icon: Calendar, visible: isEmployee },

    { id: 'approvals', label: messages.nav.teamApprovals, icon: CheckSquare, visible: isManager },
    { id: 'hr', label: messages.nav.hrOverview, icon: Users, visible: isHr },

    { id: 'admin', label: messages.nav.adminDashboard, icon: Shield, visible: isAdmin },
    { id: 'admin-users', label: messages.nav.adminUsers, icon: Users, visible: isAdmin },
    { id: 'admin-leave-types', label: messages.nav.adminLeaveTypes, icon: FileText, visible: isAdmin },
    { id: 'admin-teams', label: messages.nav.adminTeams, icon: Users, visible: isAdmin },
    { id: 'admin-calendar', label: messages.nav.adminCalendar, icon: Calendar, visible: isAdmin },
    { id: 'admin-company', label: 'Société & horaires', icon: Building2, visible: isAdmin },
    { id: 'admin-audit', label: 'Journal d’audit', icon: ScrollText, visible: isAdmin },

    { id: 'super-admin', label: messages.nav.superAdmin, icon: Shield, visible: isSuperAdmin },
  ];

  return items.filter((item) => item.visible);
}
