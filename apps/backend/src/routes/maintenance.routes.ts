import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAuth } from '../middleware/authMiddleware';

export interface AuthRequest extends Request {
  user?: {
    userId: string;
    organizationId: string;
    role: string;
  };
}

const router = Router();
const prisma = new PrismaClient();

router.use(requireAuth);

// GET /api/maintenance/:assetId - Fetch all logs for a specific asset
router.get('/:assetId', async (req: Request, res: Response): Promise<void> => {
  try {
    const authReq = req as AuthRequest;
    const { assetId } = req.params;
    const organizationId = authReq.user!.organizationId;

    // Verify the asset belongs to this organization
    const asset = await prisma.asset.findFirst({
      where: { id: assetId, organizationId }
    });

    if (!asset) {
      res.status(404).json({ message: 'Asset not found or unauthorized' });
      return;
    }

    const logs = await prisma.maintenanceLog.findMany({
      where: { assetId },
      orderBy: { performedAt: 'desc' }
    });

    res.json(logs);
  } catch (error: any) {
    console.error('Error fetching maintenance logs:', error);
    res.status(500).json({ message: 'Failed to fetch maintenance logs' });
  }
});

// POST /api/maintenance/:assetId - Add a new maintenance log to an asset
router.post('/:assetId', async (req: Request, res: Response): Promise<void> => {
  try {
    const authReq = req as AuthRequest;
    const { assetId } = req.params;
    const organizationId = authReq.user!.organizationId;
    const { title, notes, status } = req.body;

    // Verify the asset belongs to this organization
    const asset = await prisma.asset.findFirst({
      where: { id: assetId, organizationId }
    });

    if (!asset) {
      res.status(404).json({ message: 'Asset not found or unauthorized' });
      return;
    }

    const log = await prisma.maintenanceLog.create({
      data: {
        title,
        notes,
        status: status || 'OPEN',
        assetId
      }
    });

    res.status(201).json(log);
  } catch (error: any) {
    console.error('Error creating maintenance log:', error);
    res.status(500).json({ message: 'Failed to create maintenance log' });
  }
});

// PATCH /api/maintenance/:logId - Update a log's status
router.patch('/:logId', async (req: Request, res: Response): Promise<void> => {
  try {
    const authReq = req as AuthRequest;
    const { logId } = req.params;
    const { status } = req.body;
    const organizationId = authReq.user!.organizationId;

    // Verify the log belongs to an asset in the user's organization
    const existingLog = await prisma.maintenanceLog.findFirst({
      where: {
        id: logId,
        asset: { organizationId }
      }
    });

    if (!existingLog) {
      res.status(404).json({ message: 'Maintenance log not found or unauthorized' });
      return;
    }

    const updatedLog = await prisma.maintenanceLog.update({
      where: { id: logId },
      data: { status }
    });

    res.json(updatedLog);
  } catch (error: any) {
    console.error('Error updating maintenance log:', error);
    res.status(500).json({ message: 'Failed to update maintenance log' });
  }
});

// DELETE /api/maintenance/:logId - Delete a maintenance log
router.delete('/:logId', async (req: Request, res: Response): Promise<void> => {
  try {
    const authReq = req as AuthRequest;
    const { logId } = req.params;
    const organizationId = authReq.user!.organizationId;

    const existingLog = await prisma.maintenanceLog.findFirst({
      where: {
        id: logId,
        asset: { organizationId }
      }
    });

    if (!existingLog) {
      res.status(404).json({ message: 'Maintenance log not found or unauthorized' });
      return;
    }

    await prisma.maintenanceLog.delete({
      where: { id: logId }
    });

    res.json({ message: 'Maintenance log deleted successfully' });
  } catch (error: any) {
    console.error('Error deleting maintenance log:', error);
    res.status(500).json({ message: 'Failed to delete maintenance log' });
  }
});

export default router;