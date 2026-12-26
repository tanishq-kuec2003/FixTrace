import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AssetStatus, WorkOrderPriority, WorkOrderStatus } from '@prisma/client';
import { normalizePhone, maskPhone } from '../lib/phone';
import { computeSlaDueAt } from '../lib/sla';
import {
  computeAssetHealthScore,
  computeAssetReliabilityMetrics,
  computeWarrantyStatus,
} from '../services/intelligence.service';

describe('Phone Normalization', () => {
  it('normalizes 10-digit Indian numbers to +91 E.164 and preserves international E.164', () => {
    assert.equal(normalizePhone('98765 43210'), '+919876543210');
    assert.equal(normalizePhone('+14155550199'), '+14155550199');
    assert.equal(normalizePhone('12345'), null);
    assert.equal(maskPhone('+919876543210'), '*********3210');
  });
});

describe('SLA Calculation', () => {
  it('computes priority-based deadlines and honors explicit expectedCompletionAt', () => {
    const start = new Date('2026-12-01T00:00:00.000Z');
    const criticalDue = computeSlaDueAt(WorkOrderPriority.CRITICAL, start);
    assert.equal(criticalDue.toISOString(), '2026-12-01T04:00:00.000Z');

    const custom = new Date('2026-12-05T12:00:00.000Z');
    assert.equal(computeSlaDueAt(WorkOrderPriority.LOW, start, custom), custom);
  });
});

describe('Asset Health, Warranty & Reliability', () => {
  it('scores healthy operational assets as Grade A and retired assets as 0/F', () => {
    const healthy = computeAssetHealthScore({
      status: AssetStatus.OPERATIONAL,
      workOrders: [],
    });
    assert.equal(healthy.score, 100);
    assert.equal(healthy.grade, 'A');

    const retired = computeAssetHealthScore({
      status: AssetStatus.RETIRED,
      workOrders: [],
    });
    assert.equal(retired.score, 0);
    assert.equal(retired.grade, 'F');
  });

  it('penalizes DOWN status, active CRITICAL tickets, and SLA breaches', () => {
    const now = new Date();
    const result = computeAssetHealthScore({
      status: AssetStatus.DOWN,
      workOrders: [
        {
          status: WorkOrderStatus.IN_PROGRESS,
          priority: WorkOrderPriority.CRITICAL,
          createdAt: now,
          slaBreachedAt: now,
        },
      ],
    });
    assert.equal(result.score, 43);
    assert.equal(result.grade, 'D');
  });

  it('classifies warranty expiry windows accurately', () => {
    const future = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    const soon = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    const past = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);

    assert.equal(computeWarrantyStatus(future).state, 'ACTIVE');
    assert.equal(computeWarrantyStatus(soon).state, 'EXPIRING_SOON');
    assert.equal(computeWarrantyStatus(past).state, 'EXPIRED');
    assert.equal(computeWarrantyStatus(null).state, 'UNKNOWN');
  });

  it('computes MTTR and MTBF excluding REJECTED work orders', () => {
    const metrics = computeAssetReliabilityMetrics([
      {
        status: WorkOrderStatus.CLOSED,
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
        resolvedAt: new Date('2026-12-01T02:00:00.000Z'),
      },
      {
        status: WorkOrderStatus.REJECTED,
        createdAt: new Date('2026-12-01T05:00:00.000Z'),
        resolvedAt: null,
      },
      {
        status: WorkOrderStatus.VERIFIED,
        createdAt: new Date('2026-12-02T00:00:00.000Z'),
        resolvedAt: new Date('2026-12-02T06:00:00.000Z'),
      },
    ]);

    assert.equal(metrics.mttrHours, 4);
    assert.equal(metrics.mtbfHours, 24);
    assert.equal(metrics.totalDowntimeHours, 8);
  });
});