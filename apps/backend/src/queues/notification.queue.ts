import { Queue } from 'bullmq';
import { NotificationType } from '@prisma/client';
import { getRedisConnection } from '../lib/redis';

export const NOTIFICATION_QUEUE_NAME = 'fixtrace-notifications';

export interface NotificationJobPayload {
  organizationId: string;
  userId: string;
  workOrderId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
}

export const notificationQueue = new Queue<NotificationJobPayload>(
  NOTIFICATION_QUEUE_NAME,
  {
    connection: getRedisConnection(),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 500,
      removeOnFail: 1000,
    },
  }
);

export async function enqueueNotifications(
  payloads: NotificationJobPayload[]
): Promise<void> {
  if (payloads.length === 0) return;

  try {
    await notificationQueue.addBulk(
      payloads.map((data) => ({
        name: data.type,
        data,
      }))
    );
  } catch (error) {
    console.error('Failed to enqueue notifications:', error);
  }
}