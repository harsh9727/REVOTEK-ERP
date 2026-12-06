CREATE TYPE "public"."access_request_status" AS ENUM('draft', 'submitted', 'pending_manager', 'pending_admin', 'pending_ceo', 'approved', 'rejected', 'expired', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."access_request_type" AS ENUM('new_module_access', 'additional_permission', 'temporary_access', 'role_change', 'department_access', 'restricted_report_access');--> statement-breakpoint
CREATE TYPE "public"."backup_status" AS ENUM('running', 'completed', 'failed', 'restore_requested', 'restore_approved', 'restored');--> statement-breakpoint
CREATE TYPE "public"."security_event_severity" AS ENUM('low', 'medium', 'high', 'critical');--> statement-breakpoint
CREATE TYPE "public"."user_invitation_status" AS ENUM('pending', 'accepted', 'revoked', 'expired');--> statement-breakpoint
ALTER TYPE "public"."user_status" ADD VALUE IF NOT EXISTS 'suspended';--> statement-breakpoint
ALTER TYPE "public"."user_status" ADD VALUE IF NOT EXISTS 'invited';--> statement-breakpoint
CREATE TABLE "access_request_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"access_request_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"granted_role_id" uuid,
	"granted_permission_code" varchar(100),
	"is_active" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "access_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_number" varchar(32) NOT NULL,
	"requester_user_id" uuid NOT NULL,
	"requester_employee_id" uuid,
	"request_type" "access_request_type" NOT NULL,
	"target_module" varchar(64) NOT NULL,
	"target_permission_code" varchar(100),
	"target_role_id" uuid,
	"target_department_id" uuid,
	"reason" text NOT NULL,
	"duration_days" integer,
	"expires_at" timestamp with time zone,
	"status" "access_request_status" DEFAULT 'submitted' NOT NULL,
	"requires_ceo_approval" boolean DEFAULT false NOT NULL,
	"manager_approver_user_id" uuid,
	"manager_decided_at" timestamp with time zone,
	"manager_comments" text,
	"admin_decider_user_id" uuid,
	"admin_decided_at" timestamp with time zone,
	"admin_comments" text,
	"ceo_decider_user_id" uuid,
	"ceo_decided_at" timestamp with time zone,
	"ceo_comments" text,
	"granted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_requests_request_number_unique" UNIQUE("request_number")
);
--> statement-breakpoint
CREATE TABLE "backup_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"backup_code" varchar(40) NOT NULL,
	"backup_type" varchar(32) DEFAULT 'manual' NOT NULL,
	"storage_provider" varchar(48) DEFAULT 'postgresql_pg_dump' NOT NULL,
	"file_size_bytes" integer,
	"checksum_sha256" varchar(128),
	"status" "backup_status" DEFAULT 'completed' NOT NULL,
	"verified_recoverable" boolean DEFAULT false NOT NULL,
	"retention_until" timestamp with time zone,
	"initiated_by_user_id" uuid,
	"restore_requested_by_user_id" uuid,
	"restore_requested_at" timestamp with time zone,
	"restore_approved_by_user_id" uuid,
	"restore_approved_at" timestamp with time zone,
	"notes" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "backup_history_backup_code_unique" UNIQUE("backup_code")
);
--> statement-breakpoint
CREATE TABLE "feature_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"feature_key" varchar(64) NOT NULL,
	"module" varchar(64) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"depends_on_keys" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"config_json" jsonb,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feature_flags_feature_key_unique" UNIQUE("feature_key")
);
--> statement-breakpoint
CREATE TABLE "security_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" varchar(80) NOT NULL,
	"severity" "security_event_severity" DEFAULT 'medium' NOT NULL,
	"user_id" uuid,
	"ip_address" varchar(64),
	"user_agent" text,
	"description" text NOT NULL,
	"metadata_json" jsonb,
	"is_resolved" boolean DEFAULT false NOT NULL,
	"resolved_by_user_id" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"email" varchar(255) NOT NULL,
	"token_hash" varchar(128) NOT NULL,
	"status" "user_invitation_status" DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"invited_by_user_id" uuid,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_invitations_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "permissions" ADD COLUMN "category" varchar(64);--> statement-breakpoint
ALTER TABLE "permissions" ADD COLUMN "is_sensitive" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "hierarchy_level" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN "device_type" varchar(32) DEFAULT 'web' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN "device_label" varchar(160);--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN "revoked_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN "revoke_reason" varchar(160);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "username" varchar(64);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "locked_reason" varchar(255);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "suspended_reason" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "invited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "invited_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD COLUMN "module" varchar(64);--> statement-breakpoint
ALTER TABLE "audit_logs" ADD COLUMN "user_agent" text;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD COLUMN "result" varchar(24) DEFAULT 'success' NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD COLUMN "remarks" text;--> statement-breakpoint
ALTER TABLE "approval_workflows" ADD COLUMN "max_amount_threshold" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "approval_workflows" ADD COLUMN "step_order" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "approval_workflows" ADD COLUMN "department_id" uuid;--> statement-breakpoint
ALTER TABLE "access_request_grants" ADD CONSTRAINT "access_request_grants_access_request_id_access_requests_id_fk" FOREIGN KEY ("access_request_id") REFERENCES "public"."access_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_request_grants" ADD CONSTRAINT "access_request_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_request_grants" ADD CONSTRAINT "access_request_grants_granted_role_id_roles_id_fk" FOREIGN KEY ("granted_role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_requester_user_id_users_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_requester_employee_id_employees_id_fk" FOREIGN KEY ("requester_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_target_role_id_roles_id_fk" FOREIGN KEY ("target_role_id") REFERENCES "public"."roles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_target_department_id_departments_id_fk" FOREIGN KEY ("target_department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_manager_approver_user_id_users_id_fk" FOREIGN KEY ("manager_approver_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_admin_decider_user_id_users_id_fk" FOREIGN KEY ("admin_decider_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_ceo_decider_user_id_users_id_fk" FOREIGN KEY ("ceo_decider_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backup_history" ADD CONSTRAINT "backup_history_initiated_by_user_id_users_id_fk" FOREIGN KEY ("initiated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backup_history" ADD CONSTRAINT "backup_history_restore_requested_by_user_id_users_id_fk" FOREIGN KEY ("restore_requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backup_history" ADD CONSTRAINT "backup_history_restore_approved_by_user_id_users_id_fk" FOREIGN KEY ("restore_approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feature_flags" ADD CONSTRAINT "feature_flags_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_invitations" ADD CONSTRAINT "user_invitations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_invitations" ADD CONSTRAINT "user_invitations_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_access_request_grants_active" ON "access_request_grants" USING btree ("user_id","is_active","expires_at");--> statement-breakpoint
CREATE INDEX "idx_access_requests_requester" ON "access_requests" USING btree ("requester_user_id");--> statement-breakpoint
CREATE INDEX "idx_access_requests_status" ON "access_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_backup_history_status" ON "backup_history" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_feature_flags_module" ON "feature_flags" USING btree ("module");--> statement-breakpoint
CREATE INDEX "idx_security_events_resolved" ON "security_events" USING btree ("is_resolved","severity","created_at");--> statement-breakpoint
CREATE INDEX "idx_security_events_user" ON "security_events" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_user_invitations_user" ON "user_invitations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_user_invitations_status" ON "user_invitations" USING btree ("status");--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_revoked_by_user_id_users_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_workflows" ADD CONSTRAINT "approval_workflows_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_audit_logs_module_created" ON "audit_logs" USING btree ("module","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_action_created" ON "audit_logs" USING btree ("action","created_at");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_username_unique" UNIQUE("username");