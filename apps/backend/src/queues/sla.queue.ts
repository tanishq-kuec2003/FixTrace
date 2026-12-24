import { Queue } from 'bullmq';
import { getRedisConnection } from '../lib/redis';

export const SLA_QUEUE_NAME = 'fixtrace-sla-monitor';

export interface SlaCheckJobPayload {
  workOrderId: string;
  organizationId: string;
}

export const slaQueue = new Queue<SlaCheckJobPayload>(SLA_QUEUE_NAME, {
  connection: getRedisConnection(),
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: 500,
    removeOnFail: 1000,
  },
});

export async function scheduleSlaCheck(
  workOrderId: string,
  organizationId: string,
  slaDueAt: Date
): Promise<void> {
  try {
    const jobId = `sla-${workOrderId}`;
    const existing = await slaQueue.getJob(jobId);
    if (existing) {
      await existing.remove();
    }

    const delay = Math.max(0, slaDueAt.getTime() - Date.now());
    await slaQueue.add(
      'CHECK_SLA',
      { workOrderId, organizationId },
      { jobId, delay }
    );
  } catch (error) {
    console.error('Failed to schedule SLA check:', error);
  }
}

export async function cancelSlaCheck(workOrderId: string): Promise<void> {
  try {
    const existing = await slaQueue.getJob(`sla-${workOrderId}`);
    if (existing) {
      await existing.remove();
    }
  } catch (error) {
    console.error('Failed to cancel SLA check:', error);
  }
}