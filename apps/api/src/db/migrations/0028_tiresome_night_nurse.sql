ALTER TYPE "public"."expense_status" ADD VALUE IF NOT EXISTS 'draft' BEFORE 'pending';--> statement-breakpoint
ALTER TYPE "public"."expense_status" ADD VALUE IF NOT EXISTS 'submitted' BEFORE 'pending';--> statement-breakpoint
ALTER TYPE "public"."expense_status" ADD VALUE IF NOT EXISTS 'pending_approval' BEFORE 'approved';--> statement-breakpoint
ALTER TYPE "public"."expense_status" ADD VALUE IF NOT EXISTS 'partially_paid';--> statement-breakpoint
ALTER TYPE "public"."expense_status" ADD VALUE IF NOT EXISTS 'fully_paid';--> statement-breakpoint
ALTER TYPE "public"."expense_status" ADD VALUE IF NOT EXISTS 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."payment_mode" ADD VALUE IF NOT EXISTS 'neft';--> statement-breakpoint
ALTER TYPE "public"."payment_mode" ADD VALUE IF NOT EXISTS 'rtgs';--> statement-breakpoint
ALTER TYPE "public"."payment_mode" ADD VALUE IF NOT EXISTS 'imps';--> statement-breakpoint
ALTER TYPE "public"."payment_mode" ADD VALUE IF NOT EXISTS 'other';--> statement-breakpoint
CREATE TABLE "finance_account_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(120) NOT NULL,
	"group_type" varchar(32) NOT NULL,
	"normal_balance" varchar(12) NOT NULL,
	"is_system" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_account_groups_code_unique" UNIQUE("code"),
	CONSTRAINT "finance_account_groups_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "finance_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(160) NOT NULL,
	"group_id" uuid,
	"group_type" varchar(32) NOT NULL,
	"account_nature" varchar(24) DEFAULT 'ledger' NOT NULL,
	"bank_name" varchar(120),
	"account_number" varchar(40),
	"ifsc_code" varchar(20),
	"branch_name" varchar(120),
	"opening_balance" numeric(14, 2) DEFAULT '0' NOT NULL,
	"opening_balance_type" varchar(10) DEFAULT 'debit' NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_accounts_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "finance_approval_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" varchar(40) NOT NULL,
	"entity_id" uuid NOT NULL,
	"reference_number" varchar(40) NOT NULL,
	"stage_level" integer DEFAULT 1 NOT NULL,
	"approver_role_code" varchar(64) NOT NULL,
	"assigned_user_id" uuid,
	"delegated_to_user_id" uuid,
	"amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"decision" varchar(24) DEFAULT 'pending' NOT NULL,
	"is_emergency" boolean DEFAULT false NOT NULL,
	"comments" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_bank_reconciliation_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reconciliation_id" uuid NOT NULL,
	"txn_date" date NOT NULL,
	"reference_no" varchar(100),
	"description" varchar(300) NOT NULL,
	"debit_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"credit_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"is_matched" boolean DEFAULT false NOT NULL,
	"matched_journal_entry_id" uuid,
	"duplicate_signature" varchar(120)
);
--> statement-breakpoint
CREATE TABLE "finance_bank_reconciliations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reconciliation_number" varchar(32) NOT NULL,
	"account_id" uuid NOT NULL,
	"statement_from_date" date NOT NULL,
	"statement_to_date" date NOT NULL,
	"statement_closing_balance" numeric(14, 2) NOT NULL,
	"status" varchar(24) DEFAULT 'in_progress' NOT NULL,
	"reconciled_by" uuid,
	"reconciled_at" timestamp with time zone,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_bank_reconciliations_reconciliation_number_unique" UNIQUE("reconciliation_number")
);
--> statement-breakpoint
CREATE TABLE "finance_budget_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"budget_id" uuid NOT NULL,
	"previous_amount" numeric(14, 2) NOT NULL,
	"new_amount" numeric(14, 2) NOT NULL,
	"reason" text NOT NULL,
	"is_override" boolean DEFAULT false NOT NULL,
	"approved_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"budget_number" varchar(32) NOT NULL,
	"financial_year" varchar(16) NOT NULL,
	"period_month" integer,
	"scope_type" varchar(32) NOT NULL,
	"department_id" uuid,
	"expense_category_id" uuid,
	"amc_contract_id" uuid,
	"project_code" varchar(64),
	"allocated_amount" numeric(14, 2) NOT NULL,
	"status" varchar(24) DEFAULT 'pending_approval' NOT NULL,
	"notes" text,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_budgets_budget_number_unique" UNIQUE("budget_number")
);
--> statement-breakpoint
CREATE TABLE "finance_credit_debit_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"note_number" varchar(32) NOT NULL,
	"note_type" varchar(32) NOT NULL,
	"note_date" date NOT NULL,
	"financial_year" varchar(16) NOT NULL,
	"customer_id" uuid,
	"supplier_id" uuid,
	"original_invoice_document_id" uuid,
	"original_supplier_invoice_id" uuid,
	"taxable_amount" numeric(14, 2) NOT NULL,
	"gst_rate_percent" numeric(5, 2) DEFAULT '18' NOT NULL,
	"cgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"sgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"igst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total_amount" numeric(14, 2) NOT NULL,
	"is_interstate" boolean DEFAULT false NOT NULL,
	"reason" text NOT NULL,
	"refund_reference" varchar(80),
	"status" varchar(24) DEFAULT 'draft' NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_credit_debit_notes_note_number_unique" UNIQUE("note_number")
);
--> statement-breakpoint
CREATE TABLE "finance_follow_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"party_type" varchar(20) NOT NULL,
	"customer_id" uuid,
	"supplier_id" uuid,
	"invoice_document_id" uuid,
	"supplier_invoice_id" uuid,
	"follow_up_date" date NOT NULL,
	"next_follow_up_date" date,
	"priority" varchar(20) DEFAULT 'normal' NOT NULL,
	"remarks" text NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_incomes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"income_number" varchar(32) NOT NULL,
	"category" varchar(64) NOT NULL,
	"subcategory" varchar(100),
	"income_date" date NOT NULL,
	"customer_id" uuid,
	"site_id" uuid,
	"elevator_id" uuid,
	"amc_contract_id" uuid,
	"project_code" varchar(64),
	"service_complaint_id" uuid,
	"invoice_document_id" uuid,
	"amount" numeric(14, 2) NOT NULL,
	"discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"taxable_amount" numeric(14, 2) NOT NULL,
	"gst_rate_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"cgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"sgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"igst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total_amount" numeric(14, 2) NOT NULL,
	"received_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"payment_mode" "payment_mode" DEFAULT 'bank_transfer' NOT NULL,
	"account_id" uuid,
	"transaction_ref" varchar(100),
	"description" text NOT NULL,
	"attachment_media_id" uuid,
	"status" varchar(32) DEFAULT 'draft' NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"cancellation_reason" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "finance_incomes_income_number_unique" UNIQUE("income_number")
);
--> statement-breakpoint
CREATE TABLE "finance_journal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voucher_number" varchar(32) NOT NULL,
	"voucher_type" varchar(24) NOT NULL,
	"entry_date" date NOT NULL,
	"financial_year" varchar(16) NOT NULL,
	"narration" text NOT NULL,
	"total_debit" numeric(14, 2) NOT NULL,
	"total_credit" numeric(14, 2) NOT NULL,
	"status" varchar(24) DEFAULT 'draft' NOT NULL,
	"source_module" varchar(40),
	"source_entity_type" varchar(64),
	"source_entity_id" uuid,
	"idempotency_key" varchar(120),
	"reversed_of_journal_id" uuid,
	"reversal_reason" text,
	"posted_by" uuid,
	"posted_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_journal_entries_voucher_number_unique" UNIQUE("voucher_number")
);
--> statement-breakpoint
CREATE TABLE "finance_journal_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"journal_entry_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"customer_id" uuid,
	"supplier_id" uuid,
	"debit_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"credit_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"description" varchar(240)
);
--> statement-breakpoint
CREATE TABLE "finance_payment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"invoice_document_id" uuid NOT NULL,
	"allocated_amount" numeric(14, 2) NOT NULL,
	"allocation_date" date NOT NULL,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_recurring_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid NOT NULL,
	"execution_date" date NOT NULL,
	"status" varchar(24) NOT NULL,
	"generated_entity_type" varchar(40),
	"generated_entity_id" uuid,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_recurring_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_code" varchar(32) NOT NULL,
	"title" varchar(180) NOT NULL,
	"direction" varchar(24) NOT NULL,
	"frequency" varchar(24) NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"next_execution_date" date NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"gst_rate_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"customer_id" uuid,
	"supplier_id" uuid,
	"expense_category_id" uuid,
	"income_category" varchar(64),
	"auto_approve" boolean DEFAULT false NOT NULL,
	"is_paused" boolean DEFAULT false NOT NULL,
	"description" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_recurring_templates_template_code_unique" UNIQUE("template_code")
);
--> statement-breakpoint
CREATE TABLE "finance_reminder_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reminder_key" varchar(160) NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_reminder_logs_reminder_key_unique" UNIQUE("reminder_key")
);
--> statement-breakpoint
CREATE TABLE "finance_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"config_key" varchar(40) DEFAULT 'default' NOT NULL,
	"company_legal_name" varchar(180) NOT NULL,
	"company_gstin" varchar(24) DEFAULT '' NOT NULL,
	"company_pan" varchar(20) DEFAULT '' NOT NULL,
	"company_state_code" varchar(4) DEFAULT '24' NOT NULL,
	"company_state_name" varchar(80) DEFAULT 'Gujarat' NOT NULL,
	"company_address" text DEFAULT '' NOT NULL,
	"financial_year" varchar(16) DEFAULT 'FY2026-27' NOT NULL,
	"financial_year_start_month" integer DEFAULT 4 NOT NULL,
	"currency_code" varchar(6) DEFAULT 'INR' NOT NULL,
	"rounding_policy" varchar(24) DEFAULT 'half_up' NOT NULL,
	"invoice_prefix" varchar(16) DEFAULT 'INV-' NOT NULL,
	"receipt_prefix" varchar(16) DEFAULT 'RCPT-' NOT NULL,
	"payment_voucher_prefix" varchar(16) DEFAULT 'SPAY-' NOT NULL,
	"journal_voucher_prefix" varchar(16) DEFAULT 'JV-' NOT NULL,
	"credit_note_prefix" varchar(16) DEFAULT 'CN-' NOT NULL,
	"debit_note_prefix" varchar(16) DEFAULT 'DN-' NOT NULL,
	"income_prefix" varchar(16) DEFAULT 'INC-' NOT NULL,
	"expense_prefix" varchar(16) DEFAULT 'EXP-' NOT NULL,
	"default_gst_rate_percent" numeric(5, 2) DEFAULT '18.00' NOT NULL,
	"default_payment_terms" varchar(160) DEFAULT 'Net 30 Days' NOT NULL,
	"default_credit_period_days" integer DEFAULT 30 NOT NULL,
	"default_invoice_terms" text DEFAULT '' NOT NULL,
	"default_receipt_notes" text DEFAULT '' NOT NULL,
	"allow_self_approval" boolean DEFAULT false NOT NULL,
	"level1_approval_limit" numeric(14, 2) DEFAULT '25000.00' NOT NULL,
	"level2_approval_limit" numeric(14, 2) DEFAULT '100000.00' NOT NULL,
	"require_approval_for_expenses" boolean DEFAULT true NOT NULL,
	"require_approval_for_invoices" boolean DEFAULT false NOT NULL,
	"require_approval_for_supplier_payments" boolean DEFAULT false NOT NULL,
	"enable_overdue_payment_alerts" boolean DEFAULT true NOT NULL,
	"overdue_reminder_days_before" integer DEFAULT 3 NOT NULL,
	"auto_post_approved_journals" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_settings_config_key_unique" UNIQUE("config_key")
);
--> statement-breakpoint
CREATE TABLE "finance_supplier_payment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"supplier_invoice_id" uuid NOT NULL,
	"allocated_amount" numeric(14, 2) NOT NULL,
	"allocation_date" date NOT NULL,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_tax_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hsn_sac_code" varchar(20) NOT NULL,
	"description" varchar(200) NOT NULL,
	"gst_rate_percent" numeric(5, 2) NOT NULL,
	"cgst_percent" numeric(5, 2) NOT NULL,
	"sgst_percent" numeric(5, 2) NOT NULL,
	"igst_percent" numeric(5, 2) NOT NULL,
	"effective_from" date NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customer_payments" ALTER COLUMN "invoice_document_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_payments" ALTER COLUMN "supplier_invoice_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_document_items" ADD COLUMN "hsn_sac_code" varchar(20);--> statement-breakpoint
