import { Router, Request, Response } from 'express';
import { OrgRole, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const router = Router();

const locationSchema = z.object({
  name: z.string().trim().min(1, 'Location name is required').max(100, 'Location name is too long'),
});

router.use(requireAuth);

// GET /api/locations - List all locations for the organization (staff only)
router.get(
  '/',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER, OrgRole.TECHNICIAN, OrgRole.VIEWER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const organizationId = req.user!.organizationId;

      const locations = await prisma.location.findMany({
        where: { organizationId },
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: { assets: true },
          },
        },
      });

      res.json(locations);
    } catch (error) {
      console.error('Error fetching locations:', error);
      res.status(500).json({ message: 'Failed to fetch locations' });
    }
  }
);

// POST /api/locations - Create a new location
router.post(
  '/',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = locationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid location data',
        });
        return;
      }

      const organizationId = req.user!.organizationId;

      const location = await prisma.location.create({
        data: {
          name: parsed.data.name,
          organizationId,
        },
        include: {
          _count: {
            select: { assets: true },
          },
        },
      });

      res.status(201).json(location);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        res.status(409).json({ message: 'A location with this name already exists' });
        return;
      }
      console.error('Error creating location:', error);
      res.status(500).json({ message: 'Failed to create location' });
    }
  }
);

// PUT /api/locations/:id - Rename a location
router.put(
  '/:id',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = locationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid location data',
        });
        return;
      }

      const { id } = req.params;
      const organizationId = req.user!.organizationId;

      const existing = await prisma.location.findFirst({
        where: { id, organizationId },
      });

      if (!existing) {
        res.status(404).json({ message: 'Location not found or unauthorized' });
        return;
      }

      const updated = await prisma.location.update({
        where: { id },
        data: { name: parsed.data.name },
        include: {
          _count: {
            select: { assets: true },
          },
        },
      });

      res.json(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        res.status(409).json({ message: 'A location with this name already exists' });
        return;
      }
      console.error('Error updating location:', error);
      res.status(500).json({ message: 'Failed to update location' });
    }
  }
);

// DELETE /api/locations/:id - Delete a location (assets remain with locationId = null)
router.delete(
  '/:id',
  requireRole(OrgRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const organizationId = req.user!.organizationId;

      const existing = await prisma.location.findFirst({
        where: { id, organizationId },
      });

      if (!existing) {
        res.status(404).json({ message: 'Location not found or unauthorized' });
        return;
      }

      await prisma.location.delete({ where: { id } });

      res.json({ message: 'Location deleted successfully' });
    } catch (error) {
      console.error('Error deleting location:', error);
      res.status(500).json({ message: 'Failed to delete location' });
    }
  }
);

export default router;