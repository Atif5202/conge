import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Check,
  CheckCheck,
  CheckCircle,
  Code2,
  CircleX,
  Download,
  Eye,
  KeyRound,
  LogIn,
  LogOut,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Trash2,
  UserPlus,
  UserRoundX,
  Users,
  X,
} from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';

export type ActionIconName =
  | 'add'
  | 'activate'
  | 'add-calendar'
  | 'add-user'
  | 'api-docs'
  | 'approve'
  | 'back'
  | 'cancel'
  | 'deactivate'
  | 'delete'
  | 'edit'
  | 'execute'
  | 'export'
  | 'login'
  | 'logout'
  | 'mark-read'
  | 'next'
  | 'previous'
  | 'reject'
  | 'reset-password'
  | 'retry'
  | 'save'
  | 'send'
  | 'users'
  | 'view';

const icons: Record<ActionIconName, ComponentType<SVGProps<SVGSVGElement>>> = {
  add: Plus,
  activate: Check,
  'add-calendar': CalendarPlus,
  'add-user': UserPlus,
  'api-docs': Code2,
  approve: CheckCircle,
  back: ArrowLeft,
  cancel: X,
  deactivate: UserRoundX,
  delete: Trash2,
  edit: Pencil,
  execute: Play,
  export: Download,
  login: LogIn,
  logout: LogOut,
  'mark-read': CheckCheck,
  next: ArrowRight,
  previous: ArrowLeft,
  reject: CircleX,
  'reset-password': KeyRound,
  retry: RefreshCw,
  save: Save,
  send: Send,
  users: Users,
  view: Eye,
};

export function ActionIcon({ name, className = 'h-4 w-4' }: {
  name: ActionIconName;
  className?: string;
}) {
  const Icon = icons[name];
  return <Icon aria-hidden="true" className={`shrink-0 ${className}`} />;
}
