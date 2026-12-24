import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { AuditAction, OrgRole, Prisma, WorkOrderStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { recordAuditLog } from '../lib/audit';
import { normalizePhone } from '../lib/phone';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const router = Router();

const STAFF_ROLES = ['ADMIN', 'FACILITY_MANAGER', 'TECHNICIAN', 'VIEWER'] as const;
const MANAGER_CREATABLE_ROLES = new Set<OrgRole>([OrgRole.TECHNICIAN, OrgRole.VIEWER]);

const createMemberSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  email: z.string().trim().email('Valid email is required').transform((val) => val.toLowerCase()),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(STAFF_ROLES).default('TECHNICIAN'),
});

const updateMemberSchema = z.object({
  role: z.nativeEnum(OrgRole).optional(),
  isSuspended: z.boolean().optional(),
});

const resetMemberPasswordSchema = z.object({
  newPassword: z.string().min(6, 'Password must be at least 6 characters'),
});

const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(80).optional(),
  lastName: z.string().trim().max(80).optional(),
  phone: z.union([z.string(), z.null()]).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters'),
});

router.use(requireAuth);

// GET /api/users/me - Profile + active org + personal activity stats
router.get('/me', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.userId;
    const organizationId = req.user!.organizationId;

    const [user, assignedActiveCount, completedByMeCount, reportedByMeCount] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          phoneVerifiedAt: true,
          globalRole: true,
          organizationMembers: {
            include: {
              organization: true,
            },
          },
        },
      }),
      prisma.workOrder.count({
        where: {
          organizationId,
          assignedTechnicianId: userId,
          status: { in: [WorkOrderStatus.ASSIGNED, WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.ON_HOLD] },
        },
      }),
      prisma.workOrder.count({
        where: {
          organizationId,
          assignedTechnicianId: userId,
          status: { in: [WorkOrderStatus.RESOLVED, WorkOrderStatus.VERIFIED, WorkOrderStatus.CLOSED] },
        },
      }),
      prisma.workOrder.count({
        where: {
          organizationId,
          reporterId: userId,
        },
      }),
    ]);

    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    res.json({
      ...user,
      activeOrganizationId: organizationId,
      activeOrgRole: req.user!.orgRole,
      stats: {
        assignedActiveCount,
        completedByMeCount,
        reportedByMeCount,
      },
    });
  } catch (error) {
    console.error('Error fetching user profile:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// PATCH /api/users/me - Update own name (and phone for staff)
router.patch('/me', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid profile update data',
      });
      return;
    }

    const userId = req.user!.userId;
    const data = parsed.data;
    const updateData: Prisma.UserUpdateInput = {};

    if (data.firstName !== undefined) updateData.firstName = data.firstName;
    if (data.lastName !== undefined) updateData.lastName = data.lastName;

    if (data.phone !== undefined) {
      if (req.user!.orgRole === OrgRole.TENANT) {
        res.status(400).json({
          message: 'Tenants cannot change their verified mobile number here',
        });
        return;
      }
      if (data.phone === null || data.phone.trim() === '') {
        updateData.phone = null;
      } else {
        const normalized = normalizePhone(data.phone);
        if (!normalized) {
          res.status(400).json({
            message: 'Enter a valid 10-digit mobile number or E.164 format',
          });
          return;
        }
        updateData.phone = normalized;
      }
    }

    if (Object.keys(updateData).length === 0) {
      res.status(400).json({ message: 'No valid fields provided to update' });
      return;
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        phoneVerifiedAt: true,
        globalRole: true,
      },
    });

    res.json(updated);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      res.status(409).json({ message: 'That mobile number is already linked to another account' });
      return;
    }
    console.error('Error updating profile:', error);
    res.status(500).json({ message: 'Failed to update profile' });
  }
});

