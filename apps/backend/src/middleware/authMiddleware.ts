import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { GlobalRole, OrgRole } from '@prisma/client';
import { prisma } from '../lib/prisma';

const VALID_GLOBAL_ROLES = new Set<string>(Object.values(GlobalRole));
const VALID_ORG_ROLES = new Set<string>(Object.values(OrgRole));

function isGlobalRole(value: unknown): value is GlobalRole {
  return typeof value === 'string' && VALID_GLOBAL_ROLES.has(value);
}

function isOrgRole(value: unknown): value is OrgRole {
  return typeof value === 'string' && VALID_ORG_ROLES.has(value);
}

export const requireAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ message: 'Authentication required' });
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error('JWT_SECRET is not configured');
    res.status(500).json({ message: 'Server authentication misconfigured' });
    return;
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, secret) as {
      userId?: unknown;
      organizationId?: unknown;
      globalRole?: unknown;
      orgRole?: unknown;
    };

    if (
      typeof decoded.userId !== 'string' ||
      typeof decoded.organizationId !== 'string' ||
      !isOrgRole(decoded.orgRole)
    ) {
      res.status(401).json({ message: 'Invalid token payload' });
      return;
    }

    // Live membership check: ensures suspended users and updated roles apply immediately
    const membership = await prisma.organizationMember.findUnique({
      where: {
        userId_organizationId: {
          userId: decoded.userId,
          organizationId: decoded.organizationId,
        },
      },
      select: {
        role: true,
        isSuspended: true,
      },
    });

    if (!membership) {
      res.status(401).json({ message: 'Organization membership no longer exists' });
      return;
    }

    if (membership.isSuspended) {
      res.status(403).json({
        message: 'Your access to this organization has been suspended. Contact an administrator.',
      });
      return;
    }

    const globalRole: GlobalRole = isGlobalRole(decoded.globalRole)
      ? decoded.globalRole
      : GlobalRole.USER;

    req.user = {
      userId: decoded.userId,
      organizationId: decoded.organizationId,
      globalRole,
      orgRole: membership.role,
    };

    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired token' });
  }
};

export const requireRole = (...allowedRoles: OrgRole[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: 'Authentication required' });
      return;
    }

    if (!allowedRoles.includes(req.user.orgRole)) {
      res.status(403).json({
        message: 'Forbidden: insufficient permissions for this action',
      });
      return;
    }

    next();
  };
};