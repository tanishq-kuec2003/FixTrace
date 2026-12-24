import { Router, Request, Response } from 'express';
import {
  AssetEventType,
  AssetStatus,
  AuditAction,
  NotificationType,
  OrgRole,
  Prisma,
  WorkOrderPriority,
  WorkOrderStatus,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/authMiddleware';
import {
  ACTIVE_WORK_ORDER_STATUSES,
  getAllowedNextStatuses,
  validateWorkOrderTransition,
} from '../lib/workOrderStateMachine';
import { computeSlaDueAt } from '../lib/sla';
import { recordAuditLog } from '../lib/audit';
import { enqueueNotifications } from '../queues/notification.queue';
import { cancelSlaCheck, scheduleSlaCheck } from '../queues/sla.queue';

const router = Router();

const MAX_OPEN_TENANT_TICKETS = 5;

const SLA_TERMINATING_STATUSES = new Set<WorkOrderStatus>([
  WorkOrderStatus.RESOLVED,
  WorkOrderStatus.VERIFIED,
  WorkOrderStatus.CLOSED,
  WorkOrderStatus.REJECTED,
]);

class VersionConflictError extends Error {
  constructor() {
    super('Work order was modified by another user. Please refresh and try again.');
    this.name = 'VersionConflictError';
  }
}

async function getActiveManagerIds(
  organizationId: string,
  excludeUserId?: string
): Promise<string[]> {
  const managers = await prisma.organizationMember.findMany({
    where: {
      organizationId,
      isSuspended: false,
      role: { in: [OrgRole.ADMIN, OrgRole.FACILITY_MANAGER] },
    },
    select: { userId: true },
  });

  return managers
    .map((m) => m.userId)
    .filter((id) => !excludeUserId || id !== excludeUserId);
}

const optionalNullableString = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  });

const optionalNullableDate = z
  .union([z.string(), z.null()])
  .optional()
  .refine(
    (val) => {
      if (val === undefined || val === null || val.trim() === '') return true;
      return !Number.isNaN(new Date(val).getTime());
    },
    { message: 'Invalid date format for expectedCompletionAt' }
  )
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val.trim() === '') return null;
    return new Date(val);
  });

const createWorkOrderSchema = z
  .object({
    assetId: z.string().trim().min(1).optional(),
    qrCodeId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
    description: z.string().trim().min(5, 'Description must be at least 5 characters'),
    priority: z.nativeEnum(WorkOrderPriority).optional().default(WorkOrderPriority.MEDIUM),
    faultCategory: optionalNullableString,
    evidenceUrls: z
      .array(z.string().trim().url('Each evidence URL must be a valid URL'))
      .max(10, 'Maximum 10 evidence URLs allowed')
      .optional()
      .default([]),
    expectedCompletionAt: optionalNullableDate,
  })
  .refine((data) => Boolean(data.assetId || data.qrCodeId), {
    message: 'Asset selection is required',
  });

const assignWorkOrderSchema = z.object({
  assignedTechnicianId: z.string().trim().min(1, 'Technician is required'),
  version: z.number().int().positive('Valid work order version is required'),
  expectedCompletionAt: optionalNullableDate,
  notes: optionalNullableString,
});

const respondWorkOrderSchema = z.object({
  action: z.enum(['ACCEPT', 'REJECT']),
  version: z.number().int().positive('Valid work order version is required'),
  notes: optionalNullableString,
});

const transitionStatusSchema = z.object({
  status: z.nativeEnum(WorkOrderStatus),
  version: z.number().int().positive('Valid work order version is required'),
  notes: optionalNullableString,
  resolutionNotes: optionalNullableString,
});

const addUpdateNoteSchema = z.object({
  notes: z.string().trim().min(1, 'Update note is required'),
});

const userSummarySelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
};

const workOrderListInclude = {
  asset: {
    select: {
      id: true,
      name: true,
      category: true,
      status: true,
      serialNumber: true,
      location: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
    },
  },
  reporter: { select: userSummarySelect },
  assignedTechnician: { select: userSummarySelect },
  _count: { select: { updates: true } },
};

const workOrderDetailInclude = {
  ...workOrderListInclude,
  updates: {
    orderBy: { createdAt: 'desc' as const },
    include: {
      changedByUser: { select: userSummarySelect },
    },
  },
};

