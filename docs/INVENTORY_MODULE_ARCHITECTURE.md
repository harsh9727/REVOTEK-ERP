# Revotek Elevators ERP — Inventory Management Architecture

## 1. Concurrency-Safe Double-Entry Stock Engine
- **Source of Truth**: Immutable `stock_movements` ledger (`idempotencyKey` unique nullable constraint prevents double-posting; reversals create compensating entries referencing `reversalOfMovementId`).
- **Warehouse Balances (`stock_balances`)**: Maintains `(itemId, warehouseId)` rows with `quantityOnHand` (good physical stock), `reservedQty`, `damagedQty`, and `inTransitOutQty`.
  - Formula: `availableQty = quantityOnHand - reservedQty`.
  - Locked with `INSERT ... ON CONFLICT DO NOTHING` + `SELECT ... FOR UPDATE` inside Drizzle transactions (ordered by UUID on multi-warehouse transfers to prevent deadlocks).
  - Weighted Average Cost (WAC): Updates `items.unitCost` and `stock_balances.avgUnitCost` atomically on verified inward transactions (`stock_in`, GRN verification, positive adjustment).

## 2. Integrated Operational Workflows
- **GRN Verification**: Extends `goods_receipts` + `goods_receipt_items` cleanly. Draft/Pending GRNs record ordered vs received/accepted/rejected/damaged quantities; verifying & posting posts accepted quantities via `stock_in` and damaged quantities into `damagedQty` quarantine without inflating available stock.
- **Material Issue & Return**: `inventory_material_issues` + `inventory_material_issue_items` and `inventory_material_returns` + `inventory_material_return_items` validate Employee, Customer, Site, Building, Elevator, Task, AMC Contract, and Complaint references. Workflow: `requested -> approved -> issued -> acknowledged -> closed` (with PDF Issue Slip export). Returns enforce `used + returned <= issued` and separate good returns (re-entering `quantityOnHand`) from damaged/defective/scrap quarantine.
- **Warehouse Transfers**: `inventory_stock_transfers` + items move dispatched quantities out of source `quantityOnHand` into destination `inTransit` until received (`partially_received` / `received`), preventing double-counting across warehouses.
- **Adjustments, Reservations, Serial/Batch & Tools**:
  - `inventory_stock_adjustments` require reason + approval before posting atomic `adjustment` ledger rows.
  - `inventory_reservations` lock `reservedQty` on `stock_balances` and support Release, Cancel, or Convert-to-Issue.
  - `inventory_serial_batches` track unique serial numbers and batches across main drives, motors, ARD, controllers, doors, and safety gear (`in_stock`, `reserved`, `issued`, `installed`, `under_repair`, `returned`, `damaged`, `scrapped`).
  - `inventory_tools` + `inventory_tool_assignments` track reusable tools independently of consumable stock deduction.

## 3. RBAC & Security
- Retains existing `inventory.read` / `inventory.write` and adds granular permissions (`inventory.view`, `inventory.create`, `inventory.update`, `inventory.archive`, `inventory.items.manage`, `inventory.categories.manage`, `inventory.warehouses.manage`, `inventory.stock.view`, `inventory.stock.inward`, `inventory.grn.manage`, `inventory.material.issue`, `inventory.material.return`, `inventory.transfer.manage`, `inventory.adjustment.manage`, `inventory.reservation.manage`, `inventory.tools.manage`, `inventory.approve`, `inventory.valuation.view`, `inventory.reports.view`, `inventory.reports.export`, `inventory.settings.manage`).
- Row-level scoping (`inventory.scope.ts`) restricts Technicians to their own issues, returns, tool assignments, and task-linked reservations.
