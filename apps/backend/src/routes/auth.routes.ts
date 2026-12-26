import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { AuditAction, OrgRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { recordAuditLog } from '../lib/audit';
import { normalizePhone } from '../lib/phone';
import { sendOtpSms } from '../lib/smsProvider';

const router = Router();

const OTP_EXPIRY_MINUTES = 5;
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;

const registerSchema = z.object({
  organizationName: z.string().trim().min(2, 'Organization name must be at least 2 characters'),
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  email: z.string().trim().email('Valid email is required').transform((val) => val.toLowerCase()),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').transform((val) => val.toLowerCase()),
  password: z.string().min(1, 'Password is required'),
});

const otpRequestSchema = z.object({
  phone: z.string().trim().min(7, 'Valid mobile number is required'),
});

const otpVerifySchema = z.object({
  phone: z.string().trim().min(7, 'Valid mobile number is required'),
  code: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  qrCodeId: z.string().trim().min(1).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().max(80).optional(),
});

// POST /api/auth/register (New Organization + Admin)
router.post('/register', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid registration data',
        errors: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { organizationName, firstName, lastName, email, password } = parsed.data;

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      res.status(400).json({ message: 'Email already in use' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const result = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: { name: organizationName },
      });

      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          firstName,
          lastName,
          globalRole: 'USER',
        },
      });

      const member = await tx.organizationMember.create({
        data: {
          userId: user.id,
          organizationId: org.id,
          role: OrgRole.ADMIN,
        },
      });

      return { org, user, member };
    });

    res.status(201).json({
      message: 'Organization and Admin account created successfully',
      organizationId: result.org.id,
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// POST /api/auth/login (Staff: ADMIN, FACILITY_MANAGER, TECHNICIAN, VIEWER)
router.post('/login', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid login credentials',
      });
      return;
    }

    const { email, password } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { email },
      include: { organizationMembers: true },
    });

    if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      res.status(401).json({ message: 'Invalid credentials' });
      return;
    }

    const primaryMembership = user.organizationMembers.find((m) => !m.isSuspended);
    if (!primaryMembership) {
      const hasAny = user.organizationMembers.length > 0;
      res.status(403).json({
        message: hasAny
          ? 'Your account has been suspended by an administrator'
          : 'Account is not assigned to any organization',
      });
      return;
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      console.error('JWT_SECRET is not configured');
      res.status(500).json({ message: 'Server authentication misconfigured' });
      return;
    }

    const token = jwt.sign(
      {
        userId: user.id,
        organizationId: primaryMembership.organizationId,
        globalRole: user.globalRole,
        orgRole: primaryMembership.role,
      },
      secret,
      { expiresIn: '24h' }
    );

    await recordAuditLog({
  organizationId: primaryMembership.organizationId,
  actorUserId: user.id,
  action: AuditAction.AUTH_LOGIN,
  entityType: 'AUTH',
  entityId: user.id,
  summary: `Staff sign-in (${primaryMembership.role}): ${user.email}`,
});
    res.json({
      token,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        organizationId: primaryMembership.organizationId,
        globalRole: user.globalRole,
        orgRole: primaryMembership.role,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// POST /api/auth/otp/request (Tenant mobile OTP step 1)
router.post('/otp/request', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = otpRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Valid mobile number is required',
      });
      return;
    }

    const phone = normalizePhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({
        message: 'Enter a valid 10-digit mobile number or E.164 format (e.g., +919876543210)',
      });
      return;
    }

    const latestChallenge = await prisma.otpChallenge.findFirst({
      where: { phone, purpose: 'TENANT_LOGIN' },
      orderBy: { createdAt: 'desc' },
    });

    if (latestChallenge) {
      const elapsedSeconds = (Date.now() - latestChallenge.createdAt.getTime()) / 1000;
      if (elapsedSeconds < OTP_RESEND_COOLDOWN_SECONDS) {
        const retryAfter = Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - elapsedSeconds);
        res.status(429).json({
          message: `Please wait ${retryAfter}s before requesting another OTP`,
          retryAfter,
        });
        return;
      }
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = await bcrypt.hash(code, 10);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    await prisma.otpChallenge.create({
      data: {
        phone,
        codeHash,
        purpose: 'TENANT_LOGIN',
        expiresAt,
      },
    });

    await sendOtpSms(phone, code);

    res.status(200).json({
      message: 'OTP sent to your mobile number',
      phone,
      expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
    });
  } catch (error) {
    console.error('OTP request error:', error);
    res.status(500).json({ message: 'Failed to send OTP' });
  }
});