const VALID_WO_STATUSES = new Set<string>(Object.values(WorkOrderStatus));
const VALID_WO_PRIORITIES = new Set<string>(Object.values(WorkOrderPriority));
const ASSIGNABLE_ROLES: OrgRole[] = [
  OrgRole.TECHNICIAN,
  OrgRole.FACILITY_MANAGER,
  OrgRole.ADMIN,
];

router.use(requireAuth);

// POST /api/work-orders - Report a fault + schedule SLA + notify managers
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = createWorkOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid work order data',
        errors: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const organizationId = req.user!.organizationId;
    const reporterId = req.user!.userId;
    const data = parsed.data;

    const asset = await prisma.asset.findFirst({
      where: data.assetId
        ? { id: data.assetId, organizationId }
        : { qrCodeId: data.qrCodeId!, organizationId },
    });

    if (!asset) {
      res.status(404).json({ message: 'Asset not found in your organization' });
      return;
    }

    if (asset.status === AssetStatus.RETIRED) {
      res.status(400).json({ message: 'Cannot report a fault on a RETIRED asset' });
      return;
    }

    if (req.user!.orgRole === OrgRole.TENANT) {
      const openTenantCount = await prisma.workOrder.count({
        where: {
          organizationId,
          reporterId,
          status: { in: ACTIVE_WORK_ORDER_STATUSES },
        },
      });
      if (openTenantCount >= MAX_OPEN_TENANT_TICKETS) {
        res.status(429).json({
          message: `You already have ${openTenantCount} active reports. Wait for a technician to resolve one before submitting another.`,
        });
        return;
      }
    }

    const now = new Date();
    const slaDueAt = computeSlaDueAt(data.priority, now, data.expectedCompletionAt);

    const workOrder = await prisma.$transaction(async (tx) => {
      const created = await tx.workOrder.create({
        data: {
          organizationId,
          assetId: asset.id,
          reporterId,
          status: WorkOrderStatus.OPEN,
          priority: data.priority,
          title: data.title,
          description: data.description,
          faultCategory: data.faultCategory ?? null,
          evidenceUrls: data.evidenceUrls,
          expectedCompletionAt: data.expectedCompletionAt ?? null,
          slaDueAt,
          version: 1,
        },
      });

      await tx.workOrderUpdate.create({
        data: {
          workOrderId: created.id,
          changedByUserId: reporterId,
          oldStatus: WorkOrderStatus.OPEN,
          newStatus: WorkOrderStatus.OPEN,
          notes: `Fault reported with ${data.priority} priority`,
        },
      });

      return tx.workOrder.findUniqueOrThrow({
        where: { id: created.id },
        include: workOrderDetailInclude,
      });
    });

    // Post-commit operational intelligence side-effects
    const managerIds = await getActiveManagerIds(organizationId, reporterId);
    await Promise.all([
      scheduleSlaCheck(workOrder.id, organizationId, slaDueAt),
      recordAuditLog({
        organizationId,
        actorUserId: reporterId,
        action: AuditAction.WORK_ORDER_CREATED,
        entityType: 'WORK_ORDER',
        entityId: workOrder.id,
        summary: `Reported "${workOrder.title}" (${workOrder.priority}) on ${asset.name}`,
        metadata: { assetId: asset.id, priority: workOrder.priority, slaDueAt: slaDueAt.toISOString() },
      }),
      enqueueNotifications(
        managerIds.map((userId) => ({
          organizationId,
          userId,
          workOrderId: workOrder.id,
          type: NotificationType.WORK_ORDER_CREATED,
          title: `New ${workOrder.priority} Fault Report`,
          message: `"${workOrder.title}" reported on ${asset.name}.`,
        }))
      ),
    ]);

    res.status(201).json({
      ...workOrder,
      allowedNextStatuses: getAllowedNextStatuses(
        workOrder.status,
        req.user!.orgRole,
        req.user!.userId,
        workOrder.assignedTechnicianId
      ),
    });
  } catch (error) {
    console.error('Error creating work order:', error);
    res.status(500).json({ message: 'Failed to create work order' });
  }
});

