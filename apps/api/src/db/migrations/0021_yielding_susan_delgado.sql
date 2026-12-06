CREATE TYPE "public"."task_assignment_acceptance" AS ENUM('pending', 'accepted', 'rejected', 'clarification_requested', 'reassignment_requested');--> statement-breakpoint
CREATE TYPE "public"."task_attachment_category" AS ENUM('before_work', 'during_work', 'after_work', 'inspection_report', 'customer_document', 'technical_report', 'video', 'other');--> statement-breakpoint
CREATE TYPE "public"."task_category" AS ENUM('office', 'field_service', 'project_installation');--> statement-breakpoint
CREATE TYPE "public"."task_dependency_type" AS ENUM('blocks', 'related');--> statement-breakpoint
CREATE TYPE "public"."task_source" AS ENUM('manual', 'customer_complaint', 'amc_schedule', 'installation_project', 'modernization_project', 'internal_department', 'followup', 'recurring_task');--> statement-breakpoint
CREATE TYPE "public"."task_checklist_item_status" AS ENUM('pending', 'completed', 'not_applicable', 'failed');--> statement-breakpoint
CREATE TYPE "public"."service_complaint_severity" AS ENUM('low', 'normal', 'high', 'urgent', 'emergency');--> statement-breakpoint
CREATE TYPE "public"."service_complaint_status" AS ENUM('open', 'task_created', 'in_progress', 'resolved', 'closed');--> statement-breakpoint
CREATE TYPE "public"."task_material_request_status" AS ENUM('requested', 'approved', 'rejected', 'issued', 'partially_returned', 'closed');--> statement-breakpoint
CREATE TYPE "public"."task_recurrence_frequency" AS ENUM('daily', 'weekly', 'monthly', 'quarterly', 'half_yearly', 'yearly', 'custom');--> statement-breakpoint
ALTER TYPE "public"."task_priority" ADD VALUE IF NOT EXISTS 'normal' BEFORE 'medium';--> statement-breakpoint
ALTER TYPE "public"."task_priority" ADD VALUE IF NOT EXISTS 'emergency';--> statement-breakpoint
ALTER TYPE "public"."task_status" ADD VALUE IF NOT EXISTS 'draft' BEFORE 'pending';--> statement-breakpoint
ALTER TYPE "public"."task_status" ADD VALUE IF NOT EXISTS 'new' BEFORE 'pending';--> statement-breakpoint
ALTER TYPE "public"."task_status" ADD VALUE IF NOT EXISTS 'accepted' BEFORE 'in_progress';--> statement-breakpoint
ALTER TYPE "public"."task_status" ADD VALUE IF NOT EXISTS 'scheduled' BEFORE 'in_progress';--> statement-breakpoint
ALTER TYPE "public"."task_status" ADD VALUE IF NOT EXISTS 'dispatched' BEFORE 'in_progress';--> statement-breakpoint
ALTER TYPE "public"."task_status" ADD VALUE IF NOT EXISTS 'pending_material' BEFORE 'completed';--> statement-breakpoint
ALTER TYPE "public"."task_status" ADD VALUE IF NOT EXISTS 'pending_customer' BEFORE 'completed';--> statement-breakpoint
ALTER TYPE "public"."task_status" ADD VALUE IF NOT EXISTS 'submitted_for_review' BEFORE 'verified';--> statement-breakpoint
ALTER TYPE "public"."task_status" ADD VALUE IF NOT EXISTS 'approved' BEFORE 'verified';--> statement-breakpoint
ALTER TYPE "public"."task_status" ADD VALUE IF NOT EXISTS 'reopened' BEFORE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'general_office';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'hr_task';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'accounts_task';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'sales_followup';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'customer_followup';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'documentation';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'purchase_followup';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'inventory_work';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'admin_task';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'internal_meeting';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'emergency_breakdown';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'elevator_repair';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'preventive_maintenance';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'routine_inspection';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'testing_commissioning';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'safety_inspection';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'material_delivery';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'material_replacement';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'revisit';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'technical_inspection';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'material_planning';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'material_dispatch';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'installation_prep';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'mechanical_install';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'electrical_install';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'controller_config';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'door_install';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'handover';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'custom';--> statement-breakpoint
CREATE TABLE "field_team_members" (
	"team_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "field_team_members_team_id_employee_id_pk" PRIMARY KEY("team_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "field_teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"department_id" uuid,
	"team_leader_employee_id" uuid,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "field_teams_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "task_assignment_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"employee_id" uuid,
	"team_id" uuid,
	"role" varchar(32),
	"action" varchar(48) NOT NULL,
	"reason" text,
	"override_flag" boolean DEFAULT false NOT NULL,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_custom_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(40) NOT NULL,
	"name" varchar(120) NOT NULL,
	"category" "task_category" DEFAULT 'office' NOT NULL,
	"description" text,
	"default_sla_minutes" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_custom_types_code_unique" UNIQUE("code"),
	CONSTRAINT "task_custom_types_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "task_dependencies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"depends_on_task_id" uuid NOT NULL,
	"dependency_type" "task_dependency_type" DEFAULT 'blocks' NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_complaints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"complaint_number" varchar(32) NOT NULL,
	"customer_id" uuid NOT NULL,
	"site_id" uuid NOT NULL,
	"elevator_id" uuid,
	"severity" "service_complaint_severity" DEFAULT 'high' NOT NULL,
	"reported_by_name" varchar(150) NOT NULL,
	"reported_by_phone" varchar(30) NOT NULL,
	"complaint_title" varchar(200) NOT NULL,
	"description" text NOT NULL,
	"reported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "service_complaint_status" DEFAULT 'open' NOT NULL,
	"linked_task_id" uuid,
	"resolution_summary" text,
	"resolved_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_complaints_complaint_number_unique" UNIQUE("complaint_number")
);
--> statement-breakpoint
CREATE TABLE "task_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"action" varchar(32) NOT NULL,
	"actor_user_id" uuid,
	"remarks" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"actor_user_id" uuid,
	"action" varchar(64) NOT NULL,
	"previous_value" jsonb,
	"new_value" jsonb,
	"reason" text,
	"request_id" varchar(64),
	"location_lat" numeric(10, 7),
	"location_lng" numeric(10, 7),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_checklist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"checklist_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"sort_order" integer DEFAULT 1 NOT NULL,
	"status" "task_checklist_item_status" DEFAULT 'pending' NOT NULL,
	"is_required" boolean DEFAULT true NOT NULL,
	"requires_photo" boolean DEFAULT false NOT NULL,
	"remarks" text,
	"photo_media_id" uuid,
	"completed_by_employee_id" uuid,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "task_checklist_template_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"sort_order" integer DEFAULT 1 NOT NULL,
	"is_required" boolean DEFAULT true NOT NULL,
	"requires_photo" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_checklist_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(150) NOT NULL,
	"task_type" "task_type" NOT NULL,
	"description" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_checklists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"template_id" uuid,
	"title" varchar(150) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_customer_confirmations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"customer_name" varchar(150) NOT NULL,
	"customer_contact" varchar(40),
	"confirmed" boolean DEFAULT true NOT NULL,
	"feedback" text,
	"remarks" text,
	"rating" integer,
	"signature_media_id" uuid,
	"unavailable_or_refused_reason" text,
	"submitted_for_supervisor_review" boolean DEFAULT false NOT NULL,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recorded_by_user_id" uuid
);
--> statement-breakpoint
CREATE TABLE "task_material_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"requested_by_employee_id" uuid,
	"requested_by_user_id" uuid,
	"requested_qty" numeric(14, 2) NOT NULL,
	"approved_qty" numeric(14, 2),
	"issued_qty" numeric(14, 2),
	"consumed_qty" numeric(14, 2),
	"returned_qty" numeric(14, 2),
	"damaged_qty" numeric(14, 2),
	"status" "task_material_request_status" DEFAULT 'requested' NOT NULL,
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"issued_by_user_id" uuid,
	"issued_at" timestamp with time zone,
	"issue_movement_id" uuid,
	"return_movement_id" uuid,
	"remarks" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_progress_updates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"site_visit_id" uuid,
	"employee_id" uuid,
	"user_id" uuid,
	"work_description" text NOT NULL,
	"completed_activities" text,
	"pending_activities" text,
	"problems_found" text,
	"parts_required_notes" text,
	"additional_work_required" text,
	"customer_communication" text,
	"progress_percent" integer DEFAULT 0 NOT NULL,
	"remarks" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_recurring_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"description" text,
	"task_category" "task_category" DEFAULT 'field_service' NOT NULL,
	"task_type" "task_type" DEFAULT 'amc_service' NOT NULL,
	"priority" "task_priority" DEFAULT 'normal' NOT NULL,
	"frequency" "task_recurrence_frequency" DEFAULT 'monthly' NOT NULL,
	"interval_days" integer,
	"start_date" date NOT NULL,
	"end_date" date,
	"next_run_date" date NOT NULL,
	"last_run_at" timestamp with time zone,
	"department_id" uuid,
	"customer_id" uuid,
	"site_id" uuid,
	"elevator_id" uuid,
	"amc_contract_id" uuid,
	"assigned_employee_id" uuid,
	"team_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"scheduled_date" date NOT NULL,
	"start_time" varchar(16),
	"end_time" varchar(16),
	"employee_id" uuid,
	"team_id" uuid,
	"dispatch_status" varchar(32) DEFAULT 'scheduled' NOT NULL,
	"dispatched_at" timestamp with time zone,
	"dispatched_by_user_id" uuid,
	"rescheduled_from_id" uuid,
	"reschedule_reason" text,
	"dispatch_remarks" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_site_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"schedule_id" uuid,
	"attendance_record_id" uuid,
	"check_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"check_in_lat" numeric(10, 7),
	"check_in_lng" numeric(10, 7),
	"check_in_remarks" text,
	"check_in_photo_media_id" uuid,
	"work_started_at" timestamp with time zone,
	"initial_elevator_condition" varchar(500),
	"initial_inspection_notes" text,
	"problem_observed" text,
	"safety_inspection_passed" boolean DEFAULT true NOT NULL,
	"exception_override_reason" text,
	"work_completed_at" timestamp with time zone,
	"work_performed" text,
	"parts_replaced_summary" text,
	"testing_results" text,
	"elevator_final_condition" varchar(500),
	"pending_issues" text,
	"follow_up_required" boolean DEFAULT false NOT NULL,
	"next_visit_required" boolean DEFAULT false NOT NULL,
	"completion_remarks" text,
	"check_out_at" timestamp with time zone,
	"check_out_lat" numeric(10, 7),
	"check_out_lng" numeric(10, 7),
	"site_duration_minutes" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN "is_primary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN "instructions" text;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN "acceptance_status" "task_assignment_acceptance" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN "acceptance_remarks" text;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN "responded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "task_attachments" ADD COLUMN "attachment_category" "task_attachment_category" DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "task_comments" ADD COLUMN "parent_comment_id" uuid;--> statement-breakpoint
