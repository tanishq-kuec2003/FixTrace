import { Router, Request, Response } from 'express';
import { OrgRole, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const router = Router();

const departmentSchema = z.object({
  name: z.string().trim().min(1, 'Department name is required').max(100, 'Department name is too long'),
});

router.use(requireAuth);

// GET /api/departments - List all departments for the organization (staff only)
router.get(
  '/',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER, OrgRole.TECHNICIAN, OrgRole.VIEWER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const organizationId = req.user!.organizationId;

      const departments = await prisma.department.findMany({
        where: { organizationId },
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: { assets: true },
          },
        },
      });

      res.json(departments);
    } catch (error) {
      console.error('Error fetching departments:', error);
      res.status(500).json({ message: 'Failed to fetch departments' });
    }
  }
);

// POST /api/departments - Create a new department
router.post(
  '/',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = departmentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid department data',
        });
        return;
      }

      const organizationId = req.user!.organizationId;

      const department = await prisma.department.create({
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

      res.status(201).json(department);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        res.status(409).json({ message: 'A department with this name already exists' });
        return;
      }
      console.error('Error creating department:', error);
      res.status(500).json({ message: 'Failed to create department' });
    }
  }
);

// PUT /api/departments/:id - Rename a department
router.put(
  '/:id',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = departmentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid department data',
        });
        return;
      }

      const { id } = req.params;
      const organizationId = req.user!.organizationId;

      const existing = await prisma.department.findFirst({
        where: { id, organizationId },
      });

      if (!existing) {
        res.status(404).json({ message: 'Department not found or unauthorized' });
        return;
      }

      const updated = await prisma.department.update({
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
        res.status(409).json({ message: 'A department with this name already exists' });
        return;
      }
      console.error('Error updating department:', error);
      res.status(500).json({ message: 'Failed to update department' });
    }
  }
);

// DELETE /api/departments/:id - Delete a department (assets remain with departmentId = null)
router.delete(
  '/:id',
  requireRole(OrgRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const organizationId = req.user!.organizationId;

      const existing = await prisma.department.findFirst({
        where: { id, organizationId },
      });

      if (!existing) {
        res.status(404).json({ message: 'Department not found or unauthorized' });
        return;
      }

      await prisma.department.delete({ where: { id } });

      res.json({ message: 'Department deleted successfully' });
    } catch (error) {
      console.error('Error deleting department:', error);
      res.status(500).json({ message: 'Failed to delete department' });
    }
  }
);

export default router;