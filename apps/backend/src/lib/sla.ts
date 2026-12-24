import { WorkOrderPriority } from '@prisma/client';

export const SLA_HOURS_BY_PRIORITY: Record<WorkOrderPriority, number> = {
  [WorkOrderPriority.CRITICAL]: 4,
  [WorkOrderPriority.HIGH]: 12,
  [WorkOrderPriority.MEDIUM]: 48,
  [WorkOrderPriority.LOW]: 120,
};

export function computeSlaDueAt(
  priority: WorkOrderPriority,
  createdAt: Date = new Date(),
  expectedCompletionAt?: Date | null
): Date {
  if (expectedCompletionAt) {
    return expectedCompletionAt;
  }
  const hours = SLA_HOURS_BY_PRIORITY[priority] ?? 48;
  return new Date(createdAt.getTime() + hours * 60 * 60 * 1000);
}