// GET /api/work-orders - List & filter organization work orders
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const organizationId = req.user!.organizationId;
    const where: Prisma.WorkOrderWhereInput = { organizationId };

    if (req.user!.orgRole === OrgRole.TENANT) {
      where.reporterId = req.user!.userId;
    } else if (typeof req.query.reporterId === 'string' && req.query.reporterId.trim()) {
      where.reporterId =
        req.query.reporterId.trim() === 'ME'
          ? req.user!.userId
          : req.query.reporterId.trim();
    }

    if (typeof req.query.status === 'string' && req.query.status !== 'ALL') {
      if (!VALID_WO_STATUSES.has(req.query.status)) {
        res.status(400).json({
          message: `Invalid status filter. Allowed values: ${Array.from(VALID_WO_STATUSES).join(', ')}`,
        });
        return;
      }
      where.status = req.query.status as WorkOrderStatus;
    }

    if (typeof req.query.priority === 'string' && req.query.priority !== 'ALL') {
      if (!VALID_WO_PRIORITIES.has(req.query.priority)) {
        res.status(400).json({
          message: `Invalid priority filter. Allowed values: ${Array.from(VALID_WO_PRIORITIES).join(', ')}`,
        });
        return;
      }
      where.priority = req.query.priority as WorkOrderPriority;
    }

    if (typeof req.query.assetId === 'string' && req.query.assetId.trim()) {
      where.assetId = req.query.assetId.trim();
    }

    if (typeof req.query.assignedTechnicianId === 'string' && req.query.assignedTechnicianId.trim()) {
      const assignee = req.query.assignedTechnicianId.trim();
      if (assignee === 'ME') {
        where.assignedTechnicianId = req.user!.userId;
      } else if (assignee === 'UNASSIGNED') {
        where.assignedTechnicianId = null;
      } else {
        where.assignedTechnicianId = assignee;
      }
    }

    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const term = req.query.search.trim();
      where.OR = [
        { title: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { faultCategory: { contains: term, mode: 'insensitive' } },
        { asset: { name: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const workOrders = await prisma.workOrder.findMany({
      where,
      include: workOrderListInclude,
      orderBy: { createdAt: 'desc' },
    });

    res.json(workOrders);
  } catch (error) {
    console.error('Error fetching work orders:', error);
    res.status(500).json({ message: 'Failed to fetch work orders' });
  }
});

// GET /api/work-orders/:id - Single work order with audit trail + allowed next transitions
router.get('/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const organizationId = req.user!.organizationId;

    const workOrder = await prisma.workOrder.findFirst({
      where: { id, organizationId },
      include: workOrderDetailInclude,
    });

    if (!workOrder) {
      res.status(404).json({ message: 'Work order not found or unauthorized' });
      return;
    }

    if (
      req.user!.orgRole === OrgRole.TENANT &&
      workOrder.reporterId !== req.user!.userId
    ) {
      res.status(403).json({ message: 'Forbidden: you can only view your own fault reports' });
      return;
    }

    res.json({
      ...workOrder,
      allowedNextStatuses: getAllowedNextStatuses(
        workOrder.status,
        req.user!.orgRole,
        req.user!.userId,
        workOrder.assignedTechnicianId
      ),
    });
  } catch (error) {
    console.error('Error fetching work order:', error);
    res.status(500).json({ message: 'Failed to fetch work order' });
  }
});

