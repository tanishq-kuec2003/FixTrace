import { Router, Request, Response } from 'express';
import {
  AssetStatus,
  OrgRole,
  WorkOrderPriority,
  WorkOrderStatus,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/authMiddleware';
import { ACTIVE_WORK_ORDER_STATUSES } from '../lib/workOrderStateMachine';

const router = Router();

const ACTIVE_STATUS_SET = new Set<WorkOrderStatus>(ACTIVE_WORK_ORDER_STATUSES);
const COMPLETED_STATUS_SET = new Set<WorkOrderStatus>([
  WorkOrderStatus.RESOLVED,
  WorkOrderStatus.VERIFIED,
  WorkOrderStatus.CLOSED,
]);

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

router.use(requireAuth);
router.use(requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER));

// GET /api/analytics/overview - Operational maintenance KPIs, SLA health & technician workload
router.get('/overview', async (req: Request, res: Response): Promise<void> => {
  try {
    const organizationId = req.user!.organizationId;
    const now = Date.now();

    const [workOrders, assets, staffMembers] = await Promise.all([
      prisma.workOrder.findMany({
        where: { organizationId },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          assignedTechnicianId: true,
          createdAt: true,
          resolvedAt: true,
          slaDueAt: true,
          slaBreachedAt: true,
          asset: {
            select: {
              id: true,
              name: true,
              location: { select: { name: true } },
            },
          },
          assignedTechnician: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      }),
      prisma.asset.findMany({
        where: { organizationId },
        select: { status: true },
      }),
      prisma.organizationMember.findMany({
        where: {
          organizationId,
          isSuspended: false,
          role: { in: [OrgRole.TECHNICIAN, OrgRole.FACILITY_MANAGER, OrgRole.ADMIN] },
        },
        select: {
          role: true,
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      }),
    ]);

    const statusCounts: Record<WorkOrderStatus, number> = {
      OPEN: 0,
      UNDER_REVIEW: 0,
      ASSIGNED: 0,
      IN_PROGRESS: 0,
      ON_HOLD: 0,
      RESOLVED: 0,
      VERIFIED: 0,
      CLOSED: 0,
      REJECTED: 0,
    };

    const priorityCounts: Record<WorkOrderPriority, number> = {
      CRITICAL: 0,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
    };

    let activeCount = 0;
    let completedCount = 0;
    let slaBreachedActiveCount = 0;
    let slaTrackedCount = 0;
    let slaMetCount = 0;
    let totalRepairMs = 0;
    let mttrSamples = 0;

    for (const wo of workOrders) {
      statusCounts[wo.status] += 1;
      priorityCounts[wo.priority] += 1;

      const isActive = ACTIVE_STATUS_SET.has(wo.status);
      const isCompleted = COMPLETED_STATUS_SET.has(wo.status);
      const isOverdueNow =
        isActive &&
        Boolean(wo.slaBreachedAt || (wo.slaDueAt && wo.slaDueAt.getTime() < now));

      if (isActive) activeCount += 1;
      if (isCompleted) completedCount += 1;
      if (isOverdueNow) slaBreachedActiveCount += 1;

      if (wo.slaDueAt && wo.status !== WorkOrderStatus.REJECTED) {
        slaTrackedCount += 1;
        const breached =
          Boolean(wo.slaBreachedAt) ||
          (isActive && wo.slaDueAt.getTime() < now) ||
          (wo.resolvedAt !== null && wo.resolvedAt.getTime() > wo.slaDueAt.getTime());

        if (!breached) {
          slaMetCount += 1;
        }
      }

      if (wo.resolvedAt) {
        const diff = wo.resolvedAt.getTime() - wo.createdAt.getTime();
        if (diff >= 0) {
          totalRepairMs += diff;
          mttrSamples += 1;
        }
      }
    }

    const mttrHours =
      mttrSamples > 0 ? roundOneDecimal(totalRepairMs / mttrSamples / (1000 * 60 * 60)) : null;

    const slaComplianceRate =
      slaTrackedCount > 0 ? roundOneDecimal((slaMetCount / slaTrackedCount) * 100) : 100;

    // Asset health breakdown
    const assetStatusCounts: Record<AssetStatus, number> = {
      OPERATIONAL: 0,
      DEGRADED: 0,
      DOWN: 0,
      MAINTENANCE: 0,
      RETIRED: 0,
    };
    for (const asset of assets) {
      assetStatusCounts[asset.status] += 1;
    }

    const nonRetiredAssets = assets.length - assetStatusCounts.RETIRED;
    const assetHealthRate =
      nonRetiredAssets > 0
        ? roundOneDecimal((assetStatusCounts.OPERATIONAL / nonRetiredAssets) * 100)
        : 100;

    // Technician workload map
    const workloadMap = new Map<
      string,
      {
        userId: string;
        name: string;
        role: OrgRole;
        activeJobs: number;
        completedJobs: number;
        breachedActiveJobs: number;
      }
    >();

    for (const member of staffMembers) {
      workloadMap.set(member.user.id, {
        userId: member.user.id,
        name: `${member.user.firstName} ${member.user.lastName}`.trim(),
        role: member.role,
        activeJobs: 0,
        completedJobs: 0,
        breachedActiveJobs: 0,
      });
    }

    for (const wo of workOrders) {
      if (!wo.assignedTechnicianId) continue;
      const entry = workloadMap.get(wo.assignedTechnicianId);
      if (!entry) continue;

      if (ACTIVE_STATUS_SET.has(wo.status)) {
        entry.activeJobs += 1;
        if (wo.slaBreachedAt || (wo.slaDueAt && wo.slaDueAt.getTime() < now)) {
          entry.breachedActiveJobs += 1;
        }
      } else if (COMPLETED_STATUS_SET.has(wo.status)) {
        entry.completedJobs += 1;
      }
    }

    const technicianWorkload = Array.from(workloadMap.values())
      .filter((t) => t.role === OrgRole.TECHNICIAN || t.activeJobs > 0 || t.completedJobs > 0)
      .sort((a, b) => b.activeJobs - a.activeJobs || b.completedJobs - a.completedJobs);

    // Top 10 active tickets closest to or past SLA deadline
    const atRiskWorkOrders = workOrders
      .filter((wo) => ACTIVE_STATUS_SET.has(wo.status) && wo.slaDueAt !== null)
      .sort((a, b) => a.slaDueAt!.getTime() - b.slaDueAt!.getTime())
      .slice(0, 10)
      .map((wo) => ({
        id: wo.id,
        title: wo.title,
        status: wo.status,
        priority: wo.priority,
        assetName: wo.asset.name,
        locationName: wo.asset.location?.name ?? null,
        assignedTechnicianName: wo.assignedTechnician
          ? `${wo.assignedTechnician.firstName} ${wo.assignedTechnician.lastName}`.trim()
          : 'Unassigned',
        slaDueAt: wo.slaDueAt,
        slaBreachedAt: wo.slaBreachedAt,
        isOverdue: Boolean(wo.slaBreachedAt || wo.slaDueAt!.getTime() < now),
      }));

    res.json({
      summary: {
        totalWorkOrders: workOrders.length,
        openCount: statusCounts.OPEN,
        activeCount,
        completedCount,
        slaBreachedActiveCount,
        slaComplianceRate,
        mttrHours,
        totalAssets: assets.length,
        assetHealthRate,
      },
      breakdowns: {
        byStatus: statusCounts,
        byPriority: priorityCounts,
        byAssetStatus: assetStatusCounts,
      },
      technicianWorkload,
      atRiskWorkOrders,
    });
  } catch (error) {
    console.error('Error computing analytics overview:', error);
    res.status(500).json({ message: 'Failed to load operational analytics' });
  }
});

export default router;