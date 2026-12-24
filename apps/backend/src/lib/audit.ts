import { AuditAction, Prisma } from '@prisma/client';
import { prisma } from './prisma';

export interface AuditEntryInput {
  organizationId: string;
  actorUserId?: string | null;
  action: AuditAction;
  entityType: 'AUTH' | 'MEMBER' | 'ASSET' | 'WORK_ORDER';
  entityId?: string | null;
  summary: string;
  metadata?: Prisma.InputJsonValue;
}

export async function recordAuditLog(entry: AuditEntryInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: entry.organizationId,
        actorUserId: entry.actorUserId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        summary: entry.summary,
        ...(entry.metadata !== undefined ? { metadata: entry.metadata } : {}),
      },
    });
  } catch (error) {
    console.error('Failed to record audit log:', error);
  }
}