// PATCH /api/work-orders/:id/assign - Assign technician + notify assignee + sync SLA
router.patch(
  '/:id/assign',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = assignWorkOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid assignment data',
          errors: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const { id } = req.params;
      const organizationId = req.user!.organizationId;
      const { assignedTechnicianId, version, expectedCompletionAt, notes } = parsed.data;

      const existing = await prisma.workOrder.findFirst({
        where: { id, organizationId },
      });

      if (!existing) {
        res.status(404).json({ message: 'Work order not found or unauthorized' });
        return;
      }

      const assignableStatuses: WorkOrderStatus[] = [
        WorkOrderStatus.OPEN,
        WorkOrderStatus.UNDER_REVIEW,
        WorkOrderStatus.ASSIGNED,
        WorkOrderStatus.ON_HOLD,
      ];

      if (!assignableStatuses.includes(existing.status)) {
        res.status(400).json({
          message: `Cannot assign a technician when work order is ${existing.status}`,
        });
        return;
      }

      const technicianMembership = await prisma.organizationMember.findFirst({
        where: {
          organizationId,
          userId: assignedTechnicianId,
          role: { in: ASSIGNABLE_ROLES },
          isSuspended: false,
        },
        include: {
          user: { select: userSummarySelect },
        },
      });

      if (!technicianMembership) {
        res.status(400).json({
          message: 'Selected user must be an active Technician, Facility Manager, or Admin in your organization',
        });
        return;
      }

      const nextStatus = WorkOrderStatus.ASSIGNED;
      const techName = `${technicianMembership.user.firstName} ${technicianMembership.user.lastName}`.trim();
      const defaultNote =
        existing.assignedTechnicianId && existing.assignedTechnicianId !== assignedTechnicianId
          ? `Reassigned to ${techName}`
          : `Assigned to ${techName}`;

      const nextSlaDueAt =
        expectedCompletionAt !== undefined
          ? computeSlaDueAt(existing.priority, existing.createdAt, expectedCompletionAt)
          : undefined;

      const updatedWorkOrder = await prisma.$transaction(async (tx) => {
        const result = await tx.workOrder.updateMany({
          where: { id, organizationId, version },
          data: {
            assignedTechnicianId,
            status: nextStatus,
            ...(expectedCompletionAt !== undefined ? { expectedCompletionAt } : {}),
            ...(nextSlaDueAt !== undefined ? { slaDueAt: nextSlaDueAt } : {}),
            version: { increment: 1 },
          },
        });

        if (result.count === 0) {
          throw new VersionConflictError();
        }

        await tx.workOrderUpdate.create({
          data: {
            workOrderId: id,
            changedByUserId: req.user!.userId,
            oldStatus: existing.status,
            newStatus: nextStatus,
            notes: notes ? `${defaultNote} - ${notes}` : defaultNote,
          },
        });

        return tx.workOrder.findUniqueOrThrow({
          where: { id },
          include: workOrderDetailInclude,
        });
      });

      const sideEffects: Promise<unknown>[] = [
        recordAuditLog({
          organizationId,
          actorUserId: req.user!.userId,
          action: AuditAction.WORK_ORDER_ASSIGNED,
          entityType: 'WORK_ORDER',
          entityId: id,
          summary: `${defaultNote} on "${updatedWorkOrder.title}"`,
          metadata: { assignedTechnicianId, previousStatus: existing.status },
        }),
      ];

      if (nextSlaDueAt && !existing.slaBreachedAt) {
        sideEffects.push(scheduleSlaCheck(id, organizationId, nextSlaDueAt));
      }

      if (assignedTechnicianId !== req.user!.userId) {
        sideEffects.push(
          enqueueNotifications([
            {
              organizationId,
              userId: assignedTechnicianId,
              workOrderId: id,
              type: NotificationType.WORK_ORDER_ASSIGNED,
              title: `New Job Assigned: ${updatedWorkOrder.title}`,
              message: `${updatedWorkOrder.priority} priority job on ${updatedWorkOrder.asset.name}. Please accept or decline.`,
            },
          ])
        );
      }

      await Promise.all(sideEffects);

      res.json({
        ...updatedWorkOrder,
        allowedNextStatuses: getAllowedNextStatuses(
          updatedWorkOrder.status,
          req.user!.orgRole,
          req.user!.userId,
          updatedWorkOrder.assignedTechnicianId
        ),
      });
    } catch (error) {
      if (error instanceof VersionConflictError) {
        res.status(409).json({ message: error.message });
        return;
      }
      console.error('Error assigning work order:', error);
      res.status(500).json({ message: 'Failed to assign work order' });
    }
  }
);

