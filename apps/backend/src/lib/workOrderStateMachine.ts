import { OrgRole, WorkOrderStatus } from '@prisma/client';

export const ACTIVE_WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  WorkOrderStatus.OPEN,
  WorkOrderStatus.UNDER_REVIEW,
  WorkOrderStatus.ASSIGNED,
  WorkOrderStatus.IN_PROGRESS,
  WorkOrderStatus.ON_HOLD,
];

const ALLOWED_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  [WorkOrderStatus.OPEN]: [
    WorkOrderStatus.UNDER_REVIEW,
    WorkOrderStatus.ASSIGNED,
    WorkOrderStatus.REJECTED,
  ],
  [WorkOrderStatus.UNDER_REVIEW]: [
    WorkOrderStatus.ASSIGNED,
    WorkOrderStatus.REJECTED,
  ],
  [WorkOrderStatus.ASSIGNED]: [
    WorkOrderStatus.IN_PROGRESS,
    WorkOrderStatus.ON_HOLD,
    WorkOrderStatus.REJECTED,
  ],
  [WorkOrderStatus.IN_PROGRESS]: [
    WorkOrderStatus.ON_HOLD,
    WorkOrderStatus.RESOLVED,
  ],
  [WorkOrderStatus.ON_HOLD]: [
    WorkOrderStatus.IN_PROGRESS,
    WorkOrderStatus.ASSIGNED,
    WorkOrderStatus.REJECTED,
  ],
  [WorkOrderStatus.RESOLVED]: [
    WorkOrderStatus.VERIFIED,
    WorkOrderStatus.IN_PROGRESS, // Reopened after failed verification
  ],
  [WorkOrderStatus.VERIFIED]: [
    WorkOrderStatus.CLOSED,
  ],
  [WorkOrderStatus.CLOSED]: [],
  [WorkOrderStatus.REJECTED]: [],
};

const MANAGER_ROLES = new Set<OrgRole>([OrgRole.ADMIN, OrgRole.FACILITY_MANAGER]);

export interface TransitionCheckParams {
  currentStatus: WorkOrderStatus;
  targetStatus: WorkOrderStatus;
  userRole: OrgRole;
  userId: string;
  assignedTechnicianId: string | null;
}

export interface TransitionCheckResult {
  allowed: boolean;
  statusCode?: 400 | 403;
  reason?: string;
}

export function validateWorkOrderTransition({
  currentStatus,
  targetStatus,
  userRole,
  userId,
  assignedTechnicianId,
}: TransitionCheckParams): TransitionCheckResult {
  if (currentStatus === targetStatus) {
    return {
      allowed: false,
      statusCode: 400,
      reason: `Work order is already in ${currentStatus} status`,
    };
  }

  const validNextStates = ALLOWED_TRANSITIONS[currentStatus] || [];
  if (!validNextStates.includes(targetStatus)) {
    return {
      allowed: false,
      statusCode: 400,
      reason: `Invalid transition from ${currentStatus} to ${targetStatus}`,
    };
  }

  if (userRole === OrgRole.VIEWER || userRole === OrgRole.TENANT) {
    return {
      allowed: false,
      statusCode: 403,
      reason: 'Your role cannot change work order status directly',
    };
  }

  const isManager = MANAGER_ROLES.has(userRole);
  const isAssignedTechnician =
    userRole === OrgRole.TECHNICIAN && assignedTechnicianId === userId;

  // Reopening a resolved ticket (failed verification) is manager-only
  if (
    currentStatus === WorkOrderStatus.RESOLVED &&
    targetStatus === WorkOrderStatus.IN_PROGRESS
  ) {
    if (!isManager) {
      return {
        allowed: false,
        statusCode: 403,
        reason: 'Only Admins or Facility Managers can reopen a resolved work order',
      };
    }
    return { allowed: true };
  }

  // Triage, assignment, verification, closure, and rejection are manager-only
  const managerOnlyTargets = new Set<WorkOrderStatus>([
    WorkOrderStatus.UNDER_REVIEW,
    WorkOrderStatus.ASSIGNED,
    WorkOrderStatus.VERIFIED,
    WorkOrderStatus.CLOSED,
    WorkOrderStatus.REJECTED,
  ]);

  if (managerOnlyTargets.has(targetStatus)) {
    if (!isManager) {
      return {
        allowed: false,
        statusCode: 403,
        reason: `Only Admins or Facility Managers can move a work order to ${targetStatus}`,
      };
    }

    if (targetStatus === WorkOrderStatus.ASSIGNED && !assignedTechnicianId) {
      return {
        allowed: false,
        statusCode: 400,
        reason: 'Use the assignment endpoint to assign a technician before moving to ASSIGNED',
      };
    }

    return { allowed: true };
  }

  // Operational execution states: IN_PROGRESS, ON_HOLD, RESOLVED
  if (isManager || isAssignedTechnician) {
    return { allowed: true };
  }

  return {
    allowed: false,
    statusCode: 403,
    reason: 'Only the assigned technician, a Facility Manager, or an Admin can perform this update',
  };
}

export function getAllowedNextStatuses(
  currentStatus: WorkOrderStatus,
  userRole: OrgRole,
  userId: string,
  assignedTechnicianId: string | null
): WorkOrderStatus[] {
  const candidates = ALLOWED_TRANSITIONS[currentStatus] || [];
  return candidates.filter((targetStatus) => {
    const check = validateWorkOrderTransition({
      currentStatus,
      targetStatus,
      userRole,
      userId,
      assignedTechnicianId,
    });
    return check.allowed;
  });
}