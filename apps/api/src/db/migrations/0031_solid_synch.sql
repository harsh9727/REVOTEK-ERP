CREATE TYPE "public"."report_category" AS ENUM('hr', 'attendance', 'leave', 'payroll', 'tasks', 'crm', 'customers', 'sites_elevators', 'amc', 'complaints', 'service', 'inventory', 'purchases', 'finance', 'documents', 'notifications', 'admin', 'ceo', 'custom');--> statement-breakpoint
CREATE TYPE "public"."report_execution_status" AS ENUM('pending', 'processing', 'completed', 'failed', 'cancelled', 'expired');--> statement-breakpoint
CREATE TYPE "public"."report_export_format" AS ENUM('pdf', 'xlsx', 'csv');--> statement-breakpoint
CREATE TYPE "public"."report_export_scope" AS ENUM('current_page', 'selected_rows', 'filtered', 'full');--> statement-breakpoint
CREATE TYPE "public"."report_schedule_frequency" AS ENUM('daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom');--> statement-breakpoint
CREATE TYPE "public"."report_share_target_type" AS ENUM('user', 'department', 'role');--> statement-breakpoint
CREATE TYPE "public"."report_type" AS ENUM('summary', 'detailed', 'transaction', 'analytical', 'comparison', 'performance', 'compliance', 'financial', 'custom');--> statement-breakpoint
CREATE TYPE "public"."report_visibility" AS ENUM('private', 'shared', 'department', 'company');--> statement-breakpoint
CREATE TABLE "report_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(64) NOT NULL,
	"name" varchar(160) NOT NULL,
	"description" text,
	"category" "report_category" NOT NULL,
	"module" varchar(64) NOT NULL,
	"report_type" "report_type" DEFAULT 'detailed' NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_template" boolean DEFAULT false NOT NULL,
	"data_source_key" varchar(96) NOT NULL,
	"definition_json" jsonb,
	"available_filters_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"available_columns_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"required_permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"owner_user_id" uuid,
	"department_id" uuid,
	"visibility" "report_visibility" DEFAULT 'company' NOT NULL,
	"is_confidential" boolean DEFAULT false NOT NULL,
	"record_entity_type" varchar(64),
	"record_route_base" varchar(120),
	"is_active" boolean DEFAULT true NOT NULL,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_definitions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "report_executions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"schedule_id" uuid,
	"trigger_type" varchar(24) DEFAULT 'manual' NOT NULL,
	"executed_by_user_id" uuid,
	"applied_filters_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "report_execution_status" DEFAULT 'pending' NOT NULL,
	"record_count" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"error_message" text,
	"idempotency_key" varchar(180),
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_executions_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "report_exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"execution_id" uuid NOT NULL,
	"report_id" uuid NOT NULL,
	"requested_by_user_id" uuid NOT NULL,
	"export_format" "report_export_format" NOT NULL,
	"export_scope" "report_export_scope" DEFAULT 'filtered' NOT NULL,
	"file_name" varchar(255) NOT NULL,
	"file_size_bytes" integer,
	"media_asset_id" uuid,
	"status" "report_execution_status" DEFAULT 'pending' NOT NULL,
	"failure_reason" text,
	"download_count" integer DEFAULT 0 NOT NULL,
	"last_downloaded_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_favorites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_saved_filters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid,
	"user_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"filter_config_json" jsonb NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_schedule_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schedule_id" uuid NOT NULL,
	"recipient_type" varchar(32) DEFAULT 'user' NOT NULL,
	"user_id" uuid,
	"email" varchar(255),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"name" varchar(160) NOT NULL,
	"frequency" "report_schedule_frequency" NOT NULL,
	"execution_time" varchar(5) DEFAULT '08:00' NOT NULL,
	"day_of_week" integer,
	"day_of_month" integer,
	"interval_days" integer,
	"timezone" varchar(64) DEFAULT 'Asia/Kolkata' NOT NULL,
	"export_format" "report_export_format" DEFAULT 'pdf' NOT NULL,
	"saved_filters_json" jsonb,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"is_paused" boolean DEFAULT false NOT NULL,
	"next_run_at" timestamp with time zone,
	"last_run_at" timestamp with time zone,
	"last_status" varchar(32),
	"last_error" text,
	"owner_user_id" uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"share_target_type" "report_share_target_type" NOT NULL,
	"target_user_id" uuid,
	"target_department_id" uuid,
	"target_role_id" uuid,
	"can_edit" boolean DEFAULT false NOT NULL,
	"can_export" boolean DEFAULT true NOT NULL,
	"shared_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "report_definitions" ADD CONSTRAINT "report_definitions_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_definitions" ADD CONSTRAINT "report_definitions_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_executions" ADD CONSTRAINT "report_executions_report_id_report_definitions_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."report_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_executions" ADD CONSTRAINT "report_executions_schedule_id_report_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."report_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_executions" ADD CONSTRAINT "report_executions_executed_by_user_id_users_id_fk" FOREIGN KEY ("executed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_execution_id_report_executions_id_fk" FOREIGN KEY ("execution_id") REFERENCES "public"."report_executions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_report_id_report_definitions_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."report_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_favorites" ADD CONSTRAINT "report_favorites_report_id_report_definitions_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."report_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_favorites" ADD CONSTRAINT "report_favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_saved_filters" ADD CONSTRAINT "report_saved_filters_report_id_report_definitions_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."report_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_saved_filters" ADD CONSTRAINT "report_saved_filters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_schedule_recipients" ADD CONSTRAINT "report_schedule_recipients_schedule_id_report_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."report_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_schedule_recipients" ADD CONSTRAINT "report_schedule_recipients_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_schedules" ADD CONSTRAINT "report_schedules_report_id_report_definitions_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."report_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_schedules" ADD CONSTRAINT "report_schedules_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_shares" ADD CONSTRAINT "report_shares_report_id_report_definitions_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."report_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_shares" ADD CONSTRAINT "report_shares_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_shares" ADD CONSTRAINT "report_shares_target_department_id_departments_id_fk" FOREIGN KEY ("target_department_id") REFERENCES "public"."departments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_shares" ADD CONSTRAINT "report_shares_target_role_id_roles_id_fk" FOREIGN KEY ("target_role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_shares" ADD CONSTRAINT "report_shares_shared_by_user_id_users_id_fk" FOREIGN KEY ("shared_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_report_definitions_module_active" ON "report_definitions" USING btree ("module","is_active");--> statement-breakpoint
