CREATE TYPE "public"."invoice_verification_status" AS ENUM('not_received', 'pending_verification', 'verified', 'discrepancy', 'rejected', 'sent_to_finance');--> statement-breakpoint
CREATE TYPE "public"."purchase_priority" AS ENUM('low', 'medium', 'high', 'urgent');--> statement-breakpoint
CREATE TYPE "public"."purchase_request_type" AS ENUM('general_purchase', 'inventory_replenishment', 'project_purchase', 'elevator_installation', 'amc_material_purchase', 'repair_breakdown', 'office_supplies', 'tools_equipment', 'emergency_purchase');--> statement-breakpoint
CREATE TYPE "public"."purchase_approval_decision" AS ENUM('pending', 'approved', 'rejected', 'sent_back');--> statement-breakpoint
CREATE TYPE "public"."purchase_budget_status" AS ENUM('draft', 'pending_approval', 'approved', 'rejected', 'revised');--> statement-breakpoint
CREATE TYPE "public"."purchase_quotation_status" AS ENUM('draft', 'submitted', 'selected', 'partially_selected', 'not_selected', 'expired');--> statement-breakpoint
CREATE TYPE "public"."purchase_rfq_status" AS ENUM('draft', 'sent', 'awaiting_response', 'partially_responded', 'fully_responded', 'closed', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."purchase_order_status" ADD VALUE IF NOT EXISTS 'sent_to_supplier' BEFORE 'partially_received';--> statement-breakpoint
ALTER TYPE "public"."purchase_order_status" ADD VALUE IF NOT EXISTS 'acknowledged' BEFORE 'partially_received';--> statement-breakpoint
ALTER TYPE "public"."purchase_order_status" ADD VALUE IF NOT EXISTS 'in_progress' BEFORE 'partially_received';--> statement-breakpoint
ALTER TYPE "public"."purchase_order_status" ADD VALUE IF NOT EXISTS 'closed' BEFORE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE IF NOT EXISTS 'purchases' BEFORE 'finance';--> statement-breakpoint
CREATE TABLE "purchase_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" varchar(48) NOT NULL,
	"entity_id" uuid NOT NULL,
	"reference_number" varchar(48) NOT NULL,
	"level" integer DEFAULT 1 NOT NULL,
	"approver_role_code" varchar(64) NOT NULL,
	"approver_user_id" uuid,
	"delegated_to_user_id" uuid,
	"department_id" uuid,
	"amount" numeric(14, 2),
	"decision" "purchase_approval_decision" DEFAULT 'pending' NOT NULL,
	"comments" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_budget_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"budget_id" uuid NOT NULL,
	"previous_amount" numeric(14, 2) NOT NULL,
	"new_amount" numeric(14, 2) NOT NULL,
	"remarks" text,
	"changed_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"budget_number" varchar(32) NOT NULL,
	"financial_year" varchar(16) NOT NULL,
	"department_id" uuid,
	"project_code" varchar(40),
	"project_name" varchar(160),
	"budget_category" varchar(120) NOT NULL,
	"allocated_amount" numeric(14, 2) NOT NULL,
	"notes" text,
	"status" "purchase_budget_status" DEFAULT 'pending_approval' NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_budgets_budget_number_unique" UNIQUE("budget_number")
);
--> statement-breakpoint
CREATE TABLE "purchase_order_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_order_id" uuid NOT NULL,
	"revision_number" integer NOT NULL,
	"amendment_reason" text NOT NULL,
	"previous_total" numeric(14, 2) NOT NULL,
	"new_total" numeric(14, 2) NOT NULL,
	"snapshot_json" text,
	"changed_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_reminder_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reminder_key" varchar(160) NOT NULL,
	"entity_type" varchar(48) NOT NULL,
	"entity_id" uuid NOT NULL,
	"trigger_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_reminder_logs_reminder_key_unique" UNIQUE("reminder_key")
);
--> statement-breakpoint
CREATE TABLE "purchase_request_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_request_id" uuid NOT NULL,
	"item_id" uuid,
	"item_name" varchar(180) NOT NULL,
	"description" text,
	"unit_id" uuid,
	"requested_quantity" numeric(14, 2) NOT NULL,
	"approved_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"ordered_quantity" numeric(14, 2) DEFAULT '0' NOT NULL,
	"estimated_unit_cost" numeric(14, 2) DEFAULT '0' NOT NULL,
	"remarks" text
);
--> statement-breakpoint
CREATE TABLE "purchase_rfq_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rfq_id" uuid NOT NULL,
	"item_id" uuid,
	"item_name" varchar(180) NOT NULL,
	"specification" text,
	"quantity" numeric(14, 2) NOT NULL,
	"unit_code" varchar(16) DEFAULT 'NOS' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_rfq_suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rfq_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"email_sent" boolean DEFAULT false NOT NULL,
	"email_sent_at" timestamp with time zone,
	"email_status_message" text,
	"response_status" varchar(32) DEFAULT 'pending' NOT NULL,
	"negotiation_remarks" text,
	"responded_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "purchase_rfqs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rfq_number" varchar(32) NOT NULL,
	"rfq_date" date NOT NULL,
	"submission_deadline" date NOT NULL,
	"required_delivery_date" date,
	"purchase_request_id" uuid,
	"warehouse_id" uuid,
	"delivery_location" text,
	"payment_terms" varchar(200),
	"warranty_requirements" text,
	"specifications" text,
	"terms_and_conditions" text,
	"attachment_media_id" uuid,
	"status" "purchase_rfq_status" DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_rfqs_rfq_number_unique" UNIQUE("rfq_number")
);
--> statement-breakpoint
CREATE TABLE "quotation_comparison_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comparison_id" uuid NOT NULL,
	"quotation_id" uuid NOT NULL,
	"quotation_item_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"item_id" uuid,
	"item_name" varchar(180) NOT NULL,
	"selected_quantity" numeric(14, 2) NOT NULL,
	"unit_price" numeric(14, 2) NOT NULL,
	"line_total" numeric(14, 2) NOT NULL,
	"is_lowest_price" boolean DEFAULT true NOT NULL,
	"selection_reason" text
);
--> statement-breakpoint
CREATE TABLE "quotation_comparisons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comparison_number" varchar(32) NOT NULL,
	"rfq_id" uuid,
	"purchase_request_id" uuid,
	"title" varchar(180) NOT NULL,
	"selection_notes" text,
	"status" varchar(32) DEFAULT 'pending_approval' NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quotation_comparisons_comparison_number_unique" UNIQUE("comparison_number")
);
--> statement-breakpoint
CREATE TABLE "supplier_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"evaluation_date" date NOT NULL,
	"quality_score" integer NOT NULL,
	"delivery_score" integer NOT NULL,
	"pricing_score" integer NOT NULL,
	"communication_score" integer NOT NULL,
	"support_score" integer NOT NULL,
	"overall_score" numeric(4, 2) NOT NULL,
	"remarks" text,
	"evaluator_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_quotation_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quotation_id" uuid NOT NULL,
	"item_id" uuid,
	"item_name" varchar(180) NOT NULL,
	"offered_quantity" numeric(14, 2) NOT NULL,
	"unit_price" numeric(14, 2) NOT NULL,
	"discount_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"tax_rate" numeric(5, 2) DEFAULT '18' NOT NULL,
	"tax_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"line_total" numeric(14, 2) NOT NULL,
	"remarks" text
);
--> statement-breakpoint
CREATE TABLE "supplier_quotations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quotation_code" varchar(32) NOT NULL,
	"rfq_id" uuid,
	"supplier_id" uuid NOT NULL,
	"quotation_number" varchar(64) NOT NULL,
	"quotation_date" date NOT NULL,
	"valid_until" date,
	"shipping_charges" numeric(14, 2) DEFAULT '0' NOT NULL,
	"additional_charges" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"delivery_days" integer DEFAULT 7 NOT NULL,
	"warranty_terms" text,
	"payment_terms" varchar(200),
	"supplier_remarks" text,
	"negotiation_notes" text,
	"attachment_media_id" uuid,
	"status" "purchase_quotation_status" DEFAULT 'submitted' NOT NULL,
	"is_selected" boolean DEFAULT false NOT NULL,
	"selection_locked" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_quotations_quotation_code_unique" UNIQUE("quotation_code")
);
--> statement-breakpoint
ALTER TYPE "public"."purchase_request_status" ADD VALUE IF NOT EXISTS 'submitted' BEFORE 'pending_approval';--> statement-breakpoint
ALTER TYPE "public"."purchase_request_status" ADD VALUE IF NOT EXISTS 'partially_converted' BEFORE 'converted';--> statement-breakpoint
ALTER TYPE "public"."purchase_request_status" ADD VALUE IF NOT EXISTS 'cancelled' AFTER 'rejected';--> statement-breakpoint
ALTER TABLE "purchase_returns" ALTER COLUMN "status" SET DATA TYPE varchar(32);--> statement-breakpoint
ALTER TABLE "purchase_returns" ALTER COLUMN "status" SET DEFAULT 'recorded';--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "pr_item_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "hsn_code" varchar(24);--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "discount_percent" numeric(5, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "taxable_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "gst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "additional_charges" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "rfq_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "quotation_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "warehouse_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "department_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "budget_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "budget_override_approved_by" uuid;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "budget_override_reason" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "project_code" varchar(40);--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "project_name" varchar(160);--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "supplier_contact" varchar(160);--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "billing_address" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "delivery_address" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "cgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "sgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "igst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "shipping_charges" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "other_charges" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "round_off_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "payment_terms" varchar(200);--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "delivery_terms" varchar(200);--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "warranty_terms" varchar(200);--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "quality_requirements" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "cancellation_terms" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "cancellation_reason" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "current_revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "acknowledged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "requested_by_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "request_type" "purchase_request_type" DEFAULT 'general_purchase' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "priority" "purchase_priority" DEFAULT 'medium' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "warehouse_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "project_code" varchar(40);--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "project_name" varchar(160);--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "site_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "building_name" varchar(120);--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "elevator_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "amc_contract_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "complaint_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "estimated_budget" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "justification" text;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "attachment_media_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "approval_remarks" text;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD COLUMN "revision_comments" text;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "grn_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "supplier_invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "reason_code" varchar(48) DEFAULT 'damaged_material' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "return_condition" varchar(120);--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "challan_number" varchar(80);--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "credit_note_reference" varchar(80);--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "supporting_media_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "stock_movement_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "approval_remarks" text;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "grn_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "other_charges" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "verification_status" "invoice_verification_status" DEFAULT 'pending_verification' NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "discrepancy_notes" text;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "attachment_media_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "verified_by" uuid;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "company_name" varchar(180);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "alternate_phone" varchar(24);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "pan_number" varchar(20);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "billing_address" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "shipping_address" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "state" varchar(80);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "city" varchar(80);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "pin_code" varchar(16);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "payment_terms" varchar(160);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "credit_period_days" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "bank_name" varchar(120);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "bank_account_number" varchar(40);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "bank_ifsc_code" varchar(20);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "bank_branch" varchar(120);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "supplier_category" varchar(120);--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "supplied_products_summary" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "rating" numeric(4, 2);--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "purchase_workflow_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_approvals" ADD CONSTRAINT "purchase_approvals_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_budget_revisions" ADD CONSTRAINT "purchase_budget_revisions_budget_id_purchase_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."purchase_budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_budgets" ADD CONSTRAINT "purchase_budgets_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_revisions" ADD CONSTRAINT "purchase_order_revisions_purchase_order_id_purchase_orders_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_request_items" ADD CONSTRAINT "purchase_request_items_purchase_request_id_purchase_requests_id_fk" FOREIGN KEY ("purchase_request_id") REFERENCES "public"."purchase_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_request_items" ADD CONSTRAINT "purchase_request_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_request_items" ADD CONSTRAINT "purchase_request_items_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_rfq_items" ADD CONSTRAINT "purchase_rfq_items_rfq_id_purchase_rfqs_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."purchase_rfqs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_rfq_items" ADD CONSTRAINT "purchase_rfq_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_rfq_suppliers" ADD CONSTRAINT "purchase_rfq_suppliers_rfq_id_purchase_rfqs_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."purchase_rfqs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_rfq_suppliers" ADD CONSTRAINT "purchase_rfq_suppliers_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_rfqs" ADD CONSTRAINT "purchase_rfqs_purchase_request_id_purchase_requests_id_fk" FOREIGN KEY ("purchase_request_id") REFERENCES "public"."purchase_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_rfqs" ADD CONSTRAINT "purchase_rfqs_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_comparison_items" ADD CONSTRAINT "quotation_comparison_items_comparison_id_quotation_comparisons_id_fk" FOREIGN KEY ("comparison_id") REFERENCES "public"."quotation_comparisons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_comparison_items" ADD CONSTRAINT "quotation_comparison_items_quotation_id_supplier_quotations_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."supplier_quotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_comparison_items" ADD CONSTRAINT "quotation_comparison_items_quotation_item_id_supplier_quotation_items_id_fk" FOREIGN KEY ("quotation_item_id") REFERENCES "public"."supplier_quotation_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_comparison_items" ADD CONSTRAINT "quotation_comparison_items_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_comparison_items" ADD CONSTRAINT "quotation_comparison_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_comparisons" ADD CONSTRAINT "quotation_comparisons_rfq_id_purchase_rfqs_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."purchase_rfqs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_comparisons" ADD CONSTRAINT "quotation_comparisons_purchase_request_id_purchase_requests_id_fk" FOREIGN KEY ("purchase_request_id") REFERENCES "public"."purchase_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_evaluations" ADD CONSTRAINT "supplier_evaluations_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotation_items" ADD CONSTRAINT "supplier_quotation_items_quotation_id_supplier_quotations_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."supplier_quotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotation_items" ADD CONSTRAINT "supplier_quotation_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotations" ADD CONSTRAINT "supplier_quotations_rfq_id_purchase_rfqs_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."purchase_rfqs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotations" ADD CONSTRAINT "supplier_quotations_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_purchase_approvals_entity" ON "purchase_approvals" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "idx_purchase_approvals_decision" ON "purchase_approvals" USING btree ("decision");--> statement-breakpoint
CREATE INDEX "idx_purchase_budgets_fy" ON "purchase_budgets" USING btree ("financial_year");--> statement-breakpoint
CREATE INDEX "idx_po_revisions_po" ON "purchase_order_revisions" USING btree ("purchase_order_id");--> statement-breakpoint
CREATE INDEX "idx_purchase_reminder_entity" ON "purchase_reminder_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "idx_pr_items_pr" ON "purchase_request_items" USING btree ("purchase_request_id");--> statement-breakpoint
CREATE INDEX "idx_rfq_status" ON "purchase_rfqs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_supplier_evals_supplier" ON "supplier_evaluations" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "idx_sup_quote_supplier" ON "supplier_quotations" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "idx_sup_quote_rfq" ON "supplier_quotations" USING btree ("rfq_id");--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_requested_by_employee_id_employees_id_fk" FOREIGN KEY ("requested_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_complaint_id_service_complaints_id_fk" FOREIGN KEY ("complaint_id") REFERENCES "public"."service_complaints"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_grn_id_goods_receipts_id_fk" FOREIGN KEY ("grn_id") REFERENCES "public"."goods_receipts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_supplier_invoice_id_supplier_invoices_id_fk" FOREIGN KEY ("supplier_invoice_id") REFERENCES "public"."supplier_invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_grn_id_goods_receipts_id_fk" FOREIGN KEY ("grn_id") REFERENCES "public"."goods_receipts"("id") ON DELETE set null ON UPDATE no action;