import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';

const router = Router();

// GET /api/public/assets/qr/:qrCodeId - Safe public label info for QR scans before login
router.get('/assets/qr/:qrCodeId', async (req: Request, res: Response): Promise<void> => {
  try {
    const { qrCodeId } = req.params;

    const asset = await prisma.asset.findUnique({
      where: { qrCodeId },
      select: {
        qrCodeId: true,
        name: true,
        category: true,
        status: true,
        organization: { select: { name: true } },
        location: { select: { name: true } },
        department: { select: { name: true } },
      },
    });

    if (!asset) {
      res.status(404).json({ message: 'No equipment found for this QR code' });
      return;
    }

    res.json({
      qrCodeId: asset.qrCodeId,
      name: asset.name,
      category: asset.category,
      status: asset.status,
      organizationName: asset.organization.name,
      locationName: asset.location?.name ?? null,
      departmentName: asset.department?.name ?? null,
    });
  } catch (error) {
    console.error('Error fetching public QR asset:', error);
    res.status(500).json({ message: 'Failed to load equipment details' });
  }
});

export default router;