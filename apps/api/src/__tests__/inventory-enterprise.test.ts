import { describe, expect, it, vi } from 'vitest';
import {
  createGrnDraftOrPostSchema,
  createInventoryItemSchema,
  createInventoryToolSchema,
  createMaterialIssueSchema,
  createMaterialReservationSchema,
  createMaterialReturnSchema,
  createSerialBatchSchema,
  createStockAdjustmentSchema,
  createStockTransferSchema,
  INVENTORY_REPORT_TYPES,
  inventorySettingsSchema,
  stockMovementActionSchema,
} from '@revotek/shared';
import { INITIAL_ROLES, PERMISSION_CATALOG } from '../db/seed/rbac-catalog.js';
import {
  canAccessEmployeeInventoryRecord,
  type InventoryAccessScope,
} from '../modules/inventory/inventory.scope.js';
import {
  computeAvailableStock,
  computeWeightedAverageCost,
  evaluatePurchaseReceiptOverrun,
  evaluateReturnAccounting,
  evaluateTransferReceipt,
} from '../modules/inventory/inventory.utils.js';
import { inventoryOpsRepository } from '../modules/inventory/inventory-ops.repository.js';
import { inventoryRepository } from '../modules/inventory/inventory.repository.js';
import { inventoryService } from '../modules/inventory/inventory.service.js';

function makeScope(overrides: Partial<InventoryAccessScope> = {}): InventoryAccessScope {
  return {
    userId: 'user-tech-1',
    roleCodes: ['technician'],
    permissions: new Set(['inventory.read']),
    isFullInventoryAccess: false,
    canViewValuation: false,
    ownEmployeeId: 'emp-tech-1',
    ...overrides,
  };
}

