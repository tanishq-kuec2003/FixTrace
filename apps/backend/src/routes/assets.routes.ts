import { Router, Request, Response } from 'express';
import { AssetEventType, AssetStatus, AuditAction, OrgRole, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { recordAuditLog } from '../lib/audit';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const router = Router();

const VALID_ASSET_STATUSES = new Set<string>(Object.values(AssetStatus));

const STAFF_ROLES: OrgRole[] = [
  OrgRole.ADMIN,
  OrgRole.FACILITY_MANAGER,
  OrgRole.TECHNICIAN,
  OrgRole.VIEWER,
];

const WORKER_ALLOWED_ASSET_STATUSES = [
  AssetStatus.OPERATIONAL,
  AssetStatus.DEGRADED,
  AssetStatus.DOWN,
  AssetStatus.MAINTENANCE,
] as const;

const optionalNullableString = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  });

const optionalNullableDate = z
  .union([z.string(), z.null()])
  .optional()
  .refine(
    (val) => {
      if (val === undefined || val === null || val.trim() === '') return true;
      return !Number.isNaN(new Date(val).getTime());
    },
    { message: 'Invalid date format' }
  )
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val.trim() === '') return null;
    return new Date(val);
  });

const createAssetSchema = z.object({
  name: z.string().trim().min(1, 'Asset name is required'),
  category: z.string().trim().min(1, 'Asset category is required'),
  status: z.nativeEnum(AssetStatus).optional().default(AssetStatus.OPERATIONAL),
  serialNumber: optionalNullableString,
  manufacturer: optionalNullableString,
  modelNumber: optionalNullableString,
  purchaseDate: optionalNullableDate,
  warrantyExpiry: optionalNullableDate,
  locationId: optionalNullableString,
  departmentId: optionalNullableString,
});

const updateAssetSchema = z.object({
  name: z.string().trim().min(1, 'Asset name must be a non-empty string').optional(),
  category: z.string().trim().min(1, 'Asset category must be a non-empty string').optional(),
  status: z.nativeEnum(AssetStatus).optional(),
  serialNumber: optionalNullableString,
  manufacturer: optionalNullableString,
  modelNumber: optionalNullableString,
  purchaseDate: optionalNullableDate,
  warrantyExpiry: optionalNullableDate,
  locationId: optionalNullableString,
  departmentId: optionalNullableString,
});

const fieldUpdateSchema = z.object({
  status: z.enum(WORKER_ALLOWED_ASSET_STATUSES).optional(),
  locationId: optionalNullableString,
  inspectionNote: optionalNullableString,
});

const assetRelationsInclude = {
  location: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
};

const assetDetailInclude = {
  ...assetRelationsInclude,
  history: {
    orderBy: { timestamp: 'desc' as const },
    take: 50,
  },
};

router.use(requireAuth);

// POST /api/assets - Create a new piece of equipment + initial REGISTRATION history
router.post(
  '/',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = createAssetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid asset data',
          errors: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const organizationId = req.user!.organizationId;
      const data = parsed.data;

      // Verify tenant ownership of locationId and departmentId
      let locationName: string | null = null;
      if (data.locationId) {
        const location = await prisma.location.findFirst({
          where: { id: data.locationId, organizationId },
        });
        if (!location) {
          res.status(400).json({ message: 'Selected location does not exist in your organization' });
          return;
        }
        locationName = location.name;
      }

      if (data.departmentId) {
        const department = await prisma.department.findFirst({
          where: { id: data.departmentId, organizationId },
        });
        if (!department) {
          res.status(400).json({ message: 'Selected department does not exist in your organization' });
          return;
        }
      }

      const asset = await prisma.$transaction(async (tx) => {
        const created = await tx.asset.create({
          data: {
            name: data.name,
            category: data.category,
            status: data.status,
            serialNumber: data.serialNumber ?? null,
            manufacturer: data.manufacturer ?? null,
            modelNumber: data.modelNumber ?? null,
            purchaseDate: data.purchaseDate ?? null,
            warrantyExpiry: data.warrantyExpiry ?? null,
            locationId: data.locationId ?? null,
            departmentId: data.departmentId ?? null,
            organizationId,
          },
          include: assetRelationsInclude,
        });

        await tx.assetHistory.create({
          data: {
            assetId: created.id,
            eventType: AssetEventType.REGISTRATION,
            description: locationName
              ? `Asset registered and assigned to ${locationName}`
              : 'Asset registered in FixTrace',
            metadata: {
              status: created.status,
              category: created.category,
              locationId: created.locationId,
              departmentId: created.departmentId,
              createdByUserId: req.user!.userId,
            },
          },
        });

        return created;
      });

      await recordAuditLog({
  organizationId,
  actorUserId: req.user!.userId,
  action: AuditAction.ASSET_CREATED,
  entityType: 'ASSET',
  entityId: asset.id,
  summary: `Registered asset "${asset.name}" (${asset.category})`,
});

      res.status(201).json(asset);
    } catch (error) {
      console.error('Error creating asset:', error);
      res.status(500).json({ message: 'Failed to create asset' });
    }
  }
);

