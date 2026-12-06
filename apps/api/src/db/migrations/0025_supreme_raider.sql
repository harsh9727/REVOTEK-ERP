CREATE TYPE "public"."amc_contract_type" AS ENUM('new', 'renewal', 'upgrade', 'takeover');--> statement-breakpoint
CREATE TYPE "public"."amc_discount_type" AS ENUM('none', 'percent', 'fixed');--> statement-breakpoint
CREATE TYPE "public"."amc_schedule_mode" AS ENUM('per_elevator', 'grouped_site');--> statement-breakpoint
CREATE TYPE "public"."amc_visit_type" AS ENUM('preventive_maintenance', 'breakdown', 'emergency', 'inspection', 'safety_audit', 'callback');--> statement-breakpoint
CREATE TYPE "public"."amc_billing_milestone_status" AS ENUM('pending', 'invoiced', 'partially_paid', 'paid', 'waived', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."amc_renewal_followup_status" AS ENUM('open', 'proposal_sent', 'negotiating', 'won', 'lost', 'deferred');--> statement-breakpoint
ALTER TYPE "public"."amc_billing_frequency" ADD VALUE IF NOT EXISTS 'one_time';--> statement-breakpoint
ALTER TYPE "public"."amc_billing_frequency" ADD VALUE IF NOT EXISTS 'custom';--> statement-breakpoint
ALTER TYPE "public"."amc_status" ADD VALUE IF NOT EXISTS 'pending_approval' BEFORE 'active';--> statement-breakpoint
ALTER TYPE "public"."amc_status" ADD VALUE IF NOT EXISTS 'on_hold' BEFORE 'expired';--> statement-breakpoint
ALTER TYPE "public"."amc_status" ADD VALUE IF NOT EXISTS 'terminated' BEFORE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."amc_visit_frequency" ADD VALUE IF NOT EXISTS 'weekly' BEFORE 'monthly';--> statement-breakpoint
ALTER TYPE "public"."amc_visit_frequency" ADD VALUE IF NOT EXISTS 'fortnightly' BEFORE 'monthly';--> statement-breakpoint
ALTER TYPE "public"."amc_visit_frequency" ADD VALUE IF NOT EXISTS 'half_yearly';--> statement-breakpoint
ALTER TYPE "public"."amc_visit_frequency" ADD VALUE IF NOT EXISTS 'yearly';--> statement-breakpoint
ALTER TYPE "public"."amc_visit_frequency" ADD VALUE IF NOT EXISTS 'custom';--> statement-breakpoint
ALTER TYPE "public"."amc_visit_status" ADD VALUE IF NOT EXISTS 'assigned' BEFORE 'completed';--> statement-breakpoint
ALTER TYPE "public"."amc_visit_status" ADD VALUE IF NOT EXISTS 'in_progress' BEFORE 'completed';--> statement-breakpoint
ALTER TYPE "public"."amc_visit_status" ADD VALUE IF NOT EXISTS 'verified' BEFORE 'missed';--> statement-breakpoint
ALTER TYPE "public"."amc_visit_status" ADD VALUE IF NOT EXISTS 'cancelled';--> statement-breakpoint
CREATE TABLE "amc_billing_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"amc_contract_id" uuid NOT NULL,
	"milestone_number" integer NOT NULL,
	"milestone_label" varchar(120) NOT NULL,
	"due_date" date NOT NULL,
	"amount_before_tax" numeric(14, 2) NOT NULL,
	"tax_rate_percent" numeric(5, 2) DEFAULT '18' NOT NULL,
	"tax_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total_amount" numeric(14, 2) NOT NULL,
	"status" "amc_billing_milestone_status" DEFAULT 'pending' NOT NULL,
	"commercial_document_id" uuid,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "amc_contract_amendments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"amendment_number" varchar(32) NOT NULL,
	"amc_contract_id" uuid NOT NULL,
	"amendment_type" varchar(64) NOT NULL,
	"summary" text NOT NULL,
	"previous_snapshot" jsonb,
	"new_snapshot" jsonb,
	"previous_value" numeric(14, 2),
	"new_value" numeric(14, 2),
	"changed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "amc_contract_amendments_amendment_number_unique" UNIQUE("amendment_number")
);
--> statement-breakpoint
CREATE TABLE "amc_contract_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"amc_contract_id" uuid NOT NULL,
	"from_status" varchar(40),
	"to_status" varchar(40) NOT NULL,
	"reason" text NOT NULL,
	"effective_date" date,
	"changed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "amc_packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(150) NOT NULL,
	"plan_type" "amc_plan_type" NOT NULL,
	"default_billing_frequency" "amc_billing_frequency" DEFAULT 'quarterly' NOT NULL,
	"default_visit_frequency" "amc_visit_frequency" DEFAULT 'monthly' NOT NULL,
	"default_duration_months" integer DEFAULT 12 NOT NULL,
	"default_price_per_elevator" numeric(14, 2) DEFAULT '0' NOT NULL,
	"default_tax_rate_percent" numeric(5, 2) DEFAULT '18' NOT NULL,
	"spare_parts_included" boolean DEFAULT false NOT NULL,
	"emergency_callout_included" boolean DEFAULT true NOT NULL,
	"included_callouts_count" integer DEFAULT 0 NOT NULL,
	"response_sla_hours" integer DEFAULT 4 NOT NULL,
	"resolution_sla_hours" integer DEFAULT 24 NOT NULL,
	"scope_summary" text,
	"exclusions_summary" text,
	"terms_and_conditions" text,
	"default_checklist_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "amc_packages_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "amc_reminder_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reminder_key" varchar(160) NOT NULL,
	"entity_type" varchar(48) NOT NULL,
	"entity_id" uuid NOT NULL,
	"trigger_date" date NOT NULL,
	"lead_days" integer,
	"recipient_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "amc_reminder_logs_reminder_key_unique" UNIQUE("reminder_key")
);
--> statement-breakpoint
CREATE TABLE "amc_renewal_followups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"amc_contract_id" uuid NOT NULL,
	"status" "amc_renewal_followup_status" DEFAULT 'open' NOT NULL,
	"followup_date" date,
	"proposed_value" numeric(14, 2),
	"lost_reason" varchar(300),
	"notes" text,
	"owner_employee_id" uuid,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "amc_renewal_followups_amc_contract_id_unique" UNIQUE("amc_contract_id")
);
--> statement-breakpoint
ALTER TABLE "service_complaints" ADD COLUMN "amc_contract_id" uuid;--> statement-breakpoint
ALTER TABLE "service_complaints" ADD COLUMN "amc_coverage_outcome" varchar(64);--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "amc_contract_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contract_elevators" ADD COLUMN "allocated_value" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "amc_contract_elevators" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "amc_contract_elevators" ADD COLUMN "added_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "contract_type" "amc_contract_type" DEFAULT 'new' NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "building_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "package_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "custom_visit_interval_days" integer;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "base_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "discount_type" "amc_discount_type" DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "discount_value" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "tax_rate_percent" numeric(5, 2) DEFAULT '18' NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "tax_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "is_interstate_gst" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "technician_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "backup_technician_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "sales_owner_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "supervisor_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "spare_parts_included" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "emergency_callout_included" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "included_callouts_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "response_sla_hours" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "resolution_sla_hours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "preferred_visit_day" integer;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "schedule_mode" "amc_schedule_mode" DEFAULT 'per_elevator' NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "auto_renewal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "checklist_template_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "source_estimate_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "source_amc_opportunity_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "signed_document_media_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "coverage_scope" text;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "exclusions" text;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "payment_terms" text;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "sla_notes" text;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "approved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "terminated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN "termination_reason" text;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "visit_number" varchar(32);--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "visit_group_code" varchar(48);--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "visit_type" "amc_visit_type" DEFAULT 'preventive_maintenance' NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "rescheduled_from_date" date;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "reschedule_reason" text;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "linked_task_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "technician_summary" text;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "elevator_condition_on_exit" varchar(160);--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "checklist_summary" jsonb;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "customer_confirmed" boolean;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "verified_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD COLUMN "verification_remarks" text;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "amc_contract_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "amc_visit_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "amc_visit_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "amc_billing_schedules" ADD CONSTRAINT "amc_billing_schedules_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_billing_schedules" ADD CONSTRAINT "amc_billing_schedules_commercial_document_id_commercial_documents_id_fk" FOREIGN KEY ("commercial_document_id") REFERENCES "public"."commercial_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_contract_amendments" ADD CONSTRAINT "amc_contract_amendments_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_contract_amendments" ADD CONSTRAINT "amc_contract_amendments_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_contract_status_history" ADD CONSTRAINT "amc_contract_status_history_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_contract_status_history" ADD CONSTRAINT "amc_contract_status_history_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_reminder_logs" ADD CONSTRAINT "amc_reminder_logs_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_renewal_followups" ADD CONSTRAINT "amc_renewal_followups_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_renewal_followups" ADD CONSTRAINT "amc_renewal_followups_owner_employee_id_employees_id_fk" FOREIGN KEY ("owner_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_amc_billing_contract_id" ON "amc_billing_schedules" USING btree ("amc_contract_id");--> statement-breakpoint
CREATE INDEX "idx_amc_billing_due_date" ON "amc_billing_schedules" USING btree ("due_date");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_amc_billing_contract_milestone" ON "amc_billing_schedules" USING btree ("amc_contract_id","milestone_number");--> statement-breakpoint
CREATE INDEX "idx_amc_amendments_contract" ON "amc_contract_amendments" USING btree ("amc_contract_id");--> statement-breakpoint
CREATE INDEX "idx_amc_status_history_contract" ON "amc_contract_status_history" USING btree ("amc_contract_id");--> statement-breakpoint
CREATE INDEX "idx_amc_packages_plan_type" ON "amc_packages" USING btree ("plan_type");--> statement-breakpoint
CREATE INDEX "idx_amc_reminder_logs_entity" ON "amc_reminder_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "idx_amc_renewal_followups_status" ON "amc_renewal_followups" USING btree ("status");--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD CONSTRAINT "amc_contracts_technician_employee_id_employees_id_fk" FOREIGN KEY ("technician_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD CONSTRAINT "amc_contracts_backup_technician_employee_id_employees_id_fk" FOREIGN KEY ("backup_technician_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD CONSTRAINT "amc_contracts_sales_owner_id_employees_id_fk" FOREIGN KEY ("sales_owner_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD CONSTRAINT "amc_contracts_supervisor_employee_id_employees_id_fk" FOREIGN KEY ("supervisor_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_amc_contracts_technician_id" ON "amc_contracts" USING btree ("technician_employee_id");--> statement-breakpoint
CREATE INDEX "idx_amc_contracts_sales_owner_id" ON "amc_contracts" USING btree ("sales_owner_id");--> statement-breakpoint
CREATE INDEX "idx_amc_visits_status" ON "amc_visits" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_amc_visits_assigned_emp" ON "amc_visits" USING btree ("assigned_employee_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_amc_visit_contract_elevator_date_type" ON "amc_visits" USING btree ("amc_contract_id","elevator_id","scheduled_date","visit_type");--> statement-breakpoint
ALTER TABLE "amc_visits" ADD CONSTRAINT "amc_visits_visit_number_unique" UNIQUE("visit_number");