// PATCH /api/work-orders/:id/respond - Assigned worker ACCEPTS or REJECTS assignment
router.patch(
  '/:id/respond',
  requireRole(OrgRole.TECHNICIAN, OrgRole.FACILITY_MANAGER, OrgRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = respondWorkOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid response payload',
        });
        return;
      }

      const { id } = req.params;
      const organizationId = req.user!.organizationId;
      const { action, version, notes } = parsed.data;

      const existing = await prisma.workOrder.findFirst({
        where: { id, organizationId },
        include: { asset: true },
      });

      if (!existing) {
        res.status(404).json({ message: 'Work order not found or unauthorized' });
        return;
      }

      if (existing.status !== WorkOrderStatus.ASSIGNED) {
        res.status(400).json({
          message: `Can only accept or decline a work order in ASSIGNED status (currently ${existing.status})`,
        });
        return;
      }

      if (existing.assignedTechnicianId !== req.user!.userId) {
        res.status(403).json({
          message: 'Only the assigned technician can accept or decline this assignment',
        });
        return;
      }

      if (action === 'REJECT' && !notes) {
        res.status(400).json({
          message: 'Please provide a reason when declining an assigned work order',
        });
        return;
      }

      const updatedWorkOrder = await prisma.$transaction(async (tx) => {
        if (action === 'ACCEPT') {
          const result = await tx.workOrder.updateMany({
            where: { id, organizationId, version },
            data: {
              status: WorkOrderStatus.IN_PROGRESS,
              version: { increment: 1 },
            },
          });

          if (result.count === 0) throw new VersionConflictError();

          await tx.workOrderUpdate.create({
            data: {
              workOrderId: id,
              changedByUserId: req.user!.userId,
              oldStatus: WorkOrderStatus.ASSIGNED,
              newStatus: WorkOrderStatus.IN_PROGRESS,
              notes: notes ? `Assignment accepted - ${notes}` : 'Technician accepted assignment',
            },
          });

          if (
            existing.asset.status !== AssetStatus.MAINTENANCE &&
            existing.asset.status !== AssetStatus.RETIRED
          ) {
            await tx.asset.update({
              where: { id: existing.assetId },
              data: { status: AssetStatus.MAINTENANCE },
            });

            await tx.assetHistory.create({
              data: {
                assetId: existing.assetId,
                eventType: AssetEventType.STATUS_CHANGE,
                description: `Status changed from ${existing.asset.status} to MAINTENANCE (Work Order accepted: ${existing.title})`,
                metadata: {
                  workOrderId: existing.id,
                  oldStatus: existing.asset.status,
                  newStatus: AssetStatus.MAINTENANCE,
                  updatedByUserId: req.user!.userId,
                },
              },
            });
          }
        } else {
          const result = await tx.workOrder.updateMany({
            where: { id, organizationId, version },
            data: {
              status: WorkOrderStatus.UNDER_REVIEW,
              assignedTechnicianId: null,
              version: { increment: 1 },
            },
          });

          if (result.count === 0) throw new VersionConflictError();

          await tx.workOrderUpdate.create({
            data: {
              workOrderId: id,
              changedByUserId: req.user!.userId,
              oldStatus: WorkOrderStatus.ASSIGNED,
              newStatus: WorkOrderStatus.UNDER_REVIEW,
              notes: `Assignment declined by technician: ${notes}`,
            },
          });
        }

        return tx.workOrder.findUniqueOrThrow({
          where: { id },
          include: workOrderDetailInclude,
        });
      });

      const sideEffects: Promise<unknown>[] = [
        recordAuditLog({
          organizationId,
          actorUserId: req.user!.userId,
          action: AuditAction.WORK_ORDER_RESPONDED,
          entityType: 'WORK_ORDER',
          entityId: id,
          summary:
            action === 'ACCEPT'
              ? `Technician accepted "${updatedWorkOrder.title}"`
              : `Technician declined "${updatedWorkOrder.title}": ${notes}`,
          metadata: { action, notes: notes ?? null },
        }),
      ];

      if (action === 'ACCEPT') {
        if (updatedWorkOrder.reporterId && updatedWorkOrder.reporterId !== req.user!.userId) {
          sideEffects.push(
            enqueueNotifications([
              {
                organizationId,
                userId: updatedWorkOrder.reporterId,
                workOrderId: id,
                type: NotificationType.WORK_ORDER_STATUS_CHANGED,
                title: `Repair Started: ${updatedWorkOrder.title}`,
                message: `A technician has accepted your report on ${updatedWorkOrder.asset.name} and started repair.`,
              },
            ])
          );
        }
      } else {
        const managerIds = await getActiveManagerIds(organizationId, req.user!.userId);
        sideEffects.push(
          enqueueNotifications(
            managerIds.map((userId) => ({
              organizationId,
              userId,
              workOrderId: id,
              type: NotificationType.WORK_ORDER_DECLINED,
              title: `Assignment Declined: ${updatedWorkOrder.title}`,
              message: `Returned to triage on ${updatedWorkOrder.asset.name}. Reason: ${notes}`,
            }))
          )
        );
      }

      await Promise.all(sideEffects);

      res.json({
        ...updatedWorkOrder,
        allowedNextStatuses: getAllowedNextStatuses(
          updatedWorkOrder.status,
          req.user!.orgRole,
          req.user!.userId,
          updatedWorkOrder.assignedTechnicianId
        ),
      });
    } catch (error) {
      if (error instanceof VersionConflictError) {
        res.status(409).json({ message: error.message });
        return;
      }
      console.error('Error responding to work order:', error);
      res.status(500).json({ message: 'Failed to respond to work order' });
    }
  }
);