describe('Enterprise Inventory Management Module — Architecture, Accounting & Security', () => {
  it('validates Zod schemas across items, GRN, issues, returns, transfers, adjustments, reservations, serials, tools & 29 reports', () => {
    expect(INVENTORY_REPORT_TYPES).toHaveLength(29);

    const badTransferSameWh = createStockTransferSchema.safeParse({
      sourceWarehouseId: '11111111-1111-4111-8111-111111111111',
      destinationWarehouseId: '11111111-1111-4111-8111-111111111111',
      transferDate: '2026-12-03',
      items: [{ itemId: '22222222-2222-4222-8222-222222222222', transferQuantity: 2 }],
    });
    expect(badTransferSameWh.success).toBe(false);

    const validItem = createInventoryItemSchema.safeParse({
      sku: 'REV-MTR-10HP',
      name: '10HP Gearless Traction Motor',
      categoryId: '11111111-1111-4111-8111-111111111111',
      unitId: '22222222-2222-4222-8222-222222222222',
      reorderLevel: 3,
      unitCost: 85000,
      trackingType: 'serial',
      warrantyMonths: 24,
      openingStock: 5,
    });
    expect(validItem.success).toBe(true);

    const validGrn = createGrnDraftOrPostSchema.safeParse({
      purchaseOrderId: '11111111-1111-4111-8111-111111111111',
      warehouseId: '22222222-2222-4222-8222-222222222222',
      receivedDate: '2026-12-03',
      challanNumber: 'CH-102',
      items: [
        {
          purchaseOrderItemId: '33333333-3333-4333-8333-333333333333',
          receivedQuantity: 10,
          acceptedQuantity: 8,
          damagedQuantity: 2,
        },
      ],
    });
    expect(validGrn.success).toBe(true);

    expect(
      createMaterialIssueSchema.safeParse({
        issueType: 'amc_service',
        issueDate: '2026-12-03',
        warehouseId: '22222222-2222-4222-8222-222222222222',
        purpose: 'Monthly PM door sensor replacement',
        items: [{ itemId: '11111111-1111-4111-8111-111111111111', requestedQuantity: 2 }],
      }).success,
    ).toBe(true);

    expect(
      createMaterialReturnSchema.safeParse({
        materialIssueId: '11111111-1111-4111-8111-111111111111',
        returnDate: '2026-12-03',
        warehouseId: '22222222-2222-4222-8222-222222222222',
        reason: 'Site job used 1 unit, returning unused 1 unit',
        items: [
          {
            issueItemId: '33333333-3333-4333-8333-333333333333',
            usedQuantity: 1,
            returnQuantity: 1,
            condition: 'good',
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      createStockAdjustmentSchema.safeParse({
        warehouseId: '22222222-2222-4222-8222-222222222222',
        itemId: '11111111-1111-4111-8111-111111111111',
        physicalQuantity: 14,
        reasonCode: 'physical_stock_difference',
        reasonNotes: 'Quarterly bin verification count',
      }).success,
    ).toBe(true);

    expect(
      createMaterialReservationSchema.safeParse({
        warehouseId: '22222222-2222-4222-8222-222222222222',
        expectedUsageDate: '2026-12-10',
        items: [{ itemId: '11111111-1111-4111-8111-111111111111', requiredQuantity: 4 }],
      }).success,
    ).toBe(true);

    expect(
      createSerialBatchSchema.safeParse({
        itemId: '11111111-1111-4111-8111-111111111111',
        serialNumber: 'MTR-SN-2026-009',
        status: 'in_stock',
      }).success,
    ).toBe(true);

    expect(
      createInventoryToolSchema.safeParse({
        toolCode: 'TOOL-MM-01',
        toolName: 'Fluke Digital Multimeter',
        warehouseId: '22222222-2222-4222-8222-222222222222',
      }).success,
    ).toBe(true);

    expect(inventorySettingsSchema.parse({}).valuationMethod).toBe('weighted_average');
    expect(
      stockMovementActionSchema.safeParse({
        movementType: 'stock_in',
        itemId: '11111111-1111-4111-8111-111111111111',
        warehouseId: '22222222-2222-4222-8222-222222222222',
        quantity: 0,
        reason: 'Zero quantity should fail',
      }).success,
    ).toBe(false);
  });

  it('computes Available Stock = Physical - Reserved & Weighted Average Cost (WAC) accurately', () => {
    expect(computeAvailableStock({ quantityOnHand: 25, reservedQty: 8 })).toBe(17);
    expect(computeAvailableStock({ quantityOnHand: 3, reservedQty: 5 })).toBe(0);

    // 10 units @ 100 + 10 units @ 200 => WAC 150
    expect(
      computeWeightedAverageCost({
        currentQty: 10,
        currentUnitCost: 100,
        incomingQty: 10,
        incomingUnitCost: 200,
      }),
    ).toBe(150);

    // Zero initial stock takes incoming cost cleanly
    expect(
      computeWeightedAverageCost({
        currentQty: 0,
        currentUnitCost: 500,
        incomingQty: 5,
        incomingUnitCost: 820,
      }),
    ).toBe(820);
  });

  it('enforces PO receipt quantity ceiling unless manager over-receipt exception is explicitly approved', () => {
    const overrun = evaluatePurchaseReceiptOverrun({
      orderedQty: 10,
      alreadyReceivedQty: 6,
      incomingReceivedQty: 5,
      allowException: false,
    });
    expect(overrun.valid).toBe(false);

    const exact = evaluatePurchaseReceiptOverrun({
      orderedQty: 10,
      alreadyReceivedQty: 6,
      incomingReceivedQty: 4,
    });
    expect(exact).toEqual({ valid: true, pendingAfter: 0 });

    const approvedOverrun = evaluatePurchaseReceiptOverrun({
      orderedQty: 10,
      alreadyReceivedQty: 6,
      incomingReceivedQty: 5,
      allowException: true,
    });
    expect(approvedOverrun.valid).toBe(true);
  });

  it('enforces Issued = Used + Returned + Damaged accounting rule and separates damaged quarantine', () => {
    // Valid partial settlement: 10 issued -> 6 used + 2 returned (good) => 2 remaining
    const step1 = evaluateReturnAccounting({
      issuedQty: 10,
      alreadyUsedQty: 0,
      alreadyReturnedQty: 0,
      alreadyDamagedQty: 0,
      newUsedQty: 6,
      newReturnQty: 2,
      condition: 'good',
    });
    expect(step1).toEqual({
      valid: true,
      goodReturnQty: 2,
      damagedOrQuarantineQty: 0,
      remainingAfter: 2,
      isFullySettled: false,
    });

    // Attempting to return 3 more when only 2 remain fails!
    const overrun = evaluateReturnAccounting({
      issuedQty: 10,
      alreadyUsedQty: 6,
      alreadyReturnedQty: 2,
      alreadyDamagedQty: 0,
      newUsedQty: 1,
      newReturnQty: 2,
      condition: 'good',
    });
    expect(overrun.valid).toBe(false);

    // Returning remaining 2 as damaged quarantines them cleanly and settles
    const damagedStep = evaluateReturnAccounting({
      issuedQty: 10,
      alreadyUsedQty: 6,
      alreadyReturnedQty: 2,
      alreadyDamagedQty: 0,
      newUsedQty: 0,
      newReturnQty: 2,
      condition: 'damaged',
    });
    expect(damagedStep).toEqual({
      valid: true,
      goodReturnQty: 0,
      damagedOrQuarantineQty: 2,
      remainingAfter: 0,
      isFullySettled: true,
    });
  });

  it('validates partial and complete multi-warehouse transfer receipts including shortage & damage', () => {
    const partial = evaluateTransferReceipt({
      transferQty: 20,
      alreadyReceivedQty: 0,
      alreadyDamagedQty: 0,
      alreadyShortageQty: 0,
      incomingReceivedQty: 12,
      incomingDamagedQty: 0,
      incomingShortageQty: 0,
    });
    expect(partial).toEqual({ valid: true, remainingAfter: 8, isCompleted: false });

    const finalReceipt = evaluateTransferReceipt({
      transferQty: 20,
      alreadyReceivedQty: 12,
      alreadyDamagedQty: 0,
      alreadyShortageQty: 0,
      incomingReceivedQty: 6,
      incomingDamagedQty: 1,
      incomingShortageQty: 1,
    });
    expect(finalReceipt).toEqual({ valid: true, remainingAfter: 0, isCompleted: true });

    const overReceipt = evaluateTransferReceipt({
      transferQty: 20,
      alreadyReceivedQty: 12,
      alreadyDamagedQty: 0,
      alreadyShortageQty: 0,
      incomingReceivedQty: 9,
      incomingDamagedQty: 0,
      incomingShortageQty: 0,
    });
    expect(overReceipt.valid).toBe(false);
  });

  it('seeds complete granular inventory RBAC catalog and Store Manager role', () => {
    const invPerms = PERMISSION_CATALOG.filter((p) => p.module === 'inventory').map((p) => p.code);
    expect(invPerms).toContain('inventory.view');
    expect(invPerms).toContain('inventory.items.manage');
    expect(invPerms).toContain('inventory.grn.manage');
    expect(invPerms).toContain('inventory.material.issue');
    expect(invPerms).toContain('inventory.material.return');
    expect(invPerms).toContain('inventory.transfer.manage');
    expect(invPerms).toContain('inventory.adjustment.manage');
    expect(invPerms).toContain('inventory.reservation.manage');
    expect(invPerms).toContain('inventory.tools.manage');
    expect(invPerms).toContain('inventory.valuation.view');
    expect(invPerms).toContain('inventory.settings.manage');

    const invMgr = INITIAL_ROLES.find((r) => r.code === 'inventory_manager');
    expect(invMgr?.permissionCodes).toContain('inventory.approve');
    expect(invMgr?.permissionCodes).toContain('inventory.valuation.view');
    expect(invMgr?.permissionCodes).toContain('inventory.settings.manage');

    const storeMgr = INITIAL_ROLES.find((r) => r.code === 'store_manager');
    expect(storeMgr).toBeDefined();
    expect(storeMgr?.permissionCodes).toContain('inventory.grn.manage');
    expect(storeMgr?.permissionCodes).toContain('inventory.material.issue');
    expect(storeMgr?.permissionCodes).toContain('inventory.tools.manage');
  });

  it('enforces technician ownership scoping (IDOR defense) on material issues & returns', () => {
    const techScope = makeScope();
    expect(
      canAccessEmployeeInventoryRecord(techScope, {
        createdBy: 'other-user',
        employeeId: 'emp-tech-1',
      }),
    ).toBe(true);
    expect(
      canAccessEmployeeInventoryRecord(techScope, {
        createdBy: 'user-tech-1',
        employeeId: 'other-emp',
      }),
    ).toBe(true);
    expect(
      canAccessEmployeeInventoryRecord(techScope, {
        createdBy: 'other-user',
        employeeId: 'emp-tech-2',
      }),
    ).toBe(false);

    const storeScope = makeScope({ isFullInventoryAccess: true, canViewValuation: true });
    expect(
      canAccessEmployeeInventoryRecord(storeScope, {
        createdBy: 'other-user',
        employeeId: 'emp-tech-2',
      }),
    ).toBe(true);
  });

  it('prevents non-approver from bypassing issue approval via autoIssueNow and delegates reconciliation', async () => {
    const createIssueSpy = vi
      .spyOn(inventoryOpsRepository, 'createMaterialIssue')
      .mockResolvedValue({
        id: 'iss-mock-1',
        issueNumber: 'MIS-0001',
        status: 'requested',
      } as never);

    await inventoryService.createMaterialIssue(
      {
        issueType: 'technician',
        issueDate: '2026-12-03',
        warehouseId: '22222222-2222-4222-8222-222222222222',
        purpose: 'Door lock assembly replacement',
        autoIssueNow: true,
        items: [{ itemId: '11111111-1111-4111-8111-111111111111', requestedQuantity: 1, serialNumber: '', batchNumber: '', remarks: '' }],
      },
      {
        actorUserId: 'u-tech',
        ipAddress: '127.0.0.1',
        requestId: 'req-1',
        auth: {
          user: { id: 'u-tech', email: 'tech@revotek.in', fullName: 'Tech One' },
          roles: [{ id: 'r-1', code: 'technician', name: 'Technician' }],
          permissions: ['tasks.materials.request'],
        } as never,
      },
    );
    expect(createIssueSpy).toHaveBeenCalledWith(expect.any(Object), 'u-tech', false);
    createIssueSpy.mockRestore();

    const reconSpy = vi
      .spyOn(inventoryRepository, 'reconcileLedgerToBalances')
      .mockResolvedValue({ checkedCount: 12, mismatchCount: 0, mismatches: [] });

    const recon = await inventoryService.reconcileStock();
    expect(recon.mismatchCount).toBe(0);
    expect(reconSpy).toHaveBeenCalledOnce();
    reconSpy.mockRestore();
  });
});
