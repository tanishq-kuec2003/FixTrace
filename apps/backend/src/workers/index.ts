import dotenv from 'dotenv';
import { prisma } from '../lib/prisma';
import { startNotificationWorker } from './notification.worker';
import { startSlaWorker } from './sla.worker';

dotenv.config();

const notificationWorker = startNotificationWorker();
const slaWorker = startSlaWorker();

console.log('FixTrace BullMQ workers running (notifications + SLA monitor)');

async function shutdown(signal: string) {
  console.log(`Shutting down workers (${signal})...`);
  await Promise.all([notificationWorker.close(), slaWorker.close()]);
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));