// PATCH /api/work-orders/:id/status - Governed status transition + SLA & notification sync
router.patch('/:id/status', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = transitionStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid status update data',
        errors: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { id } = req.params;
    const organizationId = req.user!.organizationId;
    const { status: targetStatus, version, notes, resolutionNotes } = parsed.data;

    const existing = await prisma.workOrder.findFirst({
      where: { id, organizationId },
      include: { asset: true },
    });

    if (!existing) {
      res.status(404).json({ message: 'Work order not found or unauthorized' });
      return;
    }

    const check = validateWorkOrderTransition({
      currentStatus: existing.status,
      targetStatus,
      userRole: req.user!.orgRole,
      userId: req.user!.userId,
      assignedTechnicianId: existing.assignedTechnicianId,
    });

    if (!check.allowed) {
      res.status(check.statusCode || 400).json({ message: check.reason });
      return;
    }

    const finalResolutionNotes = resolutionNotes ?? existing.resolutionNotes;
    if (targetStatus === WorkOrderStatus.RESOLVED && !finalResolutionNotes) {
      res.status(400).json({
        message: 'Resolution notes are required when marking a work order as RESOLVED',
      });
      return;
    }

    if (
      existing.status === WorkOrderStatus.RESOLVED &&
      targetStatus === WorkOrderStatus.IN_PROGRESS &&
      !notes
    ) {
      res.status(400).json({
        message: 'Please include notes explaining why verification failed and the ticket is reopened',
      });
      return;
    }

    const now = new Date();
    const updatePayload: Prisma.WorkOrderUncheckedUpdateManyInput = {
      status: targetStatus,
      version: { increment: 1 },
    };

    if (resolutionNotes !== undefined) {
      updatePayload.resolutionNotes = resolutionNotes;
    }
    if (targetStatus === WorkOrderStatus.RESOLVED) {
      updatePayload.resolvedAt = now;
    }
    if (targetStatus === WorkOrderStatus.CLOSED) {
      updatePayload.closedAt = now;
    }

    const updatedWorkOrder = await prisma.$transaction(async (tx) => {
      const result = await tx.workOrder.updateMany({
        where: { id, organizationId, version },
        data: updatePayload,
      });

      if (result.count === 0) {
        throw new VersionConflictError();
      }

      await tx.workOrderUpdate.create({
        data: {
          workOrderId: id,
          changedByUserId: req.user!.userId,
          oldStatus: existing.status,
          newStatus: targetStatus,
          notes: notes ?? (targetStatus === WorkOrderStatus.RESOLVED ? finalResolutionNotes : null),
        },
      });

      if (
        targetStatus === WorkOrderStatus.IN_PROGRESS &&
        existing.asset.status !== AssetStatus.MAINTENANCE &&
        existing.asset.status !== AssetStatus.RETIRED
      ) {
        await tx.asset.update({
          where: { id: existing.assetId },
          data: { status: AssetStatus.MAINTENANCE },
        });

        await tx.assetHistory.create({
          data: {
            assetId: existing.assetId,
            eventType: AssetEventType.STATUS_CHANGE,
            description: `Status changed from ${existing.asset.status} to MAINTENANCE (Work Order: ${existing.title})`,
            metadata: {
              workOrderId: existing.id,
              oldStatus: existing.asset.status,
              newStatus: AssetStatus.MAINTENANCE,
              updatedByUserId: req.user!.userId,
            },
          },
        });
      }

      if (targetStatus === WorkOrderStatus.VERIFIED) {
        await tx.assetHistory.create({
          data: {
            assetId: existing.assetId,
            eventType: AssetEventType.REPAIR,
            description: `Repair verified for "${existing.title}"${finalResolutionNotes ? `: ${finalResolutionNotes}` : ''}`,
            metadata: {
              workOrderId: existing.id,
              priority: existing.priority,
              faultCategory: existing.faultCategory,
              verifiedByUserId: req.user!.userId,
            },
          },
        });

        const otherActiveCount = await tx.workOrder.count({
          where: {
            assetId: existing.assetId,
            id: { not: existing.id },
            status: { in: ACTIVE_WORK_ORDER_STATUSES },
          },
        });

        if (
          otherActiveCount === 0 &&
          existing.asset.status !== AssetStatus.OPERATIONAL &&
          existing.asset.status !== AssetStatus.RETIRED
        ) {
          await tx.asset.update({
            where: { id: existing.assetId },
            data: { status: AssetStatus.OPERATIONAL },
          });

          await tx.assetHistory.create({
            data: {
              assetId: existing.assetId,
              eventType: AssetEventType.STATUS_CHANGE,
              description: `Status restored from ${existing.asset.status} to OPERATIONAL after verified repair`,
              metadata: {
                workOrderId: existing.id,
                oldStatus: existing.asset.status,
                newStatus: AssetStatus.OPERATIONAL,
                updatedByUserId: req.user!.userId,
              },
            },
          });
        }
      }

      return tx.workOrder.findUniqueOrThrow({
        where: { id },
        include: workOrderDetailInclude,
      });
    });

    // Post-commit SLA & notification sync
    const sideEffects: Promise<unknown>[] = [
      recordAuditLog({
        organizationId,
        actorUserId: req.user!.userId,
        action: AuditAction.WORK_ORDER_STATUS_CHANGED,
        entityType: 'WORK_ORDER',
        entityId: id,
        summary: `Changed "${updatedWorkOrder.title}" from ${existing.status} to ${targetStatus}`,
        metadata: { oldStatus: existing.status, newStatus: targetStatus },
      }),
    ];

    if (SLA_TERMINATING_STATUSES.has(targetStatus)) {
      sideEffects.push(cancelSlaCheck(id));
    } else if (
      existing.status === WorkOrderStatus.RESOLVED &&
      targetStatus === WorkOrderStatus.IN_PROGRESS &&
      existing.slaDueAt &&
      !existing.slaBreachedAt
    ) {
      sideEffects.push(scheduleSlaCheck(id, organizationId, existing.slaDueAt));
    }

    const recipients = new Set<string>();
    if (targetStatus === WorkOrderStatus.RESOLVED) {
      const managerIds = await getActiveManagerIds(organizationId, req.user!.userId);
      managerIds.forEach((uid) => recipients.add(uid));
      if (updatedWorkOrder.reporterId && updatedWorkOrder.reporterId !== req.user!.userId) {
        recipients.add(updatedWorkOrder.reporterId);
      }

      sideEffects.push(
        enqueueNotifications(
          Array.from(recipients).map((userId) => ({
            organizationId,
            userId,
            workOrderId: id,
            type: NotificationType.WORK_ORDER_RESOLVED,
            title: `Work Order Resolved: ${updatedWorkOrder.title}`,
            message: `Repair marked RESOLVED on ${updatedWorkOrder.asset.name} and awaiting verification.`,
          }))
        )
      );
    } else if (targetStatus === WorkOrderStatus.ON_HOLD) {
      const managerIds = await getActiveManagerIds(organizationId, req.user!.userId);
      managerIds.forEach((uid) => recipients.add(uid));
      if (updatedWorkOrder.reporterId && updatedWorkOrder.reporterId !== req.user!.userId) {
        recipients.add(updatedWorkOrder.reporterId);
      }
      if (
        updatedWorkOrder.assignedTechnicianId &&
        updatedWorkOrder.assignedTechnicianId !== req.user!.userId
      ) {
        recipients.add(updatedWorkOrder.assignedTechnicianId);
      }

      sideEffects.push(
        enqueueNotifications(
          Array.from(recipients).map((userId) => ({
            organizationId,
            userId,
            workOrderId: id,
            type: NotificationType.WORK_ORDER_STATUS_CHANGED,
            title: `Work Order Put ON HOLD: ${updatedWorkOrder.title}`,
            message: `Ticket on ${updatedWorkOrder.asset.name} moved from ${existing.status} to ON_HOLD.${notes ? ` Reason: ${notes}` : ''}`,
          }))
        )
      );
    } else {
      if (
        existing.status === WorkOrderStatus.ON_HOLD &&
        targetStatus === WorkOrderStatus.IN_PROGRESS
      ) {
        const managerIds = await getActiveManagerIds(organizationId, req.user!.userId);
        managerIds.forEach((uid) => recipients.add(uid));
      }
      if (updatedWorkOrder.reporterId && updatedWorkOrder.reporterId !== req.user!.userId) {
        recipients.add(updatedWorkOrder.reporterId);
      }
      if (
        updatedWorkOrder.assignedTechnicianId &&
        updatedWorkOrder.assignedTechnicianId !== req.user!.userId
      ) {
        recipients.add(updatedWorkOrder.assignedTechnicianId);
      }

      sideEffects.push(
        enqueueNotifications(
          Array.from(recipients).map((userId) => ({
            organizationId,
            userId,
            workOrderId: id,
            type: NotificationType.WORK_ORDER_STATUS_CHANGED,
            title: `Status Updated (${targetStatus}): ${updatedWorkOrder.title}`,
            message: `Ticket on ${updatedWorkOrder.asset.name} moved from ${existing.status} to ${targetStatus}.${notes ? ` Note: ${notes}` : ''}`,
          }))
        )
      );
    }

    await Promise.all(sideEffects);

    res.json({
      ...updatedWorkOrder,
      allowedNextStatuses: getAllowedNextStatuses(
        updatedWorkOrder.status,
        req.user!.orgRole,
        req.user!.userId,
        updatedWorkOrder.assignedTechnicianId
      ),
    });
  } catch (error) {
    if (error instanceof VersionConflictError) {
      res.status(409).json({ message: error.message });
      return;
    }
    console.error('Error transitioning work order status:', error);
    res.status(500).json({ message: 'Failed to update work order status' });
  }
});

