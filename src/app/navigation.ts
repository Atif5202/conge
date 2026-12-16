import { Calendar, CheckSquare, Clock3, FileText, History, Shield, Settings, Users, type LucideIcon } from 'lucide-react';
import { getMessages } from '../shared/i18n';
import type { RoleCode } from '../shared/types';

export type NavTab = 'my-space' | 'calendar' | 'approvals' | 'hr' | 'admin' | 'my-requests' | 'super-admin' | 'admin-users' | 'admin-leave-types' | 'admin-teams' | 'admin-holidays' | 'admin-balance-adjust' | 'admin-workflow' | 'admin-dashboard';

export interface NavItemConfig {
  id: NavTab;
  label: string;
  icon: LucideIcon;
  visible: boolean;
}

export function getVisibleNavItems(role: RoleCode): NavItemConfig[] {
  const messages = getMessages('fr');
  const items: NavItemConfig[] = [
    { id: 'my-space', label: messages.nav.mySpace, icon: FileText, visible: true },
    { id: 'my-requests', label: messages.nav.myRequests, icon: History, visible: true },
    { id: 'calendar', label: messages.nav.calendar, icon: Calendar, visible: true },
    {
      id: 'approvals',
      label: messages.nav.teamApprovals,
      icon: CheckSquare,
      visible: role === 'manager',
    },
    {
      id: 'hr',
      label: messages.nav.hrOverview,
      icon: Users,
      visible: role === 'hr' || role === 'admin',
    },
    {
      id: 'admin',
      label: messages.nav.admin,
      icon: Settings,
      visible: role === 'admin' || role === 'superadmin',
    },
    {
      id: 'admin-users',
      label: messages.nav.adminUsers,
      icon: Users,
      visible: role === 'admin' || role === 'superadmin',
    },
    {
      id: 'admin-leave-types',
      label: messages.nav.adminLeaveTypes,
      icon: FileText,
      visible: role === 'admin' || role === 'superadmin',
    },
    {
      id: 'admin-teams',
      label: messages.nav.adminTeams,
      icon: Users,
      visible: role === 'admin' || role === 'superadmin',
    },
    {
      id: 'admin-holidays',
      label: messages.nav.adminHolidays,
      icon: Calendar,
      visible: role === 'admin' || role === 'superadmin',
    },
    {
      id: 'admin-balance-adjust',
      label: messages.nav.adminBalanceAdjust,
      icon: Clock3,
      visible: role === 'admin' || role === 'superadmin',
    },
    {
      id: 'admin-workflow',
      label: messages.nav.adminWorkflow,
      icon: CheckSquare,
      visible: role === 'admin' || role === 'superadmin',
    },
    {
      id: 'super-admin',
      label: messages.nav.superAdmin,
      icon: Shield,
      visible: role === 'superadmin',
    },
  ];
  return items.filter((item) => item.visible);
}