CREATE INDEX "idx_report_definitions_category" ON "report_definitions" USING btree ("category");--> statement-breakpoint
CREATE INDEX "idx_report_definitions_owner" ON "report_definitions" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "idx_report_executions_report_created" ON "report_executions" USING btree ("report_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_report_executions_user_created" ON "report_executions" USING btree ("executed_by_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_report_executions_status_created" ON "report_executions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_report_exports_report_created" ON "report_exports" USING btree ("report_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_report_exports_user_created" ON "report_exports" USING btree ("requested_by_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_report_exports_status" ON "report_exports" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_report_favorites_report_user" ON "report_favorites" USING btree ("report_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_report_favorites_user" ON "report_favorites" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_report_saved_filters_user_report" ON "report_saved_filters" USING btree ("user_id","report_id");--> statement-breakpoint
CREATE INDEX "idx_report_schedule_recipients_schedule" ON "report_schedule_recipients" USING btree ("schedule_id");--> statement-breakpoint
CREATE INDEX "idx_report_schedules_due" ON "report_schedules" USING btree ("is_enabled","is_paused","next_run_at");--> statement-breakpoint
CREATE INDEX "idx_report_schedules_report" ON "report_schedules" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "idx_report_shares_report" ON "report_shares" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "idx_report_shares_target_user" ON "report_shares" USING btree ("target_user_id");--> statement-breakpoint
CREATE INDEX "idx_report_shares_target_dept" ON "report_shares" USING btree ("target_department_id");