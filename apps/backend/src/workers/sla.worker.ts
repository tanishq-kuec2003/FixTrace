import { Worker } from 'bullmq';
import {
  AuditAction,
  NotificationType,
  OrgRole,
  WorkOrderStatus,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { getRedisConnection } from '../lib/redis';
import { recordAuditLog } from '../lib/audit';
import { enqueueNotifications } from '../queues/notification.queue';
import { SLA_QUEUE_NAME, SlaCheckJobPayload } from '../queues/sla.queue';

const CLOSED_OR_DONE_STATUSES = new Set<WorkOrderStatus>([
  WorkOrderStatus.RESOLVED,
  WorkOrderStatus.VERIFIED,
  WorkOrderStatus.CLOSED,
  WorkOrderStatus.REJECTED,
]);

export function startSlaWorker(): Worker<SlaCheckJobPayload> {
  const worker = new Worker<SlaCheckJobPayload>(
    SLA_QUEUE_NAME,
    async (job) => {
      const { workOrderId, organizationId } = job.data;

      const workOrder = await prisma.workOrder.findFirst({
        where: { id: workOrderId, organizationId },
        include: {
          asset: { select: { name: true } },
        },
      });

      if (!workOrder) return;
      if (CLOSED_OR_DONE_STATUSES.has(workOrder.status)) return;
      if (workOrder.slaBreachedAt) return;
      if (workOrder.slaDueAt && workOrder.slaDueAt.getTime() > Date.now()) return;

      const now = new Date();

      await prisma.$transaction(async (tx) => {
        await tx.workOrder.update({
          where: { id: workOrder.id },
          data: {
            slaBreachedAt: now,
            escalatedAt: now,
          },
        });

        await tx.workOrderUpdate.create({
          data: {
            workOrderId: workOrder.id,
            changedByUserId: null,
            oldStatus: workOrder.status,
            newStatus: workOrder.status,
            notes: `SLA breached (${workOrder.priority} priority) — automatically escalated to facility management`,
          },
        });
      });

      await recordAuditLog({
        organizationId,
        actorUserId: null,
        action: AuditAction.SLA_ESCALATED,
        entityType: 'WORK_ORDER',
        entityId: workOrder.id,
        summary: `SLA breached on "${workOrder.title}" (${workOrder.asset.name})`,
        metadata: {
          priority: workOrder.priority,
          status: workOrder.status,
          slaDueAt: workOrder.slaDueAt?.toISOString() ?? null,
        },
      });

      const managers = await prisma.organizationMember.findMany({
        where: {
          organizationId,
          isSuspended: false,
          role: { in: [OrgRole.ADMIN, OrgRole.FACILITY_MANAGER] },
        },
        select: { userId: true },
      });

      const recipientIds = new Set<string>(managers.map((m) => m.userId));
      if (workOrder.assignedTechnicianId) {
        recipientIds.add(workOrder.assignedTechnicianId);
      }

      await enqueueNotifications(
        Array.from(recipientIds).map((userId) => ({
          organizationId,
          userId,
          workOrderId: workOrder.id,
          type: NotificationType.SLA_BREACHED,
          title: `SLA Breached: ${workOrder.title}`,
          message: `${workOrder.priority} ticket on ${workOrder.asset.name} passed its SLA deadline while still ${workOrder.status}.`,
        }))
      );

      console.log(`[SLA ESCALATED] WorkOrder ${workOrder.id} (${workOrder.title})`);
    },
    {
      connection: getRedisConnection(),
      concurrency: 3,
    }
  );

  worker.on('failed', (job, err) => {
    console.error(`SLA job ${job?.id} failed:`, err.message);
  });

  return worker;
}