ALTER TABLE "task_comments" ADD COLUMN "is_internal" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "task_comments" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "task_comments" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "task_category" "task_category" DEFAULT 'office' NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "custom_task_type_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "source" "task_source" DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "department_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "site_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "elevator_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "amc_contract_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "amc_visit_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "complaint_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "parent_task_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "team_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "team_leader_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "supervisor_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "expected_start_date" date;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "expected_end_date" date;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "scheduled_visit_date" date;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "expected_arrival_time" varchar(16);--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "site_address" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "contact_person" varchar(150);--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "contact_phone" varchar(30);--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "internal_remarks" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "is_emergency" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "escalation_level" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "escalated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "sla_response_minutes" integer;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "sla_resolution_minutes" integer;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "first_assigned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "dispatched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "first_checked_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "work_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "submitted_for_review_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "approved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "recurring_rule_id" uuid;--> statement-breakpoint
ALTER TABLE "field_team_members" ADD CONSTRAINT "field_team_members_team_id_field_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."field_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_team_members" ADD CONSTRAINT "field_team_members_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_teams" ADD CONSTRAINT "field_teams_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_teams" ADD CONSTRAINT "field_teams_team_leader_employee_id_employees_id_fk" FOREIGN KEY ("team_leader_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignment_history" ADD CONSTRAINT "task_assignment_history_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignment_history" ADD CONSTRAINT "task_assignment_history_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignment_history" ADD CONSTRAINT "task_assignment_history_team_id_field_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."field_teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignment_history" ADD CONSTRAINT "task_assignment_history_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_depends_on_task_id_tasks_id_fk" FOREIGN KEY ("depends_on_task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_complaints" ADD CONSTRAINT "service_complaints_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_complaints" ADD CONSTRAINT "service_complaints_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_complaints" ADD CONSTRAINT "service_complaints_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_complaints" ADD CONSTRAINT "service_complaints_linked_task_id_tasks_id_fk" FOREIGN KEY ("linked_task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_approvals" ADD CONSTRAINT "task_approvals_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_approvals" ADD CONSTRAINT "task_approvals_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_audit_logs" ADD CONSTRAINT "task_audit_logs_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_audit_logs" ADD CONSTRAINT "task_audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checklist_items" ADD CONSTRAINT "task_checklist_items_checklist_id_task_checklists_id_fk" FOREIGN KEY ("checklist_id") REFERENCES "public"."task_checklists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checklist_items" ADD CONSTRAINT "task_checklist_items_photo_media_id_media_assets_id_fk" FOREIGN KEY ("photo_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checklist_items" ADD CONSTRAINT "task_checklist_items_completed_by_employee_id_employees_id_fk" FOREIGN KEY ("completed_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checklist_template_items" ADD CONSTRAINT "task_checklist_template_items_template_id_task_checklist_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."task_checklist_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checklists" ADD CONSTRAINT "task_checklists_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checklists" ADD CONSTRAINT "task_checklists_template_id_task_checklist_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."task_checklist_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_customer_confirmations" ADD CONSTRAINT "task_customer_confirmations_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_customer_confirmations" ADD CONSTRAINT "task_customer_confirmations_signature_media_id_media_assets_id_fk" FOREIGN KEY ("signature_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_customer_confirmations" ADD CONSTRAINT "task_customer_confirmations_recorded_by_user_id_users_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_material_requests" ADD CONSTRAINT "task_material_requests_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_material_requests" ADD CONSTRAINT "task_material_requests_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_material_requests" ADD CONSTRAINT "task_material_requests_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_material_requests" ADD CONSTRAINT "task_material_requests_requested_by_employee_id_employees_id_fk" FOREIGN KEY ("requested_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_material_requests" ADD CONSTRAINT "task_material_requests_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_material_requests" ADD CONSTRAINT "task_material_requests_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_material_requests" ADD CONSTRAINT "task_material_requests_issued_by_user_id_users_id_fk" FOREIGN KEY ("issued_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_material_requests" ADD CONSTRAINT "task_material_requests_issue_movement_id_stock_movements_id_fk" FOREIGN KEY ("issue_movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_material_requests" ADD CONSTRAINT "task_material_requests_return_movement_id_stock_movements_id_fk" FOREIGN KEY ("return_movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_progress_updates" ADD CONSTRAINT "task_progress_updates_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_progress_updates" ADD CONSTRAINT "task_progress_updates_site_visit_id_task_site_visits_id_fk" FOREIGN KEY ("site_visit_id") REFERENCES "public"."task_site_visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_progress_updates" ADD CONSTRAINT "task_progress_updates_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_progress_updates" ADD CONSTRAINT "task_progress_updates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_recurring_rules" ADD CONSTRAINT "task_recurring_rules_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_recurring_rules" ADD CONSTRAINT "task_recurring_rules_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_recurring_rules" ADD CONSTRAINT "task_recurring_rules_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_recurring_rules" ADD CONSTRAINT "task_recurring_rules_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_recurring_rules" ADD CONSTRAINT "task_recurring_rules_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_recurring_rules" ADD CONSTRAINT "task_recurring_rules_assigned_employee_id_employees_id_fk" FOREIGN KEY ("assigned_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_recurring_rules" ADD CONSTRAINT "task_recurring_rules_team_id_field_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."field_teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_schedules" ADD CONSTRAINT "task_schedules_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_schedules" ADD CONSTRAINT "task_schedules_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_schedules" ADD CONSTRAINT "task_schedules_team_id_field_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."field_teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_schedules" ADD CONSTRAINT "task_schedules_dispatched_by_user_id_users_id_fk" FOREIGN KEY ("dispatched_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_schedules" ADD CONSTRAINT "task_schedules_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_site_visits" ADD CONSTRAINT "task_site_visits_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_site_visits" ADD CONSTRAINT "task_site_visits_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_site_visits" ADD CONSTRAINT "task_site_visits_schedule_id_task_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."task_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_site_visits" ADD CONSTRAINT "task_site_visits_attendance_record_id_attendance_records_id_fk" FOREIGN KEY ("attendance_record_id") REFERENCES "public"."attendance_records"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_site_visits" ADD CONSTRAINT "task_site_visits_check_in_photo_media_id_media_assets_id_fk" FOREIGN KEY ("check_in_photo_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_field_team_members_emp" ON "field_team_members" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "idx_field_teams_dept" ON "field_teams" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "idx_task_assign_hist_task" ON "task_assignment_history" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_custom_types_category" ON "task_custom_types" USING btree ("category");--> statement-breakpoint
CREATE INDEX "idx_task_dependencies_task" ON "task_dependencies" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_dependencies_prereq" ON "task_dependencies" USING btree ("depends_on_task_id");--> statement-breakpoint
CREATE INDEX "idx_service_complaints_customer" ON "service_complaints" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_service_complaints_status" ON "service_complaints" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_service_complaints_task" ON "service_complaints" USING btree ("linked_task_id");--> statement-breakpoint
CREATE INDEX "idx_task_approvals_task" ON "task_approvals" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_audit_logs_task" ON "task_audit_logs" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_audit_logs_created" ON "task_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_task_checklist_items_checklist" ON "task_checklist_items" USING btree ("checklist_id");--> statement-breakpoint
CREATE INDEX "idx_task_checklist_tpl_items_tpl" ON "task_checklist_template_items" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "idx_task_checklist_tpl_type" ON "task_checklist_templates" USING btree ("task_type");--> statement-breakpoint
CREATE INDEX "idx_task_checklists_task" ON "task_checklists" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_customer_conf_task" ON "task_customer_confirmations" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_mat_req_task" ON "task_material_requests" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_mat_req_status" ON "task_material_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_task_progress_task" ON "task_progress_updates" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_recurring_next_run" ON "task_recurring_rules" USING btree ("next_run_date");--> statement-breakpoint
CREATE INDEX "idx_task_recurring_amc" ON "task_recurring_rules" USING btree ("amc_contract_id");--> statement-breakpoint
CREATE INDEX "idx_task_schedules_task" ON "task_schedules" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_schedules_date_emp" ON "task_schedules" USING btree ("scheduled_date","employee_id");--> statement-breakpoint
CREATE INDEX "idx_task_site_visits_task" ON "task_site_visits" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_site_visits_emp" ON "task_site_visits" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "idx_task_site_visits_checkin" ON "task_site_visits" USING btree ("check_in_at");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_custom_task_type_id_task_custom_types_id_fk" FOREIGN KEY ("custom_task_type_id") REFERENCES "public"."task_custom_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_amc_visit_id_amc_visits_id_fk" FOREIGN KEY ("amc_visit_id") REFERENCES "public"."amc_visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_team_id_field_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."field_teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_team_leader_employee_id_employees_id_fk" FOREIGN KEY ("team_leader_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_supervisor_employee_id_employees_id_fk" FOREIGN KEY ("supervisor_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_employees_employment_type" ON "employees" USING btree ("employment_type");--> statement-breakpoint
CREATE INDEX "idx_employees_joining_date" ON "employees" USING btree ("joining_date");--> statement-breakpoint
CREATE INDEX "idx_employees_assigned_shift_id" ON "employees" USING btree ("assigned_shift_id");--> statement-breakpoint
CREATE INDEX "idx_task_assignments_acceptance" ON "task_assignments" USING btree ("acceptance_status");--> statement-breakpoint
CREATE INDEX "idx_tasks_category" ON "tasks" USING btree ("task_category");--> statement-breakpoint
CREATE INDEX "idx_tasks_scheduled_visit" ON "tasks" USING btree ("scheduled_visit_date");--> statement-breakpoint
CREATE INDEX "idx_tasks_department" ON "tasks" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "idx_tasks_customer" ON "tasks" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_tasks_site" ON "tasks" USING btree ("site_id");--> statement-breakpoint
CREATE INDEX "idx_tasks_parent" ON "tasks" USING btree ("parent_task_id");--> statement-breakpoint
CREATE INDEX "idx_tasks_complaint" ON "tasks" USING btree ("complaint_id");--> statement-breakpoint
CREATE INDEX "idx_tasks_amc_visit" ON "tasks" USING btree ("amc_visit_id");--> statement-breakpoint
CREATE INDEX "idx_tasks_emergency" ON "tasks" USING btree ("is_emergency");