CREATE TYPE "public"."inventory_tracking_type" AS ENUM('quantity', 'serial', 'batch');--> statement-breakpoint
CREATE TYPE "public"."inventory_warehouse_type" AS ENUM('main', 'regional', 'site_store', 'service_van', 'quarantine');--> statement-breakpoint
CREATE TYPE "public"."inv_adjustment_reason" AS ENUM('physical_stock_difference', 'data_entry_correction', 'damaged_material', 'lost_material', 'expired_material', 'opening_stock_correction', 'other');--> statement-breakpoint
CREATE TYPE "public"."inv_adjustment_status" AS ENUM('pending_approval', 'approved', 'rejected', 'reversed');--> statement-breakpoint
CREATE TYPE "public"."inv_issue_status" AS ENUM('requested', 'approved', 'rejected', 'partially_issued', 'issued', 'acknowledged', 'closed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."inv_issue_type" AS ENUM('employee', 'technician', 'project', 'site', 'amc_service', 'repair', 'installation', 'emergency_breakdown');--> statement-breakpoint
CREATE TYPE "public"."inv_reservation_status" AS ENUM('active', 'partially_issued', 'converted', 'released', 'expired', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."inv_return_condition" AS ENUM('good', 'damaged', 'defective', 'under_inspection', 'scrap');--> statement-breakpoint
CREATE TYPE "public"."inv_return_status" AS ENUM('pending_verification', 'verified', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."inv_serial_status" AS ENUM('in_stock', 'reserved', 'issued', 'installed', 'under_repair', 'returned', 'damaged', 'scrapped');--> statement-breakpoint
CREATE TYPE "public"."inv_tool_status" AS ENUM('available', 'assigned', 'under_maintenance', 'damaged', 'lost', 'retired');--> statement-breakpoint
CREATE TYPE "public"."inv_transfer_status" AS ENUM('draft', 'pending_approval', 'approved', 'dispatched', 'partially_received', 'received', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."grn_status" AS ENUM('draft', 'pending_verification', 'partially_received', 'fully_received', 'rejected', 'completed');--> statement-breakpoint
CREATE TABLE "inventory_material_issue_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"material_issue_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"requested_quantity" numeric(14, 2) NOT NULL,
	"approved_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"issued_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"used_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"returned_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"damaged_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(14, 2) DEFAULT '0' NOT NULL,
	"serial_number" varchar(80),
	"batch_number" varchar(80),
	"movement_id" uuid,
	"remarks" text
);
--> statement-breakpoint
CREATE TABLE "inventory_material_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"issue_number" varchar(32) NOT NULL,
	"issue_type" "inv_issue_type" DEFAULT 'technician' NOT NULL,
	"issue_date" date NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"employee_id" uuid,
	"department_id" uuid,
	"customer_id" uuid,
	"site_id" uuid,
	"building_name" varchar(120),
	"elevator_id" uuid,
	"task_id" uuid,
	"amc_contract_id" uuid,
	"complaint_id" uuid,
	"purpose" text NOT NULL,
	"remarks" text,
	"attachment_media_id" uuid,
	"status" "inv_issue_status" DEFAULT 'requested' NOT NULL,
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"issued_by_user_id" uuid,
	"issued_at" timestamp with time zone,
	"acknowledged_by_employee_id" uuid,
	"acknowledged_at" timestamp with time zone,
	"acknowledgement_remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_material_issues_issue_number_unique" UNIQUE("issue_number")
);
--> statement-breakpoint
CREATE TABLE "inventory_material_return_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"material_return_id" uuid NOT NULL,
	"issue_item_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"used_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"return_quantity" numeric(14, 2) NOT NULL,
	"condition" "inv_return_condition" DEFAULT 'good' NOT NULL,
	"serial_number" varchar(80),
	"movement_id" uuid,
	"remarks" text
);
--> statement-breakpoint
CREATE TABLE "inventory_material_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"return_number" varchar(32) NOT NULL,
	"material_issue_id" uuid NOT NULL,
	"return_date" date NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"employee_id" uuid,
	"reason" text NOT NULL,
	"photo_media_id" uuid,
	"remarks" text,
	"status" "inv_return_status" DEFAULT 'pending_verification' NOT NULL,
	"verified_by_user_id" uuid,
	"verified_at" timestamp with time zone,
	"verification_remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_material_returns_return_number_unique" UNIQUE("return_number")
);
--> statement-breakpoint
CREATE TABLE "inventory_reminder_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reminder_key" varchar(160) NOT NULL,
	"entity_type" varchar(48) NOT NULL,
	"entity_id" uuid NOT NULL,
	"trigger_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_reminder_logs_reminder_key_unique" UNIQUE("reminder_key")
);
--> statement-breakpoint
CREATE TABLE "inventory_reservation_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reservation_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"required_quantity" numeric(14, 2) NOT NULL,
	"issued_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"released_quantity" numeric(14, 2) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reservation_number" varchar(32) NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"task_id" uuid,
	"customer_id" uuid,
	"site_id" uuid,
	"elevator_id" uuid,
	"expected_usage_date" date,
	"expiry_date" date,
	"status" "inv_reservation_status" DEFAULT 'active' NOT NULL,
	"notes" text,
	"approved_by_user_id" uuid,
	"converted_issue_id" uuid,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_reservations_reservation_number_unique" UNIQUE("reservation_number")
);
--> statement-breakpoint
CREATE TABLE "inventory_serial_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"serial_number" varchar(80),
	"batch_number" varchar(80),
	"warehouse_id" uuid,
	"supplier_id" uuid,
	"assigned_employee_id" uuid,
	"customer_id" uuid,
	"site_id" uuid,
	"elevator_id" uuid,
	"manufacturing_date" date,
	"purchase_date" date,
	"installation_date" date,
	"warranty_start_date" date,
	"warranty_end_date" date,
	"status" "inv_serial_status" DEFAULT 'in_stock' NOT NULL,
	"lifecycle_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_stock_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adjustment_number" varchar(32) NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"system_quantity" numeric(14, 2) NOT NULL,
	"physical_quantity" numeric(14, 2) NOT NULL,
	"difference_quantity" numeric(14, 2) NOT NULL,
	"reason_code" "inv_adjustment_reason" NOT NULL,
	"reason_notes" text NOT NULL,
	"attachment_media_id" uuid,
	"status" "inv_adjustment_status" DEFAULT 'pending_approval' NOT NULL,
	"movement_id" uuid,
	"reversal_movement_id" uuid,
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"decision_remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_stock_adjustments_adjustment_number_unique" UNIQUE("adjustment_number")
);
--> statement-breakpoint
CREATE TABLE "inventory_stock_transfer_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transfer_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"transfer_quantity" numeric(14, 2) NOT NULL,
	"received_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"damaged_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"shortage_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"serial_number" varchar(80),
	"batch_number" varchar(80),
	"out_movement_id" uuid,
	"in_movement_id" uuid
);
--> statement-breakpoint
CREATE TABLE "inventory_stock_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transfer_number" varchar(32) NOT NULL,
	"source_warehouse_id" uuid NOT NULL,
	"destination_warehouse_id" uuid NOT NULL,
	"transfer_date" date NOT NULL,
	"transport_details" varchar(300),
	"remarks" text,
	"attachment_media_id" uuid,
	"status" "inv_transfer_status" DEFAULT 'pending_approval' NOT NULL,
	"approved_by_user_id" uuid,
	"dispatched_by_user_id" uuid,
	"dispatched_at" timestamp with time zone,
	"received_by_user_id" uuid,
	"received_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_stock_transfers_transfer_number_unique" UNIQUE("transfer_number")
);
--> statement-breakpoint
CREATE TABLE "inventory_tool_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tool_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"issued_date" date NOT NULL,
	"expected_return_date" date,
	"actual_return_date" date,
	"condition_on_issue" varchar(80) DEFAULT 'Good' NOT NULL,
	"condition_on_return" varchar(80),
	"is_returned" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_tools" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tool_code" varchar(32) NOT NULL,
	"tool_name" varchar(160) NOT NULL,
	"category_name" varchar(100),
	"serial_number" varchar(80),
	"purchase_date" date,
	"purchase_cost" numeric(14, 2) DEFAULT '0' NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"assigned_employee_id" uuid,
	"issue_date" date,
	"expected_return_date" date,
	"actual_return_date" date,
	"condition" varchar(80) DEFAULT 'Good' NOT NULL,
	"next_maintenance_date" date,
	"repair_notes" text,
	"status" "inv_tool_status" DEFAULT 'available' NOT NULL,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_tools_tool_code_unique" UNIQUE("tool_code")
);
--> statement-breakpoint
ALTER TABLE "item_categories" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "item_categories" ADD COLUMN "sort_order" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "subcategory_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "brand" varchar(100);--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "model_number" varchar(100);--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "hsn_code" varchar(24);--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "gst_rate_percent" numeric(5, 2) DEFAULT '18' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "barcode" varchar(80);--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "min_stock" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "max_stock" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "selling_price" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "preferred_supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "image_media_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "warranty_months" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "tracking_type" "inventory_tracking_type" DEFAULT 'quantity' NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD COLUMN "reserved_qty" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD COLUMN "damaged_qty" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD COLUMN "in_transit_qty" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD COLUMN "avg_unit_cost" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "idempotency_key" varchar(120);--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "sub_type" varchar(48);--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "employee_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "site_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "elevator_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "amc_contract_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "entity_type" varchar(48);--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "entity_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "serial_number" varchar(80);--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "batch_number" varchar(80);--> statement-breakpoint
ALTER TABLE "warehouses" ADD COLUMN "warehouse_type" "inventory_warehouse_type" DEFAULT 'main' NOT NULL;--> statement-breakpoint
ALTER TABLE "warehouses" ADD COLUMN "contact_person" varchar(120);--> statement-breakpoint
ALTER TABLE "warehouses" ADD COLUMN "contact_number" varchar(30);--> statement-breakpoint
ALTER TABLE "warehouses" ADD COLUMN "manager_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "warehouses" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD COLUMN "ordered_quantity" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD COLUMN "accepted_quantity" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD COLUMN "rejected_quantity" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD COLUMN "damaged_quantity" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD COLUMN "pending_quantity" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD COLUMN "batch_number" varchar(80);--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD COLUMN "serial_numbers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD COLUMN "unit_cost" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD COLUMN "remarks" text;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD COLUMN "supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD COLUMN "invoice_reference" varchar(80);--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD COLUMN "warranty_summary" varchar(300);--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD COLUMN "attachment_media_id" uuid;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD COLUMN "status" "grn_status" DEFAULT 'completed' NOT NULL;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD COLUMN "verified_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD COLUMN "rejection_reason" text;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "inventory_workflow_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_material_issue_items" ADD CONSTRAINT "inventory_material_issue_items_material_issue_id_inventory_material_issues_id_fk" FOREIGN KEY ("material_issue_id") REFERENCES "public"."inventory_material_issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issue_items" ADD CONSTRAINT "inventory_material_issue_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issue_items" ADD CONSTRAINT "inventory_material_issue_items_movement_id_stock_movements_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issues" ADD CONSTRAINT "inventory_material_issues_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issues" ADD CONSTRAINT "inventory_material_issues_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issues" ADD CONSTRAINT "inventory_material_issues_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issues" ADD CONSTRAINT "inventory_material_issues_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issues" ADD CONSTRAINT "inventory_material_issues_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issues" ADD CONSTRAINT "inventory_material_issues_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issues" ADD CONSTRAINT "inventory_material_issues_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issues" ADD CONSTRAINT "inventory_material_issues_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_issues" ADD CONSTRAINT "inventory_material_issues_complaint_id_service_complaints_id_fk" FOREIGN KEY ("complaint_id") REFERENCES "public"."service_complaints"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_return_items" ADD CONSTRAINT "inventory_material_return_items_material_return_id_inventory_material_returns_id_fk" FOREIGN KEY ("material_return_id") REFERENCES "public"."inventory_material_returns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_return_items" ADD CONSTRAINT "inventory_material_return_items_issue_item_id_inventory_material_issue_items_id_fk" FOREIGN KEY ("issue_item_id") REFERENCES "public"."inventory_material_issue_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_return_items" ADD CONSTRAINT "inventory_material_return_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_return_items" ADD CONSTRAINT "inventory_material_return_items_movement_id_stock_movements_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_returns" ADD CONSTRAINT "inventory_material_returns_material_issue_id_inventory_material_issues_id_fk" FOREIGN KEY ("material_issue_id") REFERENCES "public"."inventory_material_issues"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_returns" ADD CONSTRAINT "inventory_material_returns_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_material_returns" ADD CONSTRAINT "inventory_material_returns_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reservation_items" ADD CONSTRAINT "inventory_reservation_items_reservation_id_inventory_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."inventory_reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reservation_items" ADD CONSTRAINT "inventory_reservation_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_serial_batches" ADD CONSTRAINT "inventory_serial_batches_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_serial_batches" ADD CONSTRAINT "inventory_serial_batches_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_serial_batches" ADD CONSTRAINT "inventory_serial_batches_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_serial_batches" ADD CONSTRAINT "inventory_serial_batches_assigned_employee_id_employees_id_fk" FOREIGN KEY ("assigned_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_serial_batches" ADD CONSTRAINT "inventory_serial_batches_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_serial_batches" ADD CONSTRAINT "inventory_serial_batches_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_serial_batches" ADD CONSTRAINT "inventory_serial_batches_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_stock_adjustments" ADD CONSTRAINT "inventory_stock_adjustments_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_stock_adjustments" ADD CONSTRAINT "inventory_stock_adjustments_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_stock_adjustments" ADD CONSTRAINT "inventory_stock_adjustments_movement_id_stock_movements_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_stock_transfer_items" ADD CONSTRAINT "inventory_stock_transfer_items_transfer_id_inventory_stock_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "public"."inventory_stock_transfers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_stock_transfer_items" ADD CONSTRAINT "inventory_stock_transfer_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_stock_transfers" ADD CONSTRAINT "inventory_stock_transfers_source_warehouse_id_warehouses_id_fk" FOREIGN KEY ("source_warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_stock_transfers" ADD CONSTRAINT "inventory_stock_transfers_destination_warehouse_id_warehouses_id_fk" FOREIGN KEY ("destination_warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_tool_assignments" ADD CONSTRAINT "inventory_tool_assignments_tool_id_inventory_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."inventory_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_tool_assignments" ADD CONSTRAINT "inventory_tool_assignments_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_tool_assignments" ADD CONSTRAINT "inventory_tool_assignments_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_tools" ADD CONSTRAINT "inventory_tools_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_tools" ADD CONSTRAINT "inventory_tools_assigned_employee_id_employees_id_fk" FOREIGN KEY ("assigned_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_inv_issue_items_issue" ON "inventory_material_issue_items" USING btree ("material_issue_id");--> statement-breakpoint
CREATE INDEX "idx_inv_issues_status" ON "inventory_material_issues" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_inv_issues_emp" ON "inventory_material_issues" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "idx_inv_issues_wh" ON "inventory_material_issues" USING btree ("warehouse_id");--> statement-breakpoint
CREATE INDEX "idx_inv_returns_issue" ON "inventory_material_returns" USING btree ("material_issue_id");--> statement-breakpoint
CREATE INDEX "idx_inv_reminder_entity" ON "inventory_reminder_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "idx_inv_reservations_status" ON "inventory_reservations" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_inv_item_serial_number" ON "inventory_serial_batches" USING btree ("item_id","serial_number");--> statement-breakpoint
CREATE INDEX "idx_inv_serial_status" ON "inventory_serial_batches" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_inv_adjustments_status" ON "inventory_stock_adjustments" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_inv_transfers_status" ON "inventory_stock_transfers" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_inv_tool_assign_tool" ON "inventory_tool_assignments" USING btree ("tool_id");--> statement-breakpoint
CREATE INDEX "idx_inv_tools_status" ON "inventory_tools" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_inv_tools_emp" ON "inventory_tools" USING btree ("assigned_employee_id");--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_items_barcode" ON "items" USING btree ("barcode");--> statement-breakpoint
CREATE INDEX "idx_stock_movements_entity" ON "stock_movements" USING btree ("entity_type","entity_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_idempotency_key_unique" UNIQUE("idempotency_key");