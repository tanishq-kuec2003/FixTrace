import { Worker } from 'bullmq';
import { prisma } from '../lib/prisma';
import { getRedisConnection } from '../lib/redis';
import {
  NOTIFICATION_QUEUE_NAME,
  NotificationJobPayload,
} from '../queues/notification.queue';

export function startNotificationWorker(): Worker<NotificationJobPayload> {
  const worker = new Worker<NotificationJobPayload>(
    NOTIFICATION_QUEUE_NAME,
    async (job) => {
      const { organizationId, userId, workOrderId, type, title, message } = job.data;

      await prisma.notification.create({
        data: {
          organizationId,
          userId,
          workOrderId: workOrderId ?? null,
          type,
          title,
          message,
        },
      });

      if (process.env.NODE_ENV !== 'production') {
        console.log(`[NOTIFY] -> User ${userId} | [${type}] ${title}`);
      }
    },
    {
      connection: getRedisConnection(),
      concurrency: 5,
    }
  );

  worker.on('failed', (job, err) => {
    console.error(`Notification job ${job?.id} failed:`, err.message);
  });

  return worker;
}