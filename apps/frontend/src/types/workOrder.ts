import type { AssetStatus, NamedEntity } from './asset';

export type WorkOrderStatus =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'RESOLVED'
  | 'VERIFIED'
  | 'CLOSED'
  | 'REJECTED';

export type WorkOrderPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface UserSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface WorkOrderAssetSummary {
  id: string;
  name: string;
  category: string;
  status: AssetStatus;
  serialNumber?: string | null;
  location?: NamedEntity | null;
  department?: NamedEntity | null;
}

export interface WorkOrderUpdateEntry {
  id: string;
  workOrderId: string;
  changedByUserId: string | null;
  oldStatus: WorkOrderStatus;
  newStatus: WorkOrderStatus;
  notes: string | null;
  createdAt: string;
  changedByUser: UserSummary | null;
}

export interface WorkOrder {
  id: string;
  organizationId: string;
  assetId: string;
  reporterId: string | null;
  assignedTechnicianId: string | null;
  status: WorkOrderStatus;
  priority: WorkOrderPriority;
  title: string;
  description: string;
  faultCategory: string | null;
  evidenceUrls: string[];
  resolutionNotes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  expectedCompletionAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  slaDueAt?: string | null;
  slaBreachedAt?: string | null;
  escalatedAt?: string | null;
  asset: WorkOrderAssetSummary;
  reporter: UserSummary | null;
  assignedTechnician: UserSummary | null;
  _count?: { updates: number };
  updates?: WorkOrderUpdateEntry[];
  allowedNextStatuses?: WorkOrderStatus[];
}

export const WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  'OPEN',
  'UNDER_REVIEW',
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_HOLD',
  'RESOLVED',
  'VERIFIED',
  'CLOSED',
  'REJECTED',
];

export const WORK_ORDER_PRIORITIES: WorkOrderPriority[] = [
  'CRITICAL',
  'HIGH',
  'MEDIUM',
  'LOW',
];

export const ASSIGNABLE_WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  'OPEN',
  'UNDER_REVIEW',
  'ASSIGNED',
  'ON_HOLD',
];

export function formatUserName(user: UserSummary | null): string {
  if (!user) return 'Unassigned';
  return `${user.firstName} ${user.lastName}`;
}

export function getWorkOrderStatusStyle(status: WorkOrderStatus) {
  switch (status) {
    case 'OPEN':
      return { backgroundColor: '#f8d7da', color: '#721c24' };
    case 'UNDER_REVIEW':
      return { backgroundColor: '#ffe5d0', color: '#8a3c00' };
    case 'ASSIGNED':
      return { backgroundColor: '#cce5ff', color: '#004085' };
    case 'IN_PROGRESS':
      return { backgroundColor: '#fff3cd', color: '#856404' };
    case 'ON_HOLD':
      return { backgroundColor: '#e2d9f3', color: '#4a2c82' };
    case 'RESOLVED':
      return { backgroundColor: '#d1ecf1', color: '#0c5460' };
    case 'VERIFIED':
    case 'CLOSED':
      return { backgroundColor: '#d4edda', color: '#155724' };
    case 'REJECTED':
    default:
      return { backgroundColor: '#e2e3e5', color: '#383d41' };
  }
}

export function getPriorityStyle(priority: WorkOrderPriority) {
  switch (priority) {
    case 'CRITICAL':
      return { backgroundColor: '#dc3545', color: '#ffffff' };
    case 'HIGH':
      return { backgroundColor: '#fd7e14', color: '#ffffff' };
    case 'MEDIUM':
      return { backgroundColor: '#ffc107', color: '#212529' };
    case 'LOW':
    default:
      return { backgroundColor: '#6c757d', color: '#ffffff' };
  }
}

const TERMINAL_OR_DONE_STATUSES = new Set<WorkOrderStatus>([
  'RESOLVED',
  'VERIFIED',
  'CLOSED',
  'REJECTED',
]);

export interface SlaBadgeInfo {
  label: string;
  backgroundColor: string;
  color: string;
  isBreached: boolean;
}

export function getSlaBadgeInfo(wo: {
  status: WorkOrderStatus;
  slaDueAt?: string | null;
  slaBreachedAt?: string | null;
}): SlaBadgeInfo | null {
  if (!wo.slaDueAt || wo.status === 'REJECTED') return null;

  const isDone = TERMINAL_OR_DONE_STATUSES.has(wo.status);
  const dueMs = new Date(wo.slaDueAt).getTime();
  const remainingMs = dueMs - Date.now();

  if (wo.slaBreachedAt || (!isDone && remainingMs < 0)) {
    return {
      label: isDone ? 'SLA Missed' : 'SLA BREACHED',
      backgroundColor: '#dc3545',
      color: '#ffffff',
      isBreached: true,
    };
  }

  if (isDone) {
    return {
      label: 'SLA Met',
      backgroundColor: '#d4edda',
      color: '#155724',
      isBreached: false,
    };
  }

  const remainingHours = Math.ceil(remainingMs / (1000 * 60 * 60));
  if (remainingHours <= 4) {
    return {
      label: `Due in ${Math.max(1, remainingHours)}h`,
      backgroundColor: '#fd7e14',
      color: '#ffffff',
      isBreached: false,
    };
  }

  return {
    label: `SLA: ${remainingHours}h left`,
    backgroundColor: '#e9ecef',
    color: '#495057',
    isBreached: false,
  };
}