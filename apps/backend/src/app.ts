import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './lib/env';
import { prisma } from './lib/prisma';
import { createRateLimiter } from './middleware/rateLimit';
import { notificationQueue } from './queues/notification.queue';
import authRoutes from './routes/auth.routes';
import userRoutes from './routes/users.routes';
import assetRoutes from './routes/assets.routes';
import maintenanceRoutes from './routes/maintenance.routes';
import locationRoutes from './routes/locations.routes';
import departmentRoutes from './routes/departments.routes';
import workOrderRoutes from './routes/workOrders.routes';
import publicRoutes from './routes/public.routes';
import notificationRoutes from './routes/notifications.routes';
import auditLogRoutes from './routes/auditLogs.routes';
import analyticsRoutes from './routes/analytics.routes';
import intelligenceRoutes from './routes/intelligence.routes';

async function checkRedisHealth(timeoutMs = 2000): Promise<'up' | 'down'> {
  try {
    const client = await notificationQueue.client;
    const result = await Promise.race([
      client.ping(),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('Redis ping timeout')), timeoutMs)
      ),
    ]);
    return result === 'PONG' ? 'up' : 'down';
  } catch {
    return 'down';
  }
}

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.corsOriginList.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('CORS origin not allowed'));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
      if (env.NODE_ENV !== 'test') {
        const ms = Date.now() - start;
        console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`);
      }
    });
    next();
  });

  const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: 'Too many authentication attempts. Please wait before trying again.',
  });

  const publicRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 60,
    message: 'Too many QR lookup requests. Please slow down.',
  });

  app.use('/api/public', publicRateLimiter, publicRoutes);
  app.use('/api/auth', authRateLimiter, authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/assets', assetRoutes);
  app.use('/api/maintenance', maintenanceRoutes);
  app.use('/api/locations', locationRoutes);
  app.use('/api/departments', departmentRoutes);
  app.use('/api/work-orders', workOrderRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/audit-logs', auditLogRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/intelligence', intelligenceRoutes);

  app.get('/api/health', async (_req: Request, res: Response) => {
    let database: 'up' | 'down' = 'up';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }

    const redis = await checkRedisHealth();
    const healthy = database === 'up' && redis === 'up';

    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      uptimeSeconds: Math.floor(process.uptime()),
      services: { database, redis },
      timestamp: new Date().toISOString(),
    });
  });

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ message: 'Route not found' });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err.message === 'CORS origin not allowed') {
      res.status(403).json({ message: 'Origin not allowed by CORS policy' });
      return;
    }

    console.error('Unhandled API error:', err);
    res.status(500).json({
      message: env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    });
  });

  return app;
}