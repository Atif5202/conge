export type RoleCode = 'agent' | 'manager' | 'hr' | 'admin' | 'superadmin';

export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type HalfDayOption = 'none' | 'morning' | 'afternoon';

export type BalanceTransactionType =
  | 'monthly_credit'
  | 'request_consumption'
  | 'request_cancellation'
  | 'manual_adjustment'
  | 'initial_seed';

export interface UserProfile {
  id: number;
  matricule: string;
  firstName: string;
  lastName: string;
  email: string;
  role: RoleCode;
  teamId: number | null;
  teamName: string | null;
  organizationId: number | null;
  organizationName: string | null;
  timeZone: string;
  isActive: boolean;
  createdAtUtc: string;
}

export interface TeamItem {
  id: number;
  name: string;
  managerUserId: number | null;
  managerMatricule: string | null;
  managerName: string | null;
  managerRole: RoleCode | null;
  managerIsActive: boolean;
  memberCount: number;
  organizationId: number | null;
  organizationName: string | null;
}

export interface ManagerDashboardSummary {
  teams: TeamItem[];
  totalAgents: number;
  totalAvailableDays: number;
  requestsByStatus: Record<LeaveStatus, number>;
}

export interface LeaveTypeItem {
  id: number;
  code: string;
  label: string;
  isActive: boolean;
  isSystem: boolean;
  organizationId: number | null;
  organizationName: string | null;
}

export interface HolidayItem {
  id: number;
  holidayDate: string;
  label: string;
  organizationId: number | null;
  organizationName: string | null;
}

export interface LeaveRequestAttachment {
  id: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface LeaveRequestItem {
  id: number;
  userId: number;
  matricule: string;
  agentName: string;
  teamId: number | null;
  teamName: string | null;
  organizationId: number | null;
  organizationName: string | null;
  leaveTypeId: number;
  leaveTypeCode: string;
  leaveTypeLabel: string;
  startDate: string;
  endDate: string;
  halfDay: HalfDayOption;
  workingDays: number;
  reason: string;
  status: LeaveStatus;
  decisionComment: string | null;
  decidedByMatricule: string | null;
  decidedByName: string | null;
  decidedAtUtc: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
  attachments?: LeaveRequestAttachment[];
}

export interface BalanceSummary {
  userId: number;
  matricule: string;
  agentName: string;
  teamId: number | null;
  teamName: string | null;
  organizationId: number | null;
  organizationName: string | null;
  role: RoleCode;
  availableDays: number;
  updatedAtUtc: string;
}

export interface BalanceTransactionItem {
  id: number;
  userId: number;
  matricule: string;
  agentName: string;
  teamId: number | null;
  teamName: string | null;
  organizationId: number | null;
  organizationName: string | null;
  leaveRequestId: number | null;
  transactionType: BalanceTransactionType;
  daysDelta: number;
  balanceAfter: number;
  periodKey: string | null;
  description: string;
  createdByMatricule: string | null;
  createdAtUtc: string;
}

export interface NotificationLogItem {
  id: number;
  recipientEmail: string;
  recipientMatricule: string;
  leaveRequestId: number;
  eventType: 'request_approved' | 'request_rejected';
  subject: string;
  bodyText: string;
  status: 'queued' | 'sent' | 'failed';
  attempts: number;
  errorMessage: string | null;
  createdAtUtc: string;
  processedAtUtc: string | null;
}

export interface AuditLogItem {
  id: number;
  actorMatricule: string | null;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAtUtc: string;
}

export interface AppConfigItem {
  monthlyAccrualDays: number;
  lastAccrualPeriod: string | null;
  lockoutMaxAttempts: number;
  lockoutMinutes: number;
}

export interface CalendarAbsenceItem {
  requestId: number;
  userId: number;
  matricule: string;
  agentName: string;
  teamId: number | null;
  teamName: string | null;
  organizationId: number | null;
  organizationName: string | null;
  leaveTypeLabel: string;
  startDate: string;
  endDate: string;
  halfDay: HalfDayOption;
  workingDays: number;
  status: LeaveStatus;
}

export interface CalendarMonthData {
  month: string;
  holidays: HolidayItem[];
  absences: CalendarAbsenceItem[];
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface AuthSessionResponse {
  token: string;
  user: UserProfile;
  balanceDays: number;
}

export interface BootstrapStatusResponse {
  needsBootstrap: boolean;
  setupAvailable: boolean;
  setupTokenRequired: boolean;
}

export interface BootstrapAdminInput {
  matricule: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  setupToken?: string;
}

export interface ManualBalanceAdjustmentItem {
  id: number;
  userId: number;
  matricule: string;
  agentName: string;
  adjustedByUserId: number;
  adjustedByMatricule: string | null;
  organizationId: number | null;
  organizationName: string | null;
  daysDelta: number;
  balanceAfter: number;
  reason: string;
  createdAtUtc: string;
}

export interface ApprovalWorkflowConfigItem {
  configKey: string;
  configValue: string;
  updatedAtUtc: string;
  updatedByUserId: number | null;
}