// POST /api/users/me/password - Change password for email/password staff accounts
router.post('/me/password', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid password change data',
      });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: { id: true, passwordHash: true },
    });

    if (!user || !user.passwordHash) {
      res.status(400).json({
        message: 'OTP-based accounts do not use passwords',
      });
      return;
    }

    const isMatch = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
    if (!isMatch) {
      res.status(401).json({ message: 'Current password is incorrect' });
      return;
    }

    const newHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    console.error('Error changing password:', error);
    res.status(500).json({ message: 'Failed to update password' });
  }
});

// GET /api/users/members - List organization members (supports optional ?role=)
router.get(
  '/members',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const organizationId = req.user!.organizationId;
      const where: Prisma.OrganizationMemberWhereInput = { organizationId };

      if (typeof req.query.role === 'string' && req.query.role !== 'ALL') {
        if (!Object.values(OrgRole).includes(req.query.role as OrgRole)) {
          res.status(400).json({ message: 'Invalid role filter' });
          return;
        }
        where.role = req.query.role as OrgRole;
      }

      const members = await prisma.organizationMember.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          role: true,
          isSuspended: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              phoneVerifiedAt: true,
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

// POST /api/users/members - ADMIN creates any staff role; FACILITY_MANAGER creates TECHNICIAN/VIEWER
router.post(
  '/members',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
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

      if (
        req.user!.orgRole === OrgRole.FACILITY_MANAGER &&
        !MANAGER_CREATABLE_ROLES.has(role as OrgRole)
      ) {
        res.status(403).json({
          message: 'Facility Managers can only create TECHNICIAN or VIEWER accounts',
        });
        return;
      }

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
            role: role as OrgRole,
          },
          select: {
            id: true,
            role: true,
            isSuspended: true,
            createdAt: true,
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                phoneVerifiedAt: true,
              },
            },
          },
        });
      });
      
      await recordAuditLog({
  organizationId,
  actorUserId: req.user!.userId,
  action: AuditAction.MEMBER_CREATED,
  entityType: 'MEMBER',
  entityId: membership.id,
  summary: `Created ${membership.role} account for ${email}`,
});

      res.status(201).json(membership);
    } catch (error) {
      console.error('Error creating organization member:', error);
      res.status(500).json({ message: 'Failed to add member' });
    }
  }
);

// POST /api/users/members/:memberId/reset-password - Reset a worker's login password
router.post(
  '/members/:memberId/reset-password',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = resetMemberPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid password',
        });
        return;
      }

      const { memberId } = req.params;
      const organizationId = req.user!.organizationId;

      const existingMember = await prisma.organizationMember.findFirst({
        where: { id: memberId, organizationId },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              passwordHash: true,
            },
          },
        },
      });

      if (!existingMember) {
        res.status(404).json({ message: 'Member not found or unauthorized' });
        return;
      }

      if (existingMember.userId === req.user!.userId) {
        res.status(400).json({ message: 'Use your Profile page to change your own password' });
        return;
      }

      if (existingMember.role === OrgRole.TENANT || !existingMember.user.passwordHash) {
        res.status(400).json({ message: 'OTP-only tenant accounts do not use passwords' });
        return;
      }

      if (
        req.user!.orgRole === OrgRole.FACILITY_MANAGER &&
        !MANAGER_CREATABLE_ROLES.has(existingMember.role)
      ) {
        res.status(403).json({
          message: 'Facility Managers can only reset passwords for TECHNICIAN or VIEWER accounts',
        });
        return;
      }

      const newHash = await bcrypt.hash(parsed.data.newPassword, 10);
      await prisma.user.update({
        where: { id: existingMember.userId },
        data: { passwordHash: newHash },
      });
      
      await recordAuditLog({
  organizationId,
  actorUserId: req.user!.userId,
  action: AuditAction.MEMBER_UPDATED,
  entityType: 'MEMBER',
  entityId: existingMember.id,
  summary: `Reset password for ${existingMember.user.email}`,
});

      res.json({ message: 'Worker password reset successfully' });
    } catch (error) {
      console.error('Error resetting member password:', error);
      res.status(500).json({ message: 'Failed to reset password' });
    }
  }
);

