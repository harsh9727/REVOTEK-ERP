import type {
  AssignToolInput,
  CreateGrnDraftOrPostInput,
  CreateInventoryItemInput,
  CreateInventoryToolInput,
  CreateItemCategoryInput,
  CreateMaterialIssueInput,
  CreateMaterialReservationInput,
  CreateMaterialReturnInput,
  CreateSerialBatchInput,
  CreateStockAdjustmentInput,
  CreateStockTransferInput,
  CreateUnitInput,
  CreateWarehouseInput,
  DecideMaterialIssueInput,
  DecideStockAdjustmentInput,
  InventoryReportQuery,
  InventorySettingsInput,
  ListInventoryItemsQuery,
  ListInventoryOperationsQuery,
  ListStockLedgerQuery,
  PaginationMeta,
  ReceiveStockTransferInput,
  ReturnToolInput,
  StockMovementActionInput,
  UpdateInventoryItemInput,
  UpdateItemCategoryInput,
  UpdateSerialBatchStatusInput,
  UpdateUnitInput,
  UpdateWarehouseInput,
  VerifyGrnInput,
  VerifyMaterialReturnInput,
} from '@revotek/shared';
import { ForbiddenError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { dispatchDomainEvent } from '../notifications/notification-dispatcher.service.js';
import { inventoryAnalyticsRepository } from './inventory-analytics.repository.js';
import { inventoryOpsRepository } from './inventory-ops.repository.js';
import {
  ensureInventoryDefaults,
  getInventorySettings,
  saveInventorySettings,
} from './inventory-seed.helper.js';
import { inventoryRepository } from './inventory.repository.js';
import { resolveInventoryAccessScope } from './inventory.scope.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
  auth?: AuthContext;
}

/** Direct movements change stock without an approval step, so each type needs its own permission. */
function assertCanRecordMovement(
  auth: AuthContext,
  movementType: StockMovementActionInput['movementType'],
): void {
  const permissions = new Set(auth.permissions);
  const allowed =
    auth.roles.some((r) => r.code === 'ceo_super_admin') ||
    permissions.has('inventory.write') ||
    (movementType === 'stock_in' && permissions.has('inventory.stock.inward')) ||
    (movementType === 'transfer' && permissions.has('inventory.transfer.manage'));
  if (!allowed) {
    throw new ForbiddenError(`You do not have permission to post a '${movementType}' stock movement.`);
  }
}

