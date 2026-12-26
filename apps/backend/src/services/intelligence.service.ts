import {
  AssetStatus,
  OrgRole,
  WorkOrderPriority,
  WorkOrderStatus,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ACTIVE_WORK_ORDER_STATUSES } from '../lib/workOrderStateMachine';

const ACTIVE_STATUS_SET = new Set<WorkOrderStatus>(ACTIVE_WORK_ORDER_STATUSES);
const COMPLETED_STATUS_SET = new Set<WorkOrderStatus>([
  WorkOrderStatus.RESOLVED,
  WorkOrderStatus.VERIFIED,
  WorkOrderStatus.CLOSED,
]);

const ASSIGNABLE_ROLES: OrgRole[] = [
  OrgRole.TECHNICIAN,
  OrgRole.FACILITY_MANAGER,
  OrgRole.ADMIN,
];

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

export interface AssetHealthResult {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  factors: string[];
}

export interface WarrantyStatusResult {
  state: 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'UNKNOWN';
  daysRemaining: number | null;
}

export function computeWarrantyStatus(warrantyExpiry: Date | null): WarrantyStatusResult {
  if (!warrantyExpiry) {
    return { state: 'UNKNOWN', daysRemaining: null };
  }

  const diffDays = Math.ceil((warrantyExpiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { state: 'EXPIRED', daysRemaining: diffDays };
  if (diffDays <= 30) return { state: 'EXPIRING_SOON', daysRemaining: diffDays };
  return { state: 'ACTIVE', daysRemaining: diffDays };
}

export function computeAssetHealthScore(params: {
  status: AssetStatus;
  workOrders: Array<{
    status: WorkOrderStatus;
    priority: WorkOrderPriority;
    createdAt: Date;
    slaBreachedAt: Date | null;
  }>;
}): AssetHealthResult {
  let score = 100;
  const factors: string[] = [];

  if (params.status === AssetStatus.RETIRED) {
    return { score: 0, grade: 'F', factors: ['Asset is retired from service'] };
  }

  if (params.status === AssetStatus.DOWN) {
    score -= 40;
    factors.push('Asset is currently DOWN (-40)');
  } else if (params.status === AssetStatus.MAINTENANCE) {
    score -= 15;
    factors.push('Asset is currently in MAINTENANCE (-15)');
  } else if (params.status === AssetStatus.DEGRADED) {
    score -= 20;
    factors.push('Asset is operating in DEGRADED condition (-20)');
  }

  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const nonRejected = params.workOrders.filter((w) => w.status !== WorkOrderStatus.REJECTED);
  const recentFaults = nonRejected.filter((w) => w.createdAt.getTime() >= thirtyDaysAgo);
  const openCriticalOrHigh = nonRejected.filter(
    (w) =>
      ACTIVE_STATUS_SET.has(w.status) &&
      (w.priority === WorkOrderPriority.CRITICAL || w.priority === WorkOrderPriority.HIGH)
  );
  const slaBreaches = nonRejected.filter((w) => w.slaBreachedAt !== null);

  if (openCriticalOrHigh.length > 0) {
    const penalty = Math.min(25, openCriticalOrHigh.length * 12);
    score -= penalty;
    factors.push(`${openCriticalOrHigh.length} active HIGH/CRITICAL ticket(s) (-${penalty})`);
  }

  if (recentFaults.length >= 2) {
    const penalty = Math.min(30, (recentFaults.length - 1) * 10);
    score -= penalty;
    factors.push(`${recentFaults.length} faults reported in the last 30 days (-${penalty})`);
  }

  if (slaBreaches.length > 0) {
    const penalty = Math.min(15, slaBreaches.length * 5);
    score -= penalty;
    factors.push(`${slaBreaches.length} historical SLA breach(es) (-${penalty})`);
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const grade: AssetHealthResult['grade'] =
    finalScore >= 90
      ? 'A'
      : finalScore >= 75
      ? 'B'
      : finalScore >= 60
      ? 'C'
      : finalScore >= 40
      ? 'D'
      : 'F';

  if (factors.length === 0) {
    factors.push('Operating normally with no recent fault spikes');
  }

  return { score: finalScore, grade, factors };
}

export function computeAssetReliabilityMetrics(
  workOrders: Array<{
    status: WorkOrderStatus;
    createdAt: Date;
    resolvedAt: Date | null;
  }>
): { totalDowntimeHours: number; mttrHours: number | null; mtbfHours: number | null } {
  const validOrders = workOrders
    .filter((w) => w.status !== WorkOrderStatus.REJECTED)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  let totalDowntimeMs = 0;
  let resolvedRepairMs = 0;
  let resolvedCount = 0;
  const now = Date.now();

  for (const wo of validOrders) {
    if (wo.resolvedAt) {
      const duration = Math.max(0, wo.resolvedAt.getTime() - wo.createdAt.getTime());
      totalDowntimeMs += duration;
      resolvedRepairMs += duration;
      resolvedCount += 1;
    } else if (ACTIVE_STATUS_SET.has(wo.status)) {
      totalDowntimeMs += Math.max(0, now - wo.createdAt.getTime());
    }
  }

  let mtbfHours: number | null = null;
  if (validOrders.length >= 2) {
    let totalGapMs = 0;
    for (let i = 1; i < validOrders.length; i += 1) {
      totalGapMs += Math.max(
        0,
        validOrders[i].createdAt.getTime() - validOrders[i - 1].createdAt.getTime()
      );
    }
    mtbfHours = roundOneDecimal(totalGapMs / (validOrders.length - 1) / (1000 * 60 * 60));
  }

  return {
    totalDowntimeHours: roundOneDecimal(totalDowntimeMs / (1000 * 60 * 60)),
    mttrHours:
      resolvedCount > 0
        ? roundOneDecimal(resolvedRepairMs / resolvedCount / (1000 * 60 * 60))
        : null,
    mtbfHours,
  };
}

export interface RecurringFailureFlag {
  assetId: string;
  assetName: string;
  category: string;
  assetStatus: AssetStatus;
  locationName: string | null;
  departmentName: string | null;
  faultCount: number;
  windowDays: number;
  severity: 'WARNING' | 'CRITICAL';
  topFaultCategories: Array<{ category: string; count: number }>;
  lastReportedAt: Date;
  suggestedIntervalDays: number;
}

export async function detectRecurringFailures(
  organizationId: string,
  windowDays = 30,
  threshold = 3
): Promise<RecurringFailureFlag[]> {
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);

  const recentOrders = await prisma.workOrder.findMany({
    where: {
      organizationId,
      status: { not: WorkOrderStatus.REJECTED },
      createdAt: { gte: since },
    },
    select: {
      assetId: true,
      faultCategory: true,
      priority: true,
      createdAt: true,
      asset: {
        select: {
          id: true,
          name: true,
          category: true,
          status: true,
          location: { select: { name: true } },
          department: { select: { name: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const grouped = new Map<
    string,
    {
      asset: (typeof recentOrders)[number]['asset'];
      count: number;
      hasCritical: boolean;
      lastReportedAt: Date;
      categories: Map<string, number>;
    }
  >();

  for (const order of recentOrders) {
    let bucket = grouped.get(order.assetId);
    if (!bucket) {
      bucket = {
        asset: order.asset,
        count: 0,
        hasCritical: false,
        lastReportedAt: order.createdAt,
        categories: new Map<string, number>(),
      };
      grouped.set(order.assetId, bucket);
    }

    bucket.count += 1;
    if (order.priority === WorkOrderPriority.CRITICAL) {
      bucket.hasCritical = true;
    }
    if (order.createdAt > bucket.lastReportedAt) {
      bucket.lastReportedAt = order.createdAt;
    }

    const label = order.faultCategory?.trim() || 'Uncategorized';
    bucket.categories.set(label, (bucket.categories.get(label) || 0) + 1);
  }

  const flags: RecurringFailureFlag[] = [];

  for (const entry of grouped.values()) {
    if (entry.count < threshold) continue;

    const topFaultCategories = Array.from(entry.categories.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    const isCritical =
      entry.count >= threshold + 2 ||
      entry.hasCritical ||
      entry.asset.status === AssetStatus.DOWN;

    const avgDaysBetween = Math.max(1, Math.floor(windowDays / entry.count));
    const suggestedIntervalDays = Math.max(7, Math.min(30, avgDaysBetween));

    flags.push({
      assetId: entry.asset.id,
      assetName: entry.asset.name,
      category: entry.asset.category,
      assetStatus: entry.asset.status,
      locationName: entry.asset.location?.name ?? null,
      departmentName: entry.asset.department?.name ?? null,
      faultCount: entry.count,
      windowDays,
      severity: isCritical ? 'CRITICAL' : 'WARNING',
      topFaultCategories,
      lastReportedAt: entry.lastReportedAt,
      suggestedIntervalDays,
    });
  }

  return flags.sort((a, b) => b.faultCount - a.faultCount);
}

export interface TechnicianRecommendation {
  userId: string;
  name: string;
  email: string | null;
  role: OrgRole;
  score: number;
  activeJobs: number;
  overdueActiveJobs: number;
  sameAssetResolved: number;
  sameCategoryResolved: number;
  avgResolutionHours: number | null;
  reasons: string[];
}

export async function recommendTechnicians(
  organizationId: string,
  workOrderId: string
): Promise<TechnicianRecommendation[] | null> {
  const target = await prisma.workOrder.findFirst({
    where: { id: workOrderId, organizationId },
    select: {
      id: true,
      assetId: true,
      faultCategory: true,
      assignedTechnicianId: true,
    },
  });

  if (!target) return null;

  const [candidates, orgWorkOrders] = await Promise.all([
    prisma.organizationMember.findMany({
      where: {
        organizationId,
        isSuspended: false,
        role: { in: ASSIGNABLE_ROLES },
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
    prisma.workOrder.findMany({
      where: {
        organizationId,
        assignedTechnicianId: { not: null },
        status: { not: WorkOrderStatus.REJECTED },
      },
      select: {
        assetId: true,
        faultCategory: true,
        status: true,
        assignedTechnicianId: true,
        createdAt: true,
        resolvedAt: true,
        slaDueAt: true,
        slaBreachedAt: true,
      },
    }),
  ]);

  const now = Date.now();
  const normalizedTargetCategory = target.faultCategory?.trim().toLowerCase() || null;

  const recommendations: TechnicianRecommendation[] = candidates.map((member) => {
    const userId = member.user.id;
    const assigned = orgWorkOrders.filter((w) => w.assignedTechnicianId === userId);

    let activeJobs = 0;
    let overdueActiveJobs = 0;
    let sameAssetResolved = 0;
    let sameCategoryResolved = 0;
    let totalResolveMs = 0;
    let resolvedCount = 0;

    for (const wo of assigned) {
      if (ACTIVE_STATUS_SET.has(wo.status)) {
        activeJobs += 1;
        if (wo.slaBreachedAt || (wo.slaDueAt && wo.slaDueAt.getTime() < now)) {
          overdueActiveJobs += 1;
        }
      }

      if (COMPLETED_STATUS_SET.has(wo.status)) {
        if (wo.assetId === target.assetId) {
          sameAssetResolved += 1;
        }
        if (
          normalizedTargetCategory &&
          wo.faultCategory?.trim().toLowerCase() === normalizedTargetCategory
        ) {
          sameCategoryResolved += 1;
        }
        if (wo.resolvedAt) {
          totalResolveMs += Math.max(0, wo.resolvedAt.getTime() - wo.createdAt.getTime());
          resolvedCount += 1;
        }
      }
    }

    const avgResolutionHours =
      resolvedCount > 0
        ? roundOneDecimal(totalResolveMs / resolvedCount / (1000 * 60 * 60))
        : null;

    let score = 50;
    const reasons: string[] = [];

    if (member.role === OrgRole.TECHNICIAN) {
      score += 12;
    }

    if (activeJobs === 0) {
      score += 20;
      reasons.push('Immediately available (0 active jobs)');
    } else if (activeJobs <= 2) {
      score += 10;
      reasons.push(`Light workload (${activeJobs} active job${activeJobs === 1 ? '' : 's'})`);
    } else {
      const penalty = Math.min(28, (activeJobs - 2) * 8);
      score -= penalty;
      reasons.push(`High workload (${activeJobs} active jobs)`);
    }

    if (overdueActiveJobs > 0) {
      score -= overdueActiveJobs * 12;
      reasons.push(`${overdueActiveJobs} overdue SLA job(s)`);
    }

    if (sameAssetResolved > 0) {
      score += Math.min(24, sameAssetResolved * 12);
      reasons.push(`Resolved ${sameAssetResolved} prior repair(s) on this equipment`);
    }

    if (sameCategoryResolved > 0) {
      score += Math.min(18, sameCategoryResolved * 6);
      reasons.push(`Experience in ${target.faultCategory} (${sameCategoryResolved} resolved)`);
    }

    if (avgResolutionHours !== null) {
      if (avgResolutionHours <= 12) {
        score += 10;
        reasons.push(`Fast turnaround (~${avgResolutionHours}h avg)`);
      } else {
        reasons.push(`Avg repair time ~${avgResolutionHours}h`);
      }
    }

    if (reasons.length === 0) {
      reasons.push('Available org staff member');
    }

    return {
      userId,
      name: `${member.user.firstName} ${member.user.lastName}`.trim(),
      email: member.user.email,
      role: member.role,
      score: Math.max(0, Math.min(100, Math.round(score))),
      activeJobs,
      overdueActiveJobs,
      sameAssetResolved,
      sameCategoryResolved,
      avgResolutionHours,
      reasons,
    };
  });

  return recommendations.sort((a, b) => b.score - a.score || a.activeJobs - b.activeJobs);
}