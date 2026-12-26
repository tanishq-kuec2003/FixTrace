import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { OrgRole, WorkOrderStatus } from '@prisma/client';
import {
  getAllowedNextStatuses,
  validateWorkOrderTransition,
} from '../lib/workOrderStateMachine';

describe('WorkOrder State Machine & RBAC', () => {
  it('blocks VIEWER and TENANT from all status transitions', () => {
    for (const role of [OrgRole.VIEWER, OrgRole.TENANT]) {
      const result = validateWorkOrderTransition({
        currentStatus: WorkOrderStatus.OPEN,
        targetStatus: WorkOrderStatus.UNDER_REVIEW,
        userRole: role,
        userId: 'user-1',
        assignedTechnicianId: null,
      });
      assert.equal(result.allowed, false);
      assert.equal(result.statusCode, 403);
    }
  });

  it('prevents technicians from verifying or closing their own repair', () => {
    const verifyAttempt = validateWorkOrderTransition({
      currentStatus: WorkOrderStatus.RESOLVED,
      targetStatus: WorkOrderStatus.VERIFIED,
      userRole: OrgRole.TECHNICIAN,
      userId: 'tech-1',
      assignedTechnicianId: 'tech-1',
    });
    assert.equal(verifyAttempt.allowed, false);
    assert.equal(verifyAttempt.statusCode, 403);

    const reopenAttempt = validateWorkOrderTransition({
      currentStatus: WorkOrderStatus.RESOLVED,
      targetStatus: WorkOrderStatus.IN_PROGRESS,
      userRole: OrgRole.TECHNICIAN,
      userId: 'tech-1',
      assignedTechnicianId: 'tech-1',
    });
    assert.equal(reopenAttempt.allowed, false);
    assert.equal(reopenAttempt.statusCode, 403);
  });

  it('allows only the assigned technician to move IN_PROGRESS to ON_HOLD or RESOLVED', () => {
    const ownTicket = validateWorkOrderTransition({
      currentStatus: WorkOrderStatus.IN_PROGRESS,
      targetStatus: WorkOrderStatus.RESOLVED,
      userRole: OrgRole.TECHNICIAN,
      userId: 'tech-1',
      assignedTechnicianId: 'tech-1',
    });
    assert.equal(ownTicket.allowed, true);

    const otherTechTicket = validateWorkOrderTransition({
      currentStatus: WorkOrderStatus.IN_PROGRESS,
      targetStatus: WorkOrderStatus.RESOLVED,
      userRole: OrgRole.TECHNICIAN,
      userId: 'tech-2',
      assignedTechnicianId: 'tech-1',
    });
    assert.equal(otherTechTicket.allowed, false);
    assert.equal(otherTechTicket.statusCode, 403);
  });

  it('allows managers to verify, reopen, and close resolved work orders', () => {
    const allowed = getAllowedNextStatuses(
      WorkOrderStatus.RESOLVED,
      OrgRole.FACILITY_MANAGER,
      'mgr-1',
      'tech-1'
    );
    assert.deepEqual(allowed, [WorkOrderStatus.VERIFIED, WorkOrderStatus.IN_PROGRESS]);

    const closeCheck = validateWorkOrderTransition({
      currentStatus: WorkOrderStatus.VERIFIED,
      targetStatus: WorkOrderStatus.CLOSED,
      userRole: OrgRole.ADMIN,
      userId: 'admin-1',
      assignedTechnicianId: 'tech-1',
    });
    assert.equal(closeCheck.allowed, true);
  });

  it('treats CLOSED and REJECTED as terminal states', () => {
    assert.deepEqual(
      getAllowedNextStatuses(WorkOrderStatus.CLOSED, OrgRole.ADMIN, 'admin-1', 'tech-1'),
      []
    );
    assert.deepEqual(
      getAllowedNextStatuses(WorkOrderStatus.REJECTED, OrgRole.ADMIN, 'admin-1', null),
      []
    );
  });
});