// PATCH /api/users/members/:memberId - Admin updates role or suspends/reactivates member
router.patch(
  '/members/:memberId',
  requireRole(OrgRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = updateMemberSchema.safeParse(req.body);
      if (!parsed.success || (parsed.data.role === undefined && parsed.data.isSuspended === undefined)) {
        res.status(400).json({ message: 'Provide role and/or isSuspended to update' });
        return;
      }

      const { memberId } = req.params;
      const { role, isSuspended } = parsed.data;
      const organizationId = req.user!.organizationId;

      const existingMember = await prisma.organizationMember.findFirst({
        where: { id: memberId, organizationId },
        include: { user: { select: { email: true, passwordHash: true } } },
      });

      if (!existingMember) {
        res.status(404).json({ message: 'Member not found or unauthorized' });
        return;
      }

      if (existingMember.userId === req.user!.userId && isSuspended === true) {
        res.status(400).json({ message: 'You cannot suspend your own account' });
        return;
      }

      // Prevent promoting an OTP-only tenant (no email/password) to a staff login role
      if (role && role !== OrgRole.TENANT && !existingMember.user.passwordHash) {
        res.status(400).json({
          message: 'OTP-only tenant accounts cannot be converted to staff roles without email and password',
        });
        return;
      }

      const losingActiveAdmin =
        existingMember.role === OrgRole.ADMIN &&
        !existingMember.isSuspended &&
        ((role !== undefined && role !== OrgRole.ADMIN) || isSuspended === true);

      if (losingActiveAdmin) {
        const activeAdminCount = await prisma.organizationMember.count({
          where: { organizationId, role: OrgRole.ADMIN, isSuspended: false },
        });
        if (activeAdminCount <= 1) {
          res.status(400).json({ message: 'Cannot demote or suspend the last active Admin' });
          return;
        }
      }

      const updatedMember = await prisma.organizationMember.update({
        where: { id: memberId },
        data: {
          ...(role !== undefined ? { role } : {}),
          ...(isSuspended !== undefined ? { isSuspended } : {}),
        },
        select: {
          id: true,
          role: true,
          isSuspended: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              phoneVerifiedAt: true,
            },
          },
        },
      });

      await recordAuditLog({
  organizationId,
  actorUserId: req.user!.userId,
  action: AuditAction.MEMBER_UPDATED,
  entityType: 'MEMBER',
  entityId: updatedMember.id,
  summary: `Updated member ${updatedMember.user.email || updatedMember.user.phone || updatedMember.id} (role: ${updatedMember.role}, suspended: ${updatedMember.isSuspended})`,
});

      res.json(updatedMember);
    } catch (error) {
      console.error('Error updating organization member:', error);
      res.status(500).json({ message: 'Failed to update member' });
    }
  }
);

// DELETE /api/users/members/:memberId - Admin removes a member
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

      if (existingMember.role === OrgRole.ADMIN && !existingMember.isSuspended) {
        const activeAdminCount = await prisma.organizationMember.count({
          where: { organizationId, role: OrgRole.ADMIN, isSuspended: false },
        });
        if (activeAdminCount <= 1) {
          res.status(400).json({ message: 'Cannot remove the last active Admin' });
          return;
        }
      }

      await prisma.organizationMember.delete({ where: { id: memberId } });

      await recordAuditLog({
  organizationId,
  actorUserId: req.user!.userId,
  action: AuditAction.MEMBER_REMOVED,
  entityType: 'MEMBER',
  entityId: memberId,
  summary: `Removed organization member (${existingMember.role})`,
});

      res.json({ message: 'Member removed from organization' });
    } catch (error) {
      console.error('Error removing organization member:', error);
      res.status(500).json({ message: 'Failed to remove member' });
    }
  }
);

export default router;