// POST /api/auth/otp/verify (Tenant mobile OTP step 2)
router.post('/otp/verify', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = otpVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid OTP verification data',
      });
      return;
    }

    const phone = normalizePhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ message: 'Invalid mobile number format' });
      return;
    }

    const { code, qrCodeId, firstName, lastName } = parsed.data;

    const challenge = await prisma.otpChallenge.findFirst({
      where: {
        phone,
        purpose: 'TENANT_LOGIN',
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!challenge || challenge.expiresAt < new Date()) {
      res.status(401).json({ message: 'OTP expired or not found. Please request a new code.' });
      return;
    }

    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      res.status(429).json({ message: 'Too many invalid attempts. Please request a new OTP.' });
      return;
    }

    const isMatch = await bcrypt.compare(code, challenge.codeHash);
    if (!isMatch) {
      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      const remaining = OTP_MAX_ATTEMPTS - (challenge.attempts + 1);
      res.status(401).json({
        message:
          remaining > 0
            ? `Invalid OTP. ${remaining} attempt(s) remaining.`
            : 'Too many invalid attempts. Please request a new OTP.',
      });
      return;
    }

    // Consume OTP before issuing session (single-use)
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date() },
    });

    // If scanning an asset QR code, resolve its organization
    let qrAsset: { id: string; organizationId: string } | null = null;
    if (qrCodeId) {
      qrAsset = await prisma.asset.findUnique({
        where: { qrCodeId },
        select: { id: true, organizationId: true },
      });
      if (!qrAsset) {
        res.status(404).json({ message: 'Asset QR code not found' });
        return;
      }
    }

    const existingUser = await prisma.user.findUnique({
      where: { phone },
      include: { organizationMembers: true },
    });

    if (!existingUser && !qrAsset) {
      res.status(400).json({
        message: 'No tenant account found for this number. Scan an equipment QR code first to register.',
      });
      return;
    }

    if (existingUser) {
      const targetMembership = qrAsset
        ? existingUser.organizationMembers.find(
            (m) => m.organizationId === qrAsset!.organizationId
          )
        : existingUser.organizationMembers.find((m) => m.role === OrgRole.TENANT);

      if (
        (qrAsset && targetMembership && targetMembership.role !== OrgRole.TENANT) ||
        (!qrAsset && !targetMembership)
      ) {
        res.status(403).json({
          message: 'Staff accounts must sign in using the Staff (Email & Password) tab.',
        });
        return;
      }
    }

    let needsProfile = false;

    const { user, membership } = await prisma.$transaction(async (tx) => {
      let currentUser = existingUser;

      if (!currentUser) {
        needsProfile = !firstName;
        currentUser = await tx.user.create({
          data: {
            phone,
            phoneVerifiedAt: new Date(),
            firstName: firstName || 'Tenant',
            lastName: lastName || '',
            globalRole: 'USER',
          },
          include: { organizationMembers: true },
        });
      } else {
        const updated = await tx.user.update({
          where: { id: currentUser.id },
          data: {
            phoneVerifiedAt: new Date(),
            ...(firstName && currentUser.firstName === 'Tenant'
              ? { firstName, lastName: lastName ?? currentUser.lastName }
              : {}),
          },
          include: { organizationMembers: true },
        });
        currentUser = updated;
        needsProfile = updated.firstName === 'Tenant' && !firstName;
      }

      let activeMembership = qrAsset
        ? currentUser.organizationMembers.find(
            (m) => m.organizationId === qrAsset!.organizationId
          )
        : currentUser.organizationMembers.find((m) => m.role === OrgRole.TENANT);

      // First scan on a new organization creates a TENANT membership (never downgrades staff)
      if (!activeMembership && qrAsset) {
        activeMembership = await tx.organizationMember.create({
          data: {
            userId: currentUser.id,
            organizationId: qrAsset.organizationId,
            role: OrgRole.TENANT,
          },
        });
      }

      return { user: currentUser, membership: activeMembership };
    });

    if (!membership) {
      res.status(403).json({ message: 'Account is not linked to any organization' });
      return;
    }

    if (membership.isSuspended) {
      res.status(403).json({
        message: 'Your access to this organization has been suspended by an administrator.',
      });
      return;
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      console.error('JWT_SECRET is not configured');
      res.status(500).json({ message: 'Server authentication misconfigured' });
      return;
    }

    const token = jwt.sign(
      {
        userId: user.id,
        organizationId: membership.organizationId,
        globalRole: user.globalRole,
        orgRole: membership.role,
      },
      secret,
      { expiresIn: '24h' }
    );

    await recordAuditLog({
  organizationId: membership.organizationId,
  actorUserId: user.id,
  action: AuditAction.AUTH_OTP_LOGIN,
  entityType: 'AUTH',
  entityId: user.id,
  summary: `OTP sign-in (${membership.role}): ${user.phone}`,
});

    res.json({
      token,
      needsProfile,
      assetId: qrAsset?.id ?? null,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        organizationId: membership.organizationId,
        globalRole: user.globalRole,
        orgRole: membership.role,
      },
    });
  } catch (error) {
    console.error('OTP verify error:', error);
    res.status(500).json({ message: 'OTP verification failed' });
  }
});

export default router;