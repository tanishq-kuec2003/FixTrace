import { Router, Request, Response } from 'express';
import { OrgRole } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/authMiddleware';
import {
  computeAssetHealthScore,
  computeAssetReliabilityMetrics,
  computeWarrantyStatus,
  detectRecurringFailures,
  recommendTechnicians,
} from '../services/intelligence.service';
import {
  generatePreventiveRecommendations,
  generateWorkOrderBriefing,
} from '../services/aiSummary.service';

const router = Router();

const STAFF_ROLES: OrgRole[] = [
  OrgRole.ADMIN,
  OrgRole.FACILITY_MANAGER,
  OrgRole.TECHNICIAN,
  OrgRole.VIEWER,
];

router.use(requireAuth);

// GET /api/intelligence/passport/:assetId - Complete Digital Asset Passport
router.get(
  '/passport/:assetId',
  requireRole(...STAFF_ROLES),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { assetId } = req.params;
      const organizationId = req.user!.organizationId;

      const asset = await prisma.asset.findFirst({
        where: { id: assetId, organizationId },
        include: {
          organization: { select: { id: true, name: true } },
          location: { select: { id: true, name: true } },
          department: { select: { id: true, name: true } },
          history: {
            orderBy: { timestamp: 'desc' },
            take: 100,
          },
          workOrders: {
            orderBy: { createdAt: 'desc' },
            include: {
              reporter: { select: { id: true, firstName: true, lastName: true } },
              assignedTechnician: { select: { id: true, firstName: true, lastName: true } },
            },
          },
        },
      });

      if (!asset) {
        res.status(404).json({ message: 'Asset not found or unauthorized' });
        return;
      }

      const warranty = computeWarrantyStatus(asset.warrantyExpiry);
      const health = computeAssetHealthScore({
        status: asset.status,
        workOrders: asset.workOrders,
      });
      const reliability = computeAssetReliabilityMetrics(asset.workOrders);

      const [recurringFlags, preventivePlan] = await Promise.all([
        detectRecurringFailures(organizationId, 30, 3),
        generatePreventiveRecommendations({
          assetName: asset.name,
          category: asset.category,
          status: asset.status,
          warrantyState: warranty.state,
          mtbfHours: reliability.mtbfHours,
          workOrders: asset.workOrders,
        }),
      ]);

      const recurringFailure =
        recurringFlags.find((flag) => flag.assetId === asset.id) ?? null;

      res.json({
        asset: {
          id: asset.id,
          qrCodeId: asset.qrCodeId,
          name: asset.name,
          category: asset.category,
          manufacturer: asset.manufacturer,
          modelNumber: asset.modelNumber,
          serialNumber: asset.serialNumber,
          purchaseDate: asset.purchaseDate,
          warrantyExpiry: asset.warrantyExpiry,
          status: asset.status,
          createdAt: asset.createdAt,
          organizationName: asset.organization.name,
          location: asset.location,
          department: asset.department,
        },
        warranty,
        health,
        reliability: {
          ...reliability,
          totalWorkOrders: asset.workOrders.length,
        },
        recurringFailure,
        preventivePlan,
        history: asset.history,
        workOrders: asset.workOrders,
      });
    } catch (error) {
      console.error('Error building digital asset passport:', error);
      res.status(500).json({ message: 'Failed to generate digital asset passport' });
    }
  }
);

// GET /api/intelligence/recommend-technician/:workOrderId - Smart technician ranking
router.get(
  '/recommend-technician/:workOrderId',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { workOrderId } = req.params;
      const organizationId = req.user!.organizationId;

      const recommendations = await recommendTechnicians(organizationId, workOrderId);
      if (!recommendations) {
        res.status(404).json({ message: 'Work order not found or unauthorized' });
        return;
      }

      res.json({ workOrderId, recommendations });
    } catch (error) {
      console.error('Error recommending technicians:', error);
      res.status(500).json({ message: 'Failed to compute technician recommendations' });
    }
  }
);

// GET /api/intelligence/recurring-failures - Bad-actor assets over rolling window
router.get(
  '/recurring-failures',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const organizationId = req.user!.organizationId;
      const rawDays = Number(req.query.days);
      const rawThreshold = Number(req.query.threshold);

      const windowDays =
        Number.isFinite(rawDays) && rawDays >= 7 && rawDays <= 365
          ? Math.floor(rawDays)
          : 30;
      const threshold =
        Number.isFinite(rawThreshold) && rawThreshold >= 2 && rawThreshold <= 20
          ? Math.floor(rawThreshold)
          : 3;

      const items = await detectRecurringFailures(organizationId, windowDays, threshold);

      res.json({ windowDays, threshold, count: items.length, items });
    } catch (error) {
      console.error('Error detecting recurring failures:', error);
      res.status(500).json({ message: 'Failed to detect recurring failures' });
    }
  }
);

// GET /api/intelligence/work-orders/:workOrderId/summary - AI/Smart fault briefing
router.get(
  '/work-orders/:workOrderId/summary',
  requireRole(...STAFF_ROLES),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { workOrderId } = req.params;
      const organizationId = req.user!.organizationId;

      const workOrder = await prisma.workOrder.findFirst({
        where: { id: workOrderId, organizationId },
        include: {
          asset: { select: { name: true } },
          updates: {
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: {
              oldStatus: true,
              newStatus: true,
              notes: true,
              createdAt: true,
            },
          },
        },
      });

      if (!workOrder) {
        res.status(404).json({ message: 'Work order not found or unauthorized' });
        return;
      }

      const briefing = await generateWorkOrderBriefing({
        title: workOrder.title,
        description: workOrder.description,
        status: workOrder.status,
        priority: workOrder.priority,
        faultCategory: workOrder.faultCategory,
        resolutionNotes: workOrder.resolutionNotes,
        slaDueAt: workOrder.slaDueAt,
        slaBreachedAt: workOrder.slaBreachedAt,
        assetName: workOrder.asset.name,
        updates: workOrder.updates,
      });

      res.json(briefing);
    } catch (error) {
      console.error('Error generating work order summary:', error);
      res.status(500).json({ message: 'Failed to generate fault summary' });
    }
  }
);

export default router;