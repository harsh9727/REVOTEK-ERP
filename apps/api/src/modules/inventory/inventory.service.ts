import type {
  CreateInventoryItemInput,
  CreateItemCategoryInput,
  CreateUnitInput,
  CreateWarehouseInput,
  ListInventoryItemsQuery,
  PaginationMeta,
  StockMovementActionInput,
} from '@revotek/shared';
import { recordAuditEvent } from '../audit/audit.service.js';
import { inventoryRepository } from './inventory.repository.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const inventoryService = {
  listCategories: () => inventoryRepository.listCategories(),
  createCategory: (input: CreateItemCategoryInput, meta: ActorMeta) =>
    inventoryRepository.createCategory(input, meta.actorUserId),

  listUnits: () => inventoryRepository.listUnits(),
  createUnit: (input: CreateUnitInput, meta: ActorMeta) =>
    inventoryRepository.createUnit(input, meta.actorUserId),

  listWarehouses: () => inventoryRepository.listWarehouses(),
  createWarehouse: (input: CreateWarehouseInput, meta: ActorMeta) =>
    inventoryRepository.createWarehouse(input, meta.actorUserId),

  async listItems(
    query: ListInventoryItemsQuery,
  ): Promise<{ items: Awaited<ReturnType<typeof inventoryRepository.listItems>>['items']; pagination: PaginationMeta }> {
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

  async createItem(input: CreateInventoryItemInput, meta: ActorMeta) {
    const created = await inventoryRepository.createItem(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'inventory.item_create',
      entityType: 'item',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  listLedger: () => inventoryRepository.listLedger(),

  async recordMovement(input: StockMovementActionInput, meta: ActorMeta) {
    const mov = await inventoryRepository.recordMovementTransaction(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `inventory.${input.movementType}`,
      entityType: 'stock_movement',
      entityId: mov?.id ?? null,
      afterData: mov,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return mov;
  },
};