export const inventoryService = {
  async listCategories() {
    await ensureInventoryDefaults();
    return inventoryRepository.listCategories();
  },
  async createCategory(input: CreateItemCategoryInput, meta: ActorMeta) {
    const created = await inventoryRepository.createCategory(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.category_create',
      entityType: 'item_category',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async updateCategory(id: string, input: UpdateItemCategoryInput, meta: ActorMeta) {
    const updated = await inventoryRepository.updateCategory(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.category_update',
      entityType: 'item_category',
      entityId: id,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
  async deleteCategory(id: string, meta: ActorMeta) {
    const res = await inventoryRepository.deleteCategory(id);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.category_delete',
      entityType: 'item_category',
      entityId: id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res;
  },

  async listUnits() {
    await ensureInventoryDefaults();
    return inventoryRepository.listUnits();
  },
  async createUnit(input: CreateUnitInput, meta: ActorMeta) {
    const created = await inventoryRepository.createUnit(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.unit_create',
      entityType: 'unit',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async updateUnit(id: string, input: UpdateUnitInput, meta: ActorMeta) {
    return inventoryRepository.updateUnit(id, input, meta.actorUserId);
  },
  async deleteUnit(id: string) {
    return inventoryRepository.deleteUnit(id);
  },

  async listWarehouses() {
    await ensureInventoryDefaults();
    return inventoryRepository.listWarehouses();
  },
  async createWarehouse(input: CreateWarehouseInput, meta: ActorMeta) {
    const created = await inventoryRepository.createWarehouse(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.warehouse_create',
      entityType: 'warehouse',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async updateWarehouse(id: string, input: UpdateWarehouseInput, meta: ActorMeta) {
    const updated = await inventoryRepository.updateWarehouse(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.warehouse_update',
      entityType: 'warehouse',
      entityId: id,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
  async deleteWarehouse(id: string, meta: ActorMeta) {
    const res = await inventoryRepository.deleteWarehouse(id);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.warehouse_delete',
      entityType: 'warehouse',
      entityId: id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res;
  },

  async listItems(
    query: ListInventoryItemsQuery,
  ): Promise<{ items: Awaited<ReturnType<typeof inventoryRepository.listItems>>['items']; pagination: PaginationMeta }> {
    await ensureInventoryDefaults();
    const { items, totalItems } = await inventoryRepository.listItems(query);
    return {
      items,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
      },
    };
  },

  async getItemDetail(id: string) {
    return inventoryRepository.getItemDetail(id);
  },

  async createItem(input: CreateInventoryItemInput, meta: ActorMeta) {
    const created = await inventoryRepository.createItem(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.item_create',
      entityType: 'inventory_item',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateItem(id: string, input: UpdateInventoryItemInput, meta: ActorMeta) {
    const updated = await inventoryRepository.updateItem(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.item_update',
      entityType: 'inventory_item',
      entityId: id,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async deleteOrArchiveItem(id: string, meta: ActorMeta) {
    const res = await inventoryRepository.deleteOrArchiveItem(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.item_archive',
      entityType: 'inventory_item',
      entityId: id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res;
  },

  async listStockBalances(filters?: {
    warehouseId?: string;
    itemId?: string;
    categoryId?: string;
    lowStockOnly?: boolean;
  }) {
    return inventoryRepository.listStockBalances(filters);
  },

  async listLedger(query?: Partial<ListStockLedgerQuery>) {
    const { items, totalItems } = await inventoryRepository.listLedger(query);
    if (query?.page || query?.pageSize) {
      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 50;
      return {
        items,
        pagination: {
          page,
          pageSize,
          totalItems,
          totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
        },
      };
    }
    return items;
  },

  async reconcileStock(itemId?: string, warehouseId?: string) {
    return inventoryRepository.reconcileLedgerToBalances(itemId, warehouseId);
  },

  async recordMovement(input: StockMovementActionInput, meta: ActorMeta, auth: AuthContext) {
    assertCanRecordMovement(auth, input.movementType);
    const mov = await inventoryRepository.recordMovementTransaction(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `inventory.${input.movementType}`,
      entityType: 'stock_movement',
      entityId: mov?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return mov;
  },

  // -------- GRN Verification --------
  async listGrns(query?: Partial<ListInventoryOperationsQuery>) {
    const { items, totalItems } = await inventoryOpsRepository.listGrns(query);
    return {
      items,
      pagination: {
        page: query?.page ?? 1,
        pageSize: query?.pageSize ?? 25,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / (query?.pageSize ?? 25))),
      },
    };
  },
  async createGrn(input: CreateGrnDraftOrPostInput, meta: ActorMeta) {
    const created = await inventoryOpsRepository.createGrn(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.grn_create',
      entityType: 'goods_receipt',
      entityId: created?.id ?? null,
      afterData: { purchaseOrderId: input.purchaseOrderId, verifyImmediately: input.verifyImmediately },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async verifyGrn(grnId: string, input: VerifyGrnInput, meta: ActorMeta) {
    const updated = await inventoryOpsRepository.verifyGrn(grnId, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.grn_verify',
      entityType: 'goods_receipt',
      entityId: grnId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    void dispatchDomainEvent({
      module: 'inventory',
      eventType: 'inventory.grn_verified',
      priority: 'normal',
      title: `GRN Verified: ${grnId.slice(0, 8)}`,
      message: `Goods receipt inspection completed.`,
      actionPath: '/inventory/grn',
      relatedEntityType: 'goods_receipt',
      relatedEntityId: grnId,
      requiredPermission: 'inventory.read',
      recipients: { roleCodes: ['inventory_manager', 'store_manager', 'purchase_manager'] },
      createdByUserId: meta.actorUserId,
    }).catch(() => {});
    return updated;
  },

  // -------- Material Issues & Returns --------
  async listMaterialIssues(query?: Partial<ListInventoryOperationsQuery>, auth?: AuthContext) {
    const scope = auth ? await resolveInventoryAccessScope(auth) : undefined;
    const { items, totalItems } = await inventoryOpsRepository.listMaterialIssues(query, scope);
    return {
      items,
      pagination: {
        page: query?.page ?? 1,
        pageSize: query?.pageSize ?? 25,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / (query?.pageSize ?? 25))),
      },
    };
  },
  async createMaterialIssue(input: CreateMaterialIssueInput, meta: ActorMeta) {
    const canIssueDirect =
      !meta.auth ||
      meta.auth.roles.some((r) => r.code === 'ceo_super_admin') ||
      meta.auth.permissions.includes('inventory.approve') ||
      meta.auth.permissions.includes('inventory.write');
    const created = await inventoryOpsRepository.createMaterialIssue(
      input,
      meta.actorUserId,
      canIssueDirect,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.material_issue_create',
      entityType: 'material_issue',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async decideMaterialIssue(issueId: string, input: DecideMaterialIssueInput, meta: ActorMeta) {
    const updated = await inventoryOpsRepository.decideMaterialIssue(
      issueId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `inventory.material_issue_${input.decision}`,
      entityType: 'material_issue',
      entityId: issueId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    void dispatchDomainEvent({
      module: 'inventory',
      eventType: `inventory.material_issue_${input.decision}`,
      priority: input.decision === 'rejected' ? 'high' : 'normal',
      title: `Material Issue ${input.decision.toUpperCase()}`,
      message: `Material issue decision recorded (${input.decision}).`,
      actionPath: '/inventory/material-issues',
      relatedEntityType: 'material_issue',
      relatedEntityId: issueId,
      requiredPermission: 'inventory.read',
      recipients: { roleCodes: ['store_manager', 'service_manager'] },
      createdByUserId: meta.actorUserId,
    }).catch(() => {});
    return updated;
  },
  async acknowledgeMaterialIssue(
    issueId: string,
    remarks: string | undefined,
    meta: ActorMeta,
  ) {
    const scope = meta.auth ? await resolveInventoryAccessScope(meta.auth) : undefined;
    if (!scope) throw new Error('Missing auth context');
    return inventoryOpsRepository.acknowledgeMaterialIssue(issueId, remarks, scope);
  },

  async listMaterialReturns(query?: Partial<ListInventoryOperationsQuery>, auth?: AuthContext) {
    const scope = auth ? await resolveInventoryAccessScope(auth) : undefined;
    const { items, totalItems } = await inventoryOpsRepository.listMaterialReturns(query, scope);
    return {
      items,
      pagination: {
        page: query?.page ?? 1,
        pageSize: query?.pageSize ?? 25,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / (query?.pageSize ?? 25))),
      },
    };
  },
  async createMaterialReturn(input: CreateMaterialReturnInput, meta: ActorMeta) {
    const created = await inventoryOpsRepository.createMaterialReturn(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.material_return_create',
      entityType: 'material_return',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async verifyMaterialReturn(returnId: string, input: VerifyMaterialReturnInput, meta: ActorMeta) {
    const updated = await inventoryOpsRepository.verifyMaterialReturn(
      returnId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.material_return_verify',
      entityType: 'material_return',
      entityId: returnId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  // -------- Transfers, Adjustments, Reservations, Serials, Tools --------
  async listTransfers(query?: Partial<ListInventoryOperationsQuery>) {
    const { items, totalItems } = await inventoryOpsRepository.listTransfers(query);
    return {
      items,
      pagination: {
        page: query?.page ?? 1,
        pageSize: query?.pageSize ?? 25,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / (query?.pageSize ?? 25))),
      },
    };
  },
  async createTransfer(input: CreateStockTransferInput, meta: ActorMeta) {
    const created = await inventoryOpsRepository.createTransfer(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.transfer_create',
      entityType: 'stock_transfer',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async dispatchTransfer(transferId: string, meta: ActorMeta) {
    const updated = await inventoryOpsRepository.dispatchTransfer(transferId, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.transfer_dispatch',
      entityType: 'stock_transfer',
      entityId: transferId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
  async receiveTransfer(transferId: string, input: ReceiveStockTransferInput, meta: ActorMeta) {
    const updated = await inventoryOpsRepository.receiveTransfer(
      transferId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.transfer_receive',
      entityType: 'stock_transfer',
      entityId: transferId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listAdjustments() {
    return inventoryOpsRepository.listAdjustments();
  },
  async createAdjustment(input: CreateStockAdjustmentInput, meta: ActorMeta) {
    const canApprove =
      !meta.auth ||
      meta.auth.roles.some((r) => r.code === 'ceo_super_admin') ||
      meta.auth.permissions.includes('inventory.approve');
    const created = await inventoryOpsRepository.createAdjustment(
      input,
      meta.actorUserId,
      canApprove,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.adjustment_create',
      entityType: 'stock_adjustment',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async decideAdjustment(adjustmentId: string, input: DecideStockAdjustmentInput, meta: ActorMeta) {
    const updated = await inventoryOpsRepository.decideAdjustment(
      adjustmentId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `inventory.adjustment_${input.decision}`,
      entityType: 'stock_adjustment',
      entityId: adjustmentId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listReservations() {
    return inventoryOpsRepository.listReservations();
  },
  async createReservation(input: CreateMaterialReservationInput, meta: ActorMeta) {
    const created = await inventoryOpsRepository.createReservation(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.reservation_create',
      entityType: 'material_reservation',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async releaseReservation(id: string, meta: ActorMeta) {
    const upd = await inventoryOpsRepository.releaseReservation(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.reservation_release',
      entityType: 'material_reservation',
      entityId: id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return upd;
  },
  async convertReservationToIssue(id: string, meta: ActorMeta) {
    const issue = await inventoryOpsRepository.convertReservationToIssue(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.reservation_convert',
      entityType: 'material_reservation',
      entityId: id,
      afterData: { issueId: issue?.id },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return issue;
  },

  async listSerialBatches(query?: { itemId?: string; warehouseId?: string; status?: string }) {
    return inventoryOpsRepository.listSerialBatches(query);
  },
  async createSerialBatch(input: CreateSerialBatchInput, meta: ActorMeta) {
    const created = await inventoryOpsRepository.createSerialBatch(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.serial_register',
      entityType: 'serial_batch',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async updateSerialBatchStatus(id: string, input: UpdateSerialBatchStatusInput, meta: ActorMeta) {
    const upd = await inventoryOpsRepository.updateSerialBatchStatus(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.serial_status_update',
      entityType: 'serial_batch',
      entityId: id,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return upd;
  },

  async listTools(auth?: AuthContext) {
    const scope = auth ? await resolveInventoryAccessScope(auth) : undefined;
    return inventoryOpsRepository.listTools(scope);
  },
  async createTool(input: CreateInventoryToolInput, meta: ActorMeta) {
    const created = await inventoryOpsRepository.createTool(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.tool_create',
      entityType: 'inventory_tool',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async assignTool(toolId: string, input: AssignToolInput, meta: ActorMeta) {
    const upd = await inventoryOpsRepository.assignTool(toolId, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.tool_assign',
      entityType: 'inventory_tool',
      entityId: toolId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return upd;
  },
  async returnTool(toolId: string, input: ReturnToolInput, meta: ActorMeta) {
    const upd = await inventoryOpsRepository.returnTool(toolId, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.tool_return',
      entityType: 'inventory_tool',
      entityId: toolId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return upd;
  },

  // -------- Dashboard, Reports, Settings --------
  async getDashboard() {
    await ensureInventoryDefaults();
    return inventoryAnalyticsRepository.getDashboardSummary();
  },
  async runReport(query: InventoryReportQuery) {
    return inventoryAnalyticsRepository.runReport(query);
  },
  async getSettings() {
    return getInventorySettings();
  },
  async updateSettings(input: InventorySettingsInput, meta: ActorMeta) {
    const saved = await saveInventorySettings(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.settings_update',
      entityType: 'system_setting',
      entityId: null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return saved;
  },
};
