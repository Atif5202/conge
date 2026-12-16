import { Calendar, CheckSquare, Clock3, FileText, History, Shield, Settings, Users, type LucideIcon } from 'lucide-react';
import { getMessages } from '../shared/i18n';
import type { RoleCode } from '../shared/types';

export type NavTab = 'my-space' | 'calendar' | 'approvals' | 'hr' | 'admin' | 'my-requests' | 'super-admin' | 'admin-users' | 'admin-leave-types' | 'admin-teams' | 'admin-balance-adjust' | 'admin-workflow' | 'admin-dashboard';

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
    { id: 'my-space', label: messages.nav.mySpace, icon: FileText, visible: isEmployee },
    { id: 'my-requests', label: messages.nav.myRequests, icon: History, visible: isEmployee },
    { id: 'calendar', label: messages.nav.calendar, icon: Calendar, visible: isEmployee },

    { id: 'approvals', label: messages.nav.teamApprovals, icon: CheckSquare, visible: isManager },
    { id: 'hr', label: messages.nav.hrOverview, icon: Users, visible: isHr },

    { id: 'admin', label: messages.nav.adminDashboard, icon: Shield, visible: isAdmin },
    { id: 'admin-users', label: messages.nav.adminUsers, icon: Users, visible: isAdmin },
    { id: 'admin-leave-types', label: messages.nav.adminLeaveTypes, icon: FileText, visible: isAdmin },
    { id: 'admin-teams', label: messages.nav.adminTeams, icon: Users, visible: isAdmin },
    { id: 'admin-balance-adjust', label: messages.nav.adminBalanceAdjust, icon: Clock3, visible: isAdmin },
    { id: 'admin-workflow', label: messages.nav.adminWorkflow, icon: CheckSquare, visible: isAdmin },

    { id: 'super-admin', label: messages.nav.superAdmin, icon: Shield, visible: isSuperAdmin },
  ];

  return items.filter((item) => item.visible);
}
