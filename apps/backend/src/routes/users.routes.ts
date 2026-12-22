import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { OrgRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const router = Router();

const createMemberSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  email: z.string().trim().email('Valid email is required').transform((val) => val.toLowerCase()),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.nativeEnum(OrgRole).default(OrgRole.VIEWER),
});

const updateMemberRoleSchema = z.object({
  role: z.nativeEnum(OrgRole),
});

router.use(requireAuth);

// GET /api/users/me - Current authenticated user profile
router.get('/me', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.userId;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        globalRole: true,
        organizationMembers: {
          include: {
            organization: true,
          },
        },
      },
    });

    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    res.json({
      ...user,
      activeOrganizationId: req.user!.organizationId,
      activeOrgRole: req.user!.orgRole,
    });
  } catch (error) {
    console.error('Error fetching user profile:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// GET /api/users/members - List members in the current organization
router.get(
  '/members',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const organizationId = req.user!.organizationId;

      const members = await prisma.organizationMember.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          role: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      });

      res.json(members);
    } catch (error) {
      console.error('Error fetching organization members:', error);
      res.status(500).json({ message: 'Failed to fetch organization members' });
    }
  }
);

// POST /api/users/members - Admin adds a new member to their organization
router.post(
  '/members',
  requireRole(OrgRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = createMemberSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid member data',
          errors: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const { firstName, lastName, email, password, role } = parsed.data;
      const organizationId = req.user!.organizationId;

      const existingUser = await prisma.user.findUnique({ where: { email } });
      if (existingUser) {
        res.status(400).json({ message: 'Email already in use' });
        return;
      }

      const passwordHash = await bcrypt.hash(password, 10);

      const membership = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            firstName,
            lastName,
            globalRole: 'USER',
          },
        });

        return tx.organizationMember.create({
          data: {
            userId: user.id,
            organizationId,
            role,
          },
          select: {
            id: true,
            role: true,
            createdAt: true,
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        });
      });

      res.status(201).json(membership);
    } catch (error) {
      console.error('Error creating organization member:', error);
      res.status(500).json({ message: 'Failed to add member' });
    }
  }
);

// PATCH /api/users/members/:memberId - Admin updates a member's role
router.patch(
  '/members/:memberId',
  requireRole(OrgRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = updateMemberRoleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: `Invalid role. Allowed values: ${Object.values(OrgRole).join(', ')}`,
        });
        return;
      }

      const { memberId } = req.params;
      const { role } = parsed.data;
      const organizationId = req.user!.organizationId;

      const existingMember = await prisma.organizationMember.findFirst({
        where: { id: memberId, organizationId },
      });

      if (!existingMember) {
        res.status(404).json({ message: 'Member not found or unauthorized' });
        return;
      }

      // Prevent demoting the organization's last remaining ADMIN
      if (existingMember.role === OrgRole.ADMIN && role !== OrgRole.ADMIN) {
        const adminCount = await prisma.organizationMember.count({
          where: { organizationId, role: OrgRole.ADMIN },
        });
        if (adminCount <= 1) {
          res.status(400).json({ message: 'Cannot demote the last remaining Admin' });
          return;
        }
      }

      const updatedMember = await prisma.organizationMember.update({
        where: { id: memberId },
        data: { role },
        select: {
          id: true,
          role: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      });

      res.json(updatedMember);
    } catch (error) {
      console.error('Error updating member role:', error);
      res.status(500).json({ message: 'Failed to update member role' });
    }
  }
);

// DELETE /api/users/members/:memberId - Admin removes a member from the organization
router.delete(
  '/members/:memberId',
  requireRole(OrgRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { memberId } = req.params;
      const organizationId = req.user!.organizationId;

      const existingMember = await prisma.organizationMember.findFirst({
        where: { id: memberId, organizationId },
      });

      if (!existingMember) {
        res.status(404).json({ message: 'Member not found or unauthorized' });
        return;
      }

      if (existingMember.userId === req.user!.userId) {
        res.status(400).json({ message: 'You cannot remove your own account' });
        return;
      }

      if (existingMember.role === OrgRole.ADMIN) {
        const adminCount = await prisma.organizationMember.count({
          where: { organizationId, role: OrgRole.ADMIN },
        });
        if (adminCount <= 1) {
          res.status(400).json({ message: 'Cannot remove the last remaining Admin' });
          return;
        }
      }

      await prisma.organizationMember.delete({
        where: { id: memberId },
      });

      res.json({ message: 'Member removed from organization' });
    } catch (error) {
      console.error('Error removing organization member:', error);
      res.status(500).json({ message: 'Failed to remove member' });
    }
  }
);

export default router;