// GET /api/assets - List equipment with optional query filters (staff only)
router.get('/', requireRole(...STAFF_ROLES), async (req: Request, res: Response): Promise<void> => {
  try {
    const organizationId = req.user!.organizationId;
    const where: Prisma.AssetWhereInput = { organizationId };

    if (typeof req.query.status === 'string' && req.query.status !== 'ALL') {
      if (!VALID_ASSET_STATUSES.has(req.query.status)) {
        res.status(400).json({
          message: `Invalid status filter. Allowed values: ${Array.from(VALID_ASSET_STATUSES).join(', ')}`,
        });
        return;
      }
      where.status = req.query.status as AssetStatus;
    }

    if (typeof req.query.locationId === 'string' && req.query.locationId.trim()) {
      where.locationId = req.query.locationId.trim();
    }

    if (typeof req.query.departmentId === 'string' && req.query.departmentId.trim()) {
      where.departmentId = req.query.departmentId.trim();
    }

    if (typeof req.query.category === 'string' && req.query.category.trim()) {
      where.category = { equals: req.query.category.trim(), mode: 'insensitive' };
    }

    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const term = req.query.search.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { serialNumber: { contains: term, mode: 'insensitive' } },
        { category: { contains: term, mode: 'insensitive' } },
        { manufacturer: { contains: term, mode: 'insensitive' } },
        { modelNumber: { contains: term, mode: 'insensitive' } },
      ];
    }

    const assets = await prisma.asset.findMany({
      where,
      include: assetRelationsInclude,
      orderBy: { createdAt: 'desc' },
    });

    res.json(assets);
  } catch (error) {
    console.error('Error fetching assets:', error);
    res.status(500).json({ message: 'Failed to fetch assets' });
  }
});

// GET /api/assets/qr/:qrCodeId - Resolve an asset by its QR code ID (staff only, must be before /:id)
router.get(
  '/qr/:qrCodeId',
  requireRole(...STAFF_ROLES),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { qrCodeId } = req.params;
      const organizationId = req.user!.organizationId;

      const asset = await prisma.asset.findFirst({
        where: { qrCodeId, organizationId },
        include: assetDetailInclude,
      });

      if (!asset) {
        res.status(404).json({ message: 'Asset not found for this QR code' });
        return;
      }

      res.json(asset);
    } catch (error) {
      console.error('Error resolving asset QR code:', error);
      res.status(500).json({ message: 'Failed to resolve asset QR code' });
    }
  }
);

// GET /api/assets/:id - Fetch a single asset with location, department, and history (staff only)
router.get(
  '/:id',
  requireRole(...STAFF_ROLES),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const assetId = req.params.id;
      const organizationId = req.user!.organizationId;

      const asset = await prisma.asset.findFirst({
        where: { id: assetId, organizationId },
        include: assetDetailInclude,
      });

      if (!asset) {
        res.status(404).json({ message: 'Asset not found or unauthorized' });
        return;
      }

      res.json(asset);
    } catch (error) {
      console.error('Error fetching asset:', error);
      res.status(500).json({ message: 'Failed to fetch asset' });
    }
  }
);

