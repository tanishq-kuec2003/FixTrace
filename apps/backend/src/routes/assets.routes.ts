import { Router, Request, Response } from 'express';
import { AssetStatus, OrgRole, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const router = Router();

const VALID_ASSET_STATUSES = new Set<string>(Object.values(AssetStatus));

function isAssetStatus(value: unknown): value is AssetStatus {
  return typeof value === 'string' && VALID_ASSET_STATUSES.has(value);
}

// Lock down all routes in this file
router.use(requireAuth);

// POST /api/assets - Create a new piece of equipment
router.post(
  '/',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { name, status, serialNumber, category } = req.body;
      const organizationId = req.user!.organizationId;

      if (typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ message: 'Asset name is required' });
        return;
      }

      if (typeof category !== 'string' || !category.trim()) {
        res.status(400).json({ message: 'Asset category is required' });
        return;
      }

      let normalizedStatus: AssetStatus = AssetStatus.OPERATIONAL;
      if (status !== undefined) {
        if (!isAssetStatus(status)) {
          res.status(400).json({
            message: `Invalid status. Allowed values: ${Array.from(VALID_ASSET_STATUSES).join(', ')}`,
          });
          return;
        }
        normalizedStatus = status;
      }

      let normalizedSerialNumber: string | null = null;
      if (serialNumber !== undefined && serialNumber !== null) {
        if (typeof serialNumber !== 'string') {
          res.status(400).json({ message: 'Serial number must be a string or null' });
          return;
        }
        normalizedSerialNumber = serialNumber.trim() || null;
      }

      const asset = await prisma.asset.create({
        data: {
          name: name.trim(),
          status: normalizedStatus,
          serialNumber: normalizedSerialNumber,
          category: category.trim(),
          organizationId,
        },
      });

      res.status(201).json(asset);
    } catch (error: any) {
      console.error('Error creating asset:', error);
      res.status(500).json({ message: 'Failed to create asset' });
    }
  }
);

// GET /api/assets - List all equipment for the user's organization
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const organizationId = req.user!.organizationId;

    const assets = await prisma.asset.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });

    res.json(assets);
  } catch (error: any) {
    console.error('Error fetching assets:', error);
    res.status(500).json({ message: 'Failed to fetch assets' });
  }
});

// GET /api/assets/:id - Fetch a single asset securely
router.get('/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const assetId = req.params.id;
    const organizationId = req.user!.organizationId;

    const asset = await prisma.asset.findFirst({
      where: { id: assetId, organizationId },
    });

    if (!asset) {
      res.status(404).json({ message: 'Asset not found or unauthorized' });
      return;
    }

    res.json(asset);
  } catch (error: any) {
    console.error('Error fetching asset:', error);
    res.status(500).json({ message: 'Failed to fetch asset' });
  }
});

// DELETE /api/assets/:id - Delete an asset securely
router.delete(
  '/:id',
  requireRole(OrgRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const assetId = req.params.id;
      const organizationId = req.user!.organizationId;

      const existingAsset = await prisma.asset.findFirst({
        where: {
          id: assetId,
          organizationId,
        },
      });

      if (!existingAsset) {
        res.status(404).json({ message: 'Asset not found or unauthorized' });
        return;
      }

      await prisma.asset.delete({
        where: { id: assetId },
      });

      res.json({ message: 'Asset deleted successfully' });
    } catch (error: any) {
      console.error('Error deleting asset:', error);
      res.status(500).json({ message: 'Failed to delete asset' });
    }
  }
);

// PUT /api/assets/:id - Update an existing asset
router.put(
  '/:id',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const assetId = req.params.id;
      const organizationId = req.user!.organizationId;
      const { name, status, serialNumber, category } = req.body;

      const existingAsset = await prisma.asset.findFirst({
        where: { id: assetId, organizationId },
      });

      if (!existingAsset) {
        res.status(404).json({ message: 'Asset not found or unauthorized' });
        return;
      }

      const updateData: Prisma.AssetUpdateInput = {};

      if (name !== undefined) {
        if (typeof name !== 'string' || !name.trim()) {
          res.status(400).json({ message: 'Asset name must be a non-empty string' });
          return;
        }
        updateData.name = name.trim();
      }

      if (category !== undefined) {
        if (typeof category !== 'string' || !category.trim()) {
          res.status(400).json({ message: 'Asset category must be a non-empty string' });
          return;
        }
        updateData.category = category.trim();
      }

      if (status !== undefined) {
        if (!isAssetStatus(status)) {
          res.status(400).json({
            message: `Invalid status. Allowed values: ${Array.from(VALID_ASSET_STATUSES).join(', ')}`,
          });
          return;
        }
        updateData.status = status;
      }

      if (serialNumber !== undefined) {
        if (serialNumber === null) {
          updateData.serialNumber = null;
        } else if (typeof serialNumber === 'string') {
          updateData.serialNumber = serialNumber.trim() || null;
        } else {
          res.status(400).json({ message: 'Serial number must be a string or null' });
          return;
        }
      }

      if (Object.keys(updateData).length === 0) {
        res.status(400).json({ message: 'No valid fields provided to update' });
        return;
      }

      const updatedAsset = await prisma.asset.update({
        where: { id: assetId },
        data: updateData,
      });

      res.json(updatedAsset);
    } catch (error: any) {
      console.error('Error updating asset:', error);
      res.status(500).json({ message: 'Failed to update asset' });
    }
  }
);

export default router;