import { Bell, Calendar, CheckSquare, FileText, History, Shield, Settings, User, Users, type LucideIcon } from 'lucide-react';
import { getMessages } from '../shared/i18n';
import type { RoleCode } from '../shared/types';

export type NavTab =
  | 'my-space'
  | 'calendar'
  | 'approvals'
  | 'hr'
  | 'admin'
  | 'my-requests'
  | 'super-admin'
  | 'profile'
  | 'notifications';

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
      visible: role === 'admin',
    },
    {
      id: 'super-admin',
      label: messages.nav.superAdmin,
      icon: Shield,
      visible: role === 'superadmin',
    },
    {
      id: 'profile',
      label: messages.nav.profile,
      icon: User,
      visible: true,
    },
    {
      id: 'notifications',
      label: messages.nav.notifications,
      icon: Bell,
      visible: true,
    },
  ];
  return items.filter((item) => item.visible);
}