// PUT /api/assets/:id - Update an asset + log STATUS_CHANGE / RETIREMENT / RELOCATION history
router.put(
  '/:id',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = updateAssetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid asset update data',
          errors: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const assetId = req.params.id;
      const organizationId = req.user!.organizationId;
      const data = parsed.data;

      const existingAsset = await prisma.asset.findFirst({
        where: { id: assetId, organizationId },
        include: assetRelationsInclude,
      });

      if (!existingAsset) {
        res.status(404).json({ message: 'Asset not found or unauthorized' });
        return;
      }

      const updateData: Prisma.AssetUncheckedUpdateInput = {};

      if (data.name !== undefined) updateData.name = data.name;
      if (data.category !== undefined) updateData.category = data.category;
      if (data.status !== undefined) updateData.status = data.status;
      if (data.serialNumber !== undefined) updateData.serialNumber = data.serialNumber;
      if (data.manufacturer !== undefined) updateData.manufacturer = data.manufacturer;
      if (data.modelNumber !== undefined) updateData.modelNumber = data.modelNumber;
      if (data.purchaseDate !== undefined) updateData.purchaseDate = data.purchaseDate;
      if (data.warrantyExpiry !== undefined) updateData.warrantyExpiry = data.warrantyExpiry;

      let newLocationName: string | null = existingAsset.location?.name ?? null;
      if (data.locationId !== undefined) {
        if (data.locationId !== null) {
          const location = await prisma.location.findFirst({
            where: { id: data.locationId, organizationId },
          });
          if (!location) {
            res.status(400).json({ message: 'Selected location does not exist in your organization' });
            return;
          }
          newLocationName = location.name;
        } else {
          newLocationName = null;
        }
        updateData.locationId = data.locationId;
      }

      if (data.departmentId !== undefined) {
        if (data.departmentId !== null) {
          const department = await prisma.department.findFirst({
            where: { id: data.departmentId, organizationId },
          });
          if (!department) {
            res.status(400).json({ message: 'Selected department does not exist in your organization' });
            return;
          }
        }
        updateData.departmentId = data.departmentId;
      }

      if (Object.keys(updateData).length === 0) {
        res.status(400).json({ message: 'No valid fields provided to update' });
        return;
      }

      const updatedAsset = await prisma.$transaction(async (tx) => {
        const updated = await tx.asset.update({
          where: { id: assetId },
          data: updateData,
          include: assetRelationsInclude,
        });

        const historyEntries: Prisma.AssetHistoryCreateManyInput[] = [];

        if (data.status !== undefined && data.status !== existingAsset.status) {
          const isRetirement = data.status === AssetStatus.RETIRED;
          historyEntries.push({
            assetId,
            eventType: isRetirement ? AssetEventType.RETIREMENT : AssetEventType.STATUS_CHANGE,
            description: isRetirement
              ? `Asset retired (status changed from ${existingAsset.status} to RETIRED)`
              : `Status changed from ${existingAsset.status} to ${data.status}`,
            metadata: {
              oldStatus: existingAsset.status,
              newStatus: data.status,
              updatedByUserId: req.user!.userId,
            },
          });
        }

        if (data.locationId !== undefined && data.locationId !== existingAsset.locationId) {
          const oldLabel = existingAsset.location?.name || 'Unassigned';
          const newLabel = newLocationName || 'Unassigned';
          historyEntries.push({
            assetId,
            eventType: AssetEventType.RELOCATION,
            description: `Relocated from ${oldLabel} to ${newLabel}`,
            metadata: {
              oldLocationId: existingAsset.locationId,
              newLocationId: data.locationId,
              updatedByUserId: req.user!.userId,
            },
          });
        }

        if (historyEntries.length > 0) {
          await tx.assetHistory.createMany({ data: historyEntries });
        }

        return updated;
      });

      await recordAuditLog({
  organizationId,
  actorUserId: req.user!.userId,
  action: AuditAction.ASSET_UPDATED,
  entityType: 'ASSET',
  entityId: updatedAsset.id,
  summary: `Updated asset "${updatedAsset.name}" (status: ${updatedAsset.status})`,
});

      res.json(updatedAsset);
    } catch (error) {
      console.error('Error updating asset:', error);
      res.status(500).json({ message: 'Failed to update asset' });
    }
  }
);

