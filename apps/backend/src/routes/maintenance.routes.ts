import { Router, Request, Response } from 'express';
import { OrgRole } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const router = Router();

const VALID_LOG_STATUSES = new Set<string>(['OPEN', 'IN_PROGRESS', 'COMPLETED']);

router.use(requireAuth);

// GET /api/maintenance/:assetId - Fetch all logs for a specific asset (staff only)
router.get(
  '/:assetId',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER, OrgRole.TECHNICIAN, OrgRole.VIEWER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { assetId } = req.params;
      const organizationId = req.user!.organizationId;

      const asset = await prisma.asset.findFirst({
        where: { id: assetId, organizationId },
      });

      if (!asset) {
        res.status(404).json({ message: 'Asset not found or unauthorized' });
        return;
      }

      const logs = await prisma.maintenanceLog.findMany({
        where: { assetId },
        orderBy: { performedAt: 'desc' },
      });

      res.json(logs);
    } catch (error: any) {
      console.error('Error fetching maintenance logs:', error);
      res.status(500).json({ message: 'Failed to fetch maintenance logs' });
    }
  }
);

// POST /api/maintenance/:assetId - Add a new maintenance log to an asset
router.post(
  '/:assetId',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER, OrgRole.TECHNICIAN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { assetId } = req.params;
      const organizationId = req.user!.organizationId;
      const { title, notes, status } = req.body;

      if (typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ message: 'Maintenance log title is required' });
        return;
      }

      let normalizedNotes: string | null = null;
      if (notes !== undefined && notes !== null) {
        if (typeof notes !== 'string') {
          res.status(400).json({ message: 'Notes must be a string or null' });
          return;
        }
        normalizedNotes = notes.trim() || null;
      }

      let normalizedStatus = 'OPEN';
      if (status !== undefined) {
        if (typeof status !== 'string' || !VALID_LOG_STATUSES.has(status)) {
          res.status(400).json({
            message: `Invalid log status. Allowed values: ${Array.from(VALID_LOG_STATUSES).join(', ')}`,
          });
          return;
        }
        normalizedStatus = status;
      }

      const asset = await prisma.asset.findFirst({
        where: { id: assetId, organizationId },
      });

      if (!asset) {
        res.status(404).json({ message: 'Asset not found or unauthorized' });
        return;
      }

      const log = await prisma.maintenanceLog.create({
        data: {
          title: title.trim(),
          notes: normalizedNotes,
          status: normalizedStatus,
          assetId,
        },
      });

      res.status(201).json(log);
    } catch (error: any) {
      console.error('Error creating maintenance log:', error);
      res.status(500).json({ message: 'Failed to create maintenance log' });
    }
  }
);

// PATCH /api/maintenance/:logId - Update a log's status
router.patch(
  '/:logId',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER, OrgRole.TECHNICIAN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { logId } = req.params;
      const { status } = req.body;
      const organizationId = req.user!.organizationId;

      if (typeof status !== 'string' || !VALID_LOG_STATUSES.has(status)) {
        res.status(400).json({
          message: `Invalid log status. Allowed values: ${Array.from(VALID_LOG_STATUSES).join(', ')}`,
        });
        return;
      }

      const existingLog = await prisma.maintenanceLog.findFirst({
        where: {
          id: logId,
          asset: { organizationId },
        },
      });

      if (!existingLog) {
        res.status(404).json({ message: 'Maintenance log not found or unauthorized' });
        return;
      }

      const updatedLog = await prisma.maintenanceLog.update({
        where: { id: logId },
        data: { status },
      });

      res.json(updatedLog);
    } catch (error: any) {
      console.error('Error updating maintenance log:', error);
      res.status(500).json({ message: 'Failed to update maintenance log' });
    }
  }
);

// DELETE /api/maintenance/:logId - Delete a maintenance log
router.delete(
  '/:logId',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { logId } = req.params;
      const organizationId = req.user!.organizationId;

      const existingLog = await prisma.maintenanceLog.findFirst({
        where: {
          id: logId,
          asset: { organizationId },
        },
      });

      if (!existingLog) {
        res.status(404).json({ message: 'Maintenance log not found or unauthorized' });
        return;
      }

      await prisma.maintenanceLog.delete({
        where: { id: logId },
      });

      res.json({ message: 'Maintenance log deleted successfully' });
    } catch (error: any) {
      console.error('Error deleting maintenance log:', error);
      res.status(500).json({ message: 'Failed to delete maintenance log' });
    }
  }
);

export default router;