ALTER TABLE "commercial_document_items" ADD COLUMN "unit_code" varchar(20) DEFAULT 'NOS' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_document_items" ADD COLUMN "discount_percent" numeric(5, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_document_items" ADD COLUMN "discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_document_items" ADD COLUMN "taxable_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_document_items" ADD COLUMN "cgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_document_items" ADD COLUMN "sgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_document_items" ADD COLUMN "igst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "invoice_type" varchar(40);--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "financial_year" varchar(16);--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "place_of_supply" varchar(80);--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "is_interstate" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "customer_gstin" varchar(24);--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "billing_address" text;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "project_code" varchar(64);--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "service_complaint_id" uuid;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "cgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "sgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "igst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "round_off_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "payment_terms" varchar(160);--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "terms_and_conditions" text;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "cancellation_reason" text;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "attachment_media_id" uuid;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "source_recurring_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "allocated_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "unallocated_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "bank_charges" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "status" varchar(32) DEFAULT 'confirmed' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "proof_media_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "verified_by" uuid;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "reversed_by" uuid;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "reversed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD COLUMN "reversal_reason" text;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "subcategory" varchar(100);--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "expense_type" varchar(40) DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "taxable_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "gst_rate_percent" numeric(5, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "gst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "cgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "sgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "igst_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "total_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "paid_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "bill_number" varchar(64);--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "duplicate_flag" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "payment_mode" "payment_mode";--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "employee_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "department_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "supplier_invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "payroll_run_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "site_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "project_code" varchar(64);--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "attachment_media_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "recurring_template_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "cancellation_reason" text;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD COLUMN "allocated_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD COLUMN "unallocated_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD COLUMN "status" varchar(32) DEFAULT 'confirmed' NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD COLUMN "proof_media_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD COLUMN "reversed_by" uuid;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD COLUMN "reversed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD COLUMN "reversal_reason" text;--> statement-breakpoint
ALTER TABLE "finance_accounts" ADD CONSTRAINT "finance_accounts_group_id_finance_account_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."finance_account_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_approval_requests" ADD CONSTRAINT "finance_approval_requests_assigned_user_id_users_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_approval_requests" ADD CONSTRAINT "finance_approval_requests_delegated_to_user_id_users_id_fk" FOREIGN KEY ("delegated_to_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_approval_requests" ADD CONSTRAINT "finance_approval_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_bank_reconciliation_lines" ADD CONSTRAINT "finance_bank_reconciliation_lines_reconciliation_id_finance_bank_reconciliations_id_fk" FOREIGN KEY ("reconciliation_id") REFERENCES "public"."finance_bank_reconciliations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_bank_reconciliation_lines" ADD CONSTRAINT "finance_bank_reconciliation_lines_matched_journal_entry_id_finance_journal_entries_id_fk" FOREIGN KEY ("matched_journal_entry_id") REFERENCES "public"."finance_journal_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_bank_reconciliations" ADD CONSTRAINT "finance_bank_reconciliations_account_id_finance_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_bank_reconciliations" ADD CONSTRAINT "finance_bank_reconciliations_reconciled_by_users_id_fk" FOREIGN KEY ("reconciled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_budget_revisions" ADD CONSTRAINT "finance_budget_revisions_budget_id_finance_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."finance_budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_budget_revisions" ADD CONSTRAINT "finance_budget_revisions_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_budgets" ADD CONSTRAINT "finance_budgets_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_budgets" ADD CONSTRAINT "finance_budgets_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_credit_debit_notes" ADD CONSTRAINT "finance_credit_debit_notes_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_credit_debit_notes" ADD CONSTRAINT "finance_credit_debit_notes_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_credit_debit_notes" ADD CONSTRAINT "finance_credit_debit_notes_original_invoice_document_id_commercial_documents_id_fk" FOREIGN KEY ("original_invoice_document_id") REFERENCES "public"."commercial_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_credit_debit_notes" ADD CONSTRAINT "finance_credit_debit_notes_original_supplier_invoice_id_supplier_invoices_id_fk" FOREIGN KEY ("original_supplier_invoice_id") REFERENCES "public"."supplier_invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_credit_debit_notes" ADD CONSTRAINT "finance_credit_debit_notes_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_follow_ups" ADD CONSTRAINT "finance_follow_ups_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_follow_ups" ADD CONSTRAINT "finance_follow_ups_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_incomes" ADD CONSTRAINT "finance_incomes_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_incomes" ADD CONSTRAINT "finance_incomes_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_incomes" ADD CONSTRAINT "finance_incomes_invoice_document_id_commercial_documents_id_fk" FOREIGN KEY ("invoice_document_id") REFERENCES "public"."commercial_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_incomes" ADD CONSTRAINT "finance_incomes_account_id_finance_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_incomes" ADD CONSTRAINT "finance_incomes_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_journal_entries" ADD CONSTRAINT "finance_journal_entries_posted_by_users_id_fk" FOREIGN KEY ("posted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_journal_lines" ADD CONSTRAINT "finance_journal_lines_journal_entry_id_finance_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."finance_journal_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_journal_lines" ADD CONSTRAINT "finance_journal_lines_account_id_finance_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_journal_lines" ADD CONSTRAINT "finance_journal_lines_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_journal_lines" ADD CONSTRAINT "finance_journal_lines_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_payment_allocations" ADD CONSTRAINT "finance_payment_allocations_payment_id_customer_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."customer_payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_payment_allocations" ADD CONSTRAINT "finance_payment_allocations_invoice_document_id_commercial_documents_id_fk" FOREIGN KEY ("invoice_document_id") REFERENCES "public"."commercial_documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_recurring_logs" ADD CONSTRAINT "finance_recurring_logs_template_id_finance_recurring_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."finance_recurring_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_recurring_templates" ADD CONSTRAINT "finance_recurring_templates_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_recurring_templates" ADD CONSTRAINT "finance_recurring_templates_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_supplier_payment_allocations" ADD CONSTRAINT "finance_supplier_payment_allocations_payment_id_supplier_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."supplier_payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_supplier_payment_allocations" ADD CONSTRAINT "finance_supplier_payment_allocations_supplier_invoice_id_supplier_invoices_id_fk" FOREIGN KEY ("supplier_invoice_id") REFERENCES "public"."supplier_invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_fin_accounts_group" ON "finance_accounts" USING btree ("group_type");--> statement-breakpoint
CREATE INDEX "idx_fin_accounts_nature" ON "finance_accounts" USING btree ("account_nature");--> statement-breakpoint
CREATE INDEX "idx_fin_approvals_entity" ON "finance_approval_requests" USING btree ("entity_type","entity_id","decision");--> statement-breakpoint
CREATE INDEX "idx_fin_recon_lines_parent" ON "finance_bank_reconciliation_lines" USING btree ("reconciliation_id");--> statement-breakpoint
CREATE INDEX "idx_fin_budgets_fy" ON "finance_budgets" USING btree ("financial_year","scope_type");--> statement-breakpoint
CREATE INDEX "idx_fin_cdn_type" ON "finance_credit_debit_notes" USING btree ("note_type");--> statement-breakpoint
CREATE INDEX "idx_fin_cdn_status" ON "finance_credit_debit_notes" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_fin_follow_ups_party" ON "finance_follow_ups" USING btree ("party_type","follow_up_date");--> statement-breakpoint
CREATE INDEX "idx_fin_incomes_status" ON "finance_incomes" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_fin_incomes_date" ON "finance_incomes" USING btree ("income_date");--> statement-breakpoint
CREATE INDEX "idx_fin_incomes_customer" ON "finance_incomes" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_fin_journal_idempotency" ON "finance_journal_entries" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "idx_fin_journal_date" ON "finance_journal_entries" USING btree ("entry_date");--> statement-breakpoint
CREATE INDEX "idx_fin_journal_status" ON "finance_journal_entries" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_fin_jlines_entry" ON "finance_journal_lines" USING btree ("journal_entry_id");--> statement-breakpoint
CREATE INDEX "idx_fin_jlines_account" ON "finance_journal_lines" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "idx_fin_pay_alloc_payment" ON "finance_payment_allocations" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "idx_fin_pay_alloc_invoice" ON "finance_payment_allocations" USING btree ("invoice_document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_fin_rec_template_exec_date" ON "finance_recurring_logs" USING btree ("template_id","execution_date");--> statement-breakpoint
CREATE INDEX "idx_fin_reminder_logs_sent" ON "finance_reminder_logs" USING btree ("sent_at");--> statement-breakpoint
CREATE INDEX "idx_fin_sup_alloc_payment" ON "finance_supplier_payment_allocations" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "idx_fin_sup_alloc_invoice" ON "finance_supplier_payment_allocations" USING btree ("supplier_invoice_id");--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_supplier_invoice_id_supplier_invoices_id_fk" FOREIGN KEY ("supplier_invoice_id") REFERENCES "public"."supplier_invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_cust_pay_customer_id" ON "customer_payments" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_cust_pay_date" ON "customer_payments" USING btree ("payment_date");--> statement-breakpoint
CREATE INDEX "idx_expenses_status" ON "expenses" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_expenses_date" ON "expenses" USING btree ("expense_date");--> statement-breakpoint
CREATE INDEX "idx_expenses_department_id" ON "expenses" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "idx_expenses_employee_id" ON "expenses" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "idx_expenses_amc_contract_id" ON "expenses" USING btree ("amc_contract_id");--> statement-breakpoint
CREATE INDEX "idx_sup_pay_supplier_id" ON "supplier_payments" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "idx_sup_pay_date" ON "supplier_payments" USING btree ("payment_date");