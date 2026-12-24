import { Router, Request, Response } from 'express';
import { AuditAction, OrgRole, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const router = Router();

const VALID_ACTIONS = new Set<string>(Object.values(AuditAction));
const VALID_ENTITY_TYPES = new Set<string>(['AUTH', 'MEMBER', 'ASSET', 'WORK_ORDER']);

router.use(requireAuth);
router.use(requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER));

// GET /api/audit-logs - List & filter organization audit logs
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const organizationId = req.user!.organizationId;
    const where: Prisma.AuditLogWhereInput = { organizationId };

    if (typeof req.query.action === 'string' && req.query.action !== 'ALL') {
      if (!VALID_ACTIONS.has(req.query.action)) {
        res.status(400).json({ message: 'Invalid audit action filter' });
        return;
      }
      where.action = req.query.action as AuditAction;
    }

    if (typeof req.query.entityType === 'string' && req.query.entityType !== 'ALL') {
      if (!VALID_ENTITY_TYPES.has(req.query.entityType)) {
        res.status(400).json({ message: 'Invalid entityType filter' });
        return;
      }
      where.entityType = req.query.entityType;
    }

    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      where.summary = { contains: req.query.search.trim(), mode: 'insensitive' };
    }

    const rawLimit = Number(req.query.limit);
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 200) : 50;

    const logs = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        actorUser: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
          },
        },
      },
    });

    res.json(logs);
  } catch (error) {
    console.error('Error fetching audit logs:', error);
    res.status(500).json({ message: 'Failed to fetch audit logs' });
  }
});

export default router;