// POST /api/work-orders/:id/updates - Add an activity/progress comment without changing status
router.post('/:id/updates', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = addUpdateNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Update note is required',
      });
      return;
    }

    const { id } = req.params;
    const organizationId = req.user!.organizationId;

    const existing = await prisma.workOrder.findFirst({
      where: { id, organizationId },
    });

    if (!existing) {
      res.status(404).json({ message: 'Work order not found or unauthorized' });
      return;
    }

    const isManager =
      req.user!.orgRole === OrgRole.ADMIN ||
      req.user!.orgRole === OrgRole.FACILITY_MANAGER;
    const isAssignedTech =
      req.user!.orgRole === OrgRole.TECHNICIAN &&
      existing.assignedTechnicianId === req.user!.userId;
    const isReporter = existing.reporterId === req.user!.userId;

    if (!isManager && !isAssignedTech && !isReporter) {
      res.status(403).json({
        message: 'Only managers, the assigned technician, or the reporter can comment on this work order',
      });
      return;
    }

    if (
      existing.status === WorkOrderStatus.CLOSED ||
      existing.status === WorkOrderStatus.REJECTED
    ) {
      res.status(400).json({
        message: `Cannot add updates to a ${existing.status} work order`,
      });
      return;
    }

    const update = await prisma.workOrderUpdate.create({
      data: {
        workOrderId: id,
        changedByUserId: req.user!.userId,
        oldStatus: existing.status,
        newStatus: existing.status,
        notes: parsed.data.notes,
      },
      include: {
        changedByUser: { select: userSummarySelect },
      },
    });

    res.status(201).json(update);
  } catch (error) {
    console.error('Error adding work order update:', error);
    res.status(500).json({ message: 'Failed to add work order update' });
  }
});

export default router;