// PATCH /api/assets/:id/field-update - Technicians & managers update status, location, or log inspection
router.patch(
  '/:id/field-update',
  requireRole(OrgRole.ADMIN, OrgRole.FACILITY_MANAGER, OrgRole.TECHNICIAN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = fieldUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid field update data',
        });
        return;
      }

      const { status, locationId, inspectionNote } = parsed.data;
      if (status === undefined && locationId === undefined && !inspectionNote) {
        res.status(400).json({
          message: 'Provide a status change, location update, or inspection note',
        });
        return;
      }

      const assetId = req.params.id;
      const organizationId = req.user!.organizationId;

      const existingAsset = await prisma.asset.findFirst({
        where: { id: assetId, organizationId },
        include: assetRelationsInclude,
      });

      if (!existingAsset) {
        res.status(404).json({ message: 'Asset not found or unauthorized' });
        return;
      }

      if (existingAsset.status === AssetStatus.RETIRED && req.user!.orgRole === OrgRole.TECHNICIAN) {
        res.status(403).json({ message: 'Technicians cannot modify a RETIRED asset' });
        return;
      }

      let newLocationName: string | null = existingAsset.location?.name ?? null;
      if (locationId !== undefined) {
        if (locationId !== null) {
          const location = await prisma.location.findFirst({
            where: { id: locationId, organizationId },
          });
          if (!location) {
            res.status(400).json({ message: 'Selected location does not exist in your organization' });
            return;
          }
          newLocationName = location.name;
        } else {
          newLocationName = null;
        }
      }

      const updatedAsset = await prisma.$transaction(async (tx) => {
        if (status !== undefined || locationId !== undefined) {
          await tx.asset.update({
            where: { id: assetId },
            data: {
              ...(status !== undefined ? { status } : {}),
              ...(locationId !== undefined ? { locationId } : {}),
            },
          });
        }

        const historyEntries: Prisma.AssetHistoryCreateManyInput[] = [];

        if (status !== undefined && status !== existingAsset.status) {
          historyEntries.push({
            assetId,
            eventType: AssetEventType.STATUS_CHANGE,
            description: `Field update: status changed from ${existingAsset.status} to ${status}${inspectionNote ? ` — ${inspectionNote}` : ''}`,
            metadata: {
              oldStatus: existingAsset.status,
              newStatus: status,
              updatedByUserId: req.user!.userId,
              role: req.user!.orgRole,
            },
          });
        }

        if (locationId !== undefined && locationId !== existingAsset.locationId) {
          historyEntries.push({
            assetId,
            eventType: AssetEventType.RELOCATION,
            description: `Relocated from ${existingAsset.location?.name || 'Unassigned'} to ${newLocationName || 'Unassigned'}`,
            metadata: {
              oldLocationId: existingAsset.locationId,
              newLocationId: locationId,
              updatedByUserId: req.user!.userId,
            },
          });
        }

        if (inspectionNote && (status === undefined || status === existingAsset.status)) {
          historyEntries.push({
            assetId,
            eventType: AssetEventType.INSPECTION,
            description: inspectionNote,
            metadata: {
              loggedByUserId: req.user!.userId,
              role: req.user!.orgRole,
            },
          });
        }

        if (historyEntries.length > 0) {
          await tx.assetHistory.createMany({ data: historyEntries });
        }

        return tx.asset.findUniqueOrThrow({
          where: { id: assetId },
          include: assetDetailInclude,
        });
      });

      await recordAuditLog({
  organizationId,
  actorUserId: req.user!.userId,
  action: AuditAction.ASSET_UPDATED,
  entityType: 'ASSET',
  entityId: updatedAsset.id,
  summary: `Field update on "${updatedAsset.name}" (status: ${updatedAsset.status})`,
});

      res.json(updatedAsset);
    } catch (error) {
      console.error('Error performing asset field update:', error);
      res.status(500).json({ message: 'Failed to update asset' });
    }
  }
);

// DELETE /api/assets/:id - Delete an asset securely
router.delete(
  '/:id',
  requireRole(OrgRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const assetId = req.params.id;
      const organizationId = req.user!.organizationId;

      const existingAsset = await prisma.asset.findFirst({
        where: {
          id: assetId,
          organizationId,
        },
      });

      if (!existingAsset) {
        res.status(404).json({ message: 'Asset not found or unauthorized' });
        return;
      }

      await prisma.asset.delete({
        where: { id: assetId },
      });
      
      await recordAuditLog({
  organizationId,
  actorUserId: req.user!.userId,
  action: AuditAction.ASSET_DELETED,
  entityType: 'ASSET',
  entityId: assetId,
  summary: `Deleted asset "${existingAsset.name}"`,
});

      res.json({ message: 'Asset deleted successfully' });
    } catch (error) {
      console.error('Error deleting asset:', error);
      res.status(500).json({ message: 'Failed to delete asset' });
    }
  }
);

export default router;