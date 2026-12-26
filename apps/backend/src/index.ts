import { env } from './lib/env';
import { prisma } from './lib/prisma';
import { createApp } from './app';
import { notificationQueue } from './queues/notification.queue';
import { slaQueue } from './queues/sla.queue';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`FixTrace Backend running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal: string) {
  console.log(`Shutting down API server (${signal})...`);
  server.close(async () => {
    await Promise.allSettled([
      notificationQueue.close(),
      slaQueue.close(),
      prisma.$disconnect(),
    ]);
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));