# Revotek Elevators ERP — Inventory Management Module Audit Report

## 1. Existing Implementation Summary
- **Existing Schema (`apps/api/src/db/schema/inventory.ts`)**: `item_categories`, `units`, `warehouses`, `items`, `stock_balances` (stores only `quantity_on_hand`), `stock_movements` (`stock_movement_type` enum: `stock_in`, `stock_out`, `transfer_out`, `transfer_in`, `allocation`, `adjustment`, `reversal`).
- **Purchases Schema & Module (`purchases.ts`, `purchases.repository.ts`)**: `suppliers`, `purchase_requests`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices`, `purchase_returns`.
- **Cross-Module Touchpoints**: `tasks-field.ts` (`task_material_requests`), `hr-lifecycle.ts` (`employee_asset_allocations`), `reports.repository.ts`, `record-export.service.ts`, `notifications.repository.ts`.
- **Existing Frontend (`apps/admin/src/features/inventory/`)**: `InventoryItemsPage.tsx`, `InventoryMovementsPage.tsx`, `InventorySetupPage.tsx` covering 10 routes.

## 2. Bugs, Concurrency Risks & Gaps Identified
1. **Race Conditions & Un-locked Stock Updates**: `applyStockMovementInTx()` computes balance in JS without `SELECT ... FOR UPDATE` or conflict-safe `INSERT ... ON CONFLICT DO NOTHING`, and uses `count(*) + 1` for `ITEM-`/`STK-`/`GRN-`/`PO-` numbering instead of `pg_advisory_xact_lock`.
2. **Broken Frontend/Backend Routes**: UI calls `PATCH/DELETE /inventory/items/:id`, `/categories/:id`, `/units/:id`, `/warehouses/:id` (`crud-ops` fallback has partial bugs: ignores `code` updates, incomplete delete checks on `targetWarehouseId`/`purchaseReturns`/`taskMaterialRequests`).
3. **Missing Multi-Warehouse Stock Reservation / Damaged / In-Transit Buckets**: `stock_balances` has no `reserved_qty`, `damaged_qty`, or `in_transit_qty`; no reservation engine exists.
4. **Incomplete Purchase GRN Verification**: `goods_receipts` posts stock directly without draft/pending-verification/accepted/rejected/damaged segregation.
5. **Missing Operational Workflows**: No standalone Material Issues (with acknowledgement & slip PDF), Material Returns (condition/quarantine tracking), Warehouse Transfers with in-transit & partial receipt, Stock Adjustments with approval & reversal, Serial/Batch lifecycle tracking, Tools & Equipment management, Purchase-from-Low-Stock PR links, Inventory Valuation costing method (WAC), Dashboard, 18+ Reports, or Settings.
6. **Valuation & Integration Gaps**: `items.unit_cost` never updates via Weighted Average Cost on inflows; `consumeAndReturnMaterial` overwrites rather than accumulates partial returns; `notifications.repository.ts` checks only the first 20 items (`slice(0, 20)`) and lacks granular alert categories/deduplication.
7. **Security & RBAC Gaps**: Only 2 inventory permissions (`inventory.read`, `inventory.write`) exist; missing granular store/warehouse/valuation/approval/export permissions and technician record scoping (`inventory.scope.ts`).
