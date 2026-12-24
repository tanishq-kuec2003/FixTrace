import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/authMiddleware';

const router = Router();

router.use(requireAuth);

// GET /api/notifications - List current user's notifications + unread count
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.userId;
    const organizationId = req.user!.organizationId;
    const unreadOnly = req.query.unreadOnly === 'true';

    const rawLimit = Number(req.query.limit);
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 100) : 30;

    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: {
          organizationId,
          userId,
          ...(unreadOnly ? { isRead: false } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        include: {
          workOrder: {
            select: {
              id: true,
              title: true,
              status: true,
              priority: true,
            },
          },
        },
      }),
      prisma.notification.count({
        where: {
          organizationId,
          userId,
          isRead: false,
        },
      }),
    ]);

    res.json({ items, unreadCount });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ message: 'Failed to fetch notifications' });
  }
});

// PATCH /api/notifications/read-all - Mark all unread notifications as read
router.patch('/read-all', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.userId;
    const organizationId = req.user!.organizationId;

    const result = await prisma.notification.updateMany({
      where: {
        organizationId,
        userId,
        isRead: false,
      },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });

    res.json({ updatedCount: result.count });
  } catch (error) {
    console.error('Error marking all notifications as read:', error);
    res.status(500).json({ message: 'Failed to mark notifications as read' });
  }
});

// PATCH /api/notifications/:id/read - Mark one notification as read
router.patch('/:id/read', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const organizationId = req.user!.organizationId;

    const existing = await prisma.notification.findFirst({
      where: { id, userId, organizationId },
    });

    if (!existing) {
      res.status(404).json({ message: 'Notification not found' });
      return;
    }

    const updated = await prisma.notification.update({
      where: { id },
      data: {
        isRead: true,
        readAt: existing.readAt ?? new Date(),
      },
    });

    res.json(updated);
  } catch (error) {
    console.error('Error marking notification as read:', error);
    res.status(500).json({ message: 'Failed to update notification' });
  }
});

export default router;