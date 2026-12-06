CREATE TYPE "public"."dms_approval_action" AS ENUM('submitted', 'approved', 'rejected', 'changes_requested', 'resubmitted');--> statement-breakpoint
CREATE TYPE "public"."dms_document_status" AS ENUM('draft', 'pending_approval', 'approved', 'rejected', 'changes_requested', 'archived');--> statement-breakpoint
CREATE TYPE "public"."dms_grantee_type" AS ENUM('employee', 'user', 'department', 'role', 'designation');--> statement-breakpoint
CREATE TYPE "public"."dms_related_module" AS ENUM('hr', 'employee', 'customer', 'site', 'building', 'elevator', 'amc', 'sales', 'finance', 'purchase', 'inventory', 'service', 'legal', 'company', 'other');--> statement-breakpoint
CREATE TYPE "public"."dms_version_status" AS ENUM('active', 'superseded', 'restored');--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE IF NOT EXISTS 'documents' BEFORE 'task';--> statement-breakpoint
CREATE TABLE "dms_activity_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"version_id" uuid,
	"action" varchar(64) NOT NULL,
	"actor_user_id" uuid,
	"actor_name" varchar(150),
	"ip_address" varchar(64),
	"remarks" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dms_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(24) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"icon" varchar(48) DEFAULT 'FileText' NOT NULL,
	"parent_id" uuid,
	"approval_required" boolean DEFAULT false NOT NULL,
	"approval_levels" integer DEFAULT 1 NOT NULL,
	"expiry_tracking_enabled" boolean DEFAULT false NOT NULL,
	"reminder_days" jsonb DEFAULT '[30,15,7,1,0]'::jsonb NOT NULL,
	"retention_days" integer DEFAULT 2555 NOT NULL,
	"default_permission_roles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 100 NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dms_categories_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "dms_document_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"version_id" uuid,
	"step_number" integer DEFAULT 1 NOT NULL,
	"step_label" varchar(120),
	"assigned_approver_user_id" uuid,
	"assigned_role_code" varchar(64),
	"action" "dms_approval_action" NOT NULL,
	"remarks" text,
	"acted_by_user_id" uuid,
	"acted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dms_document_expiry_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"reminder_interval_days" integer NOT NULL,
	"expiry_date" date NOT NULL,
	"notified_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dms_document_favorites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dms_document_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"grantee_type" "dms_grantee_type" NOT NULL,
	"grantee_id" uuid,
	"grantee_code" varchar(80),
	"can_view" boolean DEFAULT true NOT NULL,
	"can_download" boolean DEFAULT true NOT NULL,
	"can_edit_metadata" boolean DEFAULT false NOT NULL,
	"can_upload_version" boolean DEFAULT false NOT NULL,
	"can_approve" boolean DEFAULT false NOT NULL,
	"can_archive" boolean DEFAULT false NOT NULL,
	"can_share" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone,
	"is_revoked" boolean DEFAULT false NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by_user_id" uuid,
	"granted_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dms_document_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"share_type" varchar(24) DEFAULT 'internal' NOT NULL,
	"recipient_user_id" uuid,
	"recipient_department_id" uuid,
	"recipient_role_code" varchar(64),
	"token_hash" varchar(128),
	"can_download" boolean DEFAULT true NOT NULL,
	"can_print" boolean DEFAULT true NOT NULL,
	"can_edit_metadata" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by_user_id" uuid,
	"access_count" integer DEFAULT 0 NOT NULL,
	"last_accessed_at" timestamp with time zone,
	"shared_by_user_id" uuid,
	"remarks" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dms_document_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"version_label" varchar(24) NOT NULL,
	"media_asset_id" uuid NOT NULL,
	"file_name" varchar(255) NOT NULL,
	"mime_type" varchar(120) NOT NULL,
	"file_extension" varchar(16) NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"sha256_hash" varchar(64),
	"change_description" text,
	"version_status" "dms_version_status" DEFAULT 'active' NOT NULL,
	"is_current" boolean DEFAULT true NOT NULL,
	"restored_from_version_id" uuid,
	"uploaded_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dms_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_number" varchar(36) NOT NULL,
	"title" varchar(200) NOT NULL,
	"description" text,
	"category_id" uuid NOT NULL,
	"subcategory_id" uuid,
	"folder_id" uuid,
	"document_type" varchar(100) NOT NULL,
	"related_module" "dms_related_module" DEFAULT 'company' NOT NULL,
	"related_record_id" uuid,
	"customer_id" uuid,
	"employee_id" uuid,
	"site_id" uuid,
	"elevator_id" uuid,
	"amc_contract_id" uuid,
	"commercial_document_id" uuid,
	"department_id" uuid,
	"current_version_id" uuid,
	"current_version_number" integer DEFAULT 1 NOT NULL,
	"current_media_asset_id" uuid NOT NULL,
	"file_name" varchar(255) NOT NULL,
	"mime_type" varchar(120) NOT NULL,
	"file_extension" varchar(16) NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"sha256_hash" varchar(64),
	"document_date" date,
	"expiry_date" date,
	"is_expired" boolean DEFAULT false NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"remarks" text,
	"status" "dms_document_status" DEFAULT 'draft' NOT NULL,
	"is_confidential" boolean DEFAULT false NOT NULL,
	"legal_hold" boolean DEFAULT false NOT NULL,
	"retention_until" date,
	"archived_at" timestamp with time zone,
	"archived_by_user_id" uuid,
	"archive_reason" text,
	"approved_at" timestamp with time zone,
	"approved_by_user_id" uuid,
	"uploaded_by_user_id" uuid,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "dms_documents_document_number_unique" UNIQUE("document_number")
);
--> statement-breakpoint
CREATE TABLE "dms_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(140) NOT NULL,
	"slug" varchar(160) NOT NULL,
	"parent_id" uuid,
	"category_id" uuid,
	"module_scope" "dms_related_module",
	"department_id" uuid,
	"permission_roles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "document_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "dms_activity_logs" ADD CONSTRAINT "dms_activity_logs_document_id_dms_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."dms_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_activity_logs" ADD CONSTRAINT "dms_activity_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_categories" ADD CONSTRAINT "dms_categories_parent_id_dms_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."dms_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_approvals" ADD CONSTRAINT "dms_document_approvals_document_id_dms_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."dms_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_approvals" ADD CONSTRAINT "dms_document_approvals_version_id_dms_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."dms_document_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_approvals" ADD CONSTRAINT "dms_document_approvals_assigned_approver_user_id_users_id_fk" FOREIGN KEY ("assigned_approver_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_approvals" ADD CONSTRAINT "dms_document_approvals_acted_by_user_id_users_id_fk" FOREIGN KEY ("acted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_expiry_logs" ADD CONSTRAINT "dms_document_expiry_logs_document_id_dms_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."dms_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_favorites" ADD CONSTRAINT "dms_document_favorites_document_id_dms_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."dms_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_favorites" ADD CONSTRAINT "dms_document_favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_permissions" ADD CONSTRAINT "dms_document_permissions_document_id_dms_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."dms_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_permissions" ADD CONSTRAINT "dms_document_permissions_revoked_by_user_id_users_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_permissions" ADD CONSTRAINT "dms_document_permissions_granted_by_user_id_users_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_shares" ADD CONSTRAINT "dms_document_shares_document_id_dms_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."dms_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_shares" ADD CONSTRAINT "dms_document_shares_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_shares" ADD CONSTRAINT "dms_document_shares_recipient_department_id_departments_id_fk" FOREIGN KEY ("recipient_department_id") REFERENCES "public"."departments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_shares" ADD CONSTRAINT "dms_document_shares_revoked_by_user_id_users_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_shares" ADD CONSTRAINT "dms_document_shares_shared_by_user_id_users_id_fk" FOREIGN KEY ("shared_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_versions" ADD CONSTRAINT "dms_document_versions_document_id_dms_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."dms_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_versions" ADD CONSTRAINT "dms_document_versions_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_document_versions" ADD CONSTRAINT "dms_document_versions_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_category_id_dms_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."dms_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_subcategory_id_dms_categories_id_fk" FOREIGN KEY ("subcategory_id") REFERENCES "public"."dms_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_folder_id_dms_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."dms_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_commercial_document_id_commercial_documents_id_fk" FOREIGN KEY ("commercial_document_id") REFERENCES "public"."commercial_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_current_media_asset_id_media_assets_id_fk" FOREIGN KEY ("current_media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_archived_by_user_id_users_id_fk" FOREIGN KEY ("archived_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_documents" ADD CONSTRAINT "dms_documents_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_folders" ADD CONSTRAINT "dms_folders_parent_id_dms_folders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."dms_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_folders" ADD CONSTRAINT "dms_folders_category_id_dms_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."dms_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dms_folders" ADD CONSTRAINT "dms_folders_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_dms_activity_doc" ON "dms_activity_logs" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "idx_dms_activity_created" ON "dms_activity_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_dms_categories_parent" ON "dms_categories" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "idx_dms_categories_active" ON "dms_categories" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "idx_dms_approvals_doc" ON "dms_document_approvals" USING btree ("document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_dms_expiry_reminder" ON "dms_document_expiry_logs" USING btree ("document_id","reminder_interval_days","expiry_date");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_dms_favorite_doc_user" ON "dms_document_favorites" USING btree ("document_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_dms_perms_doc" ON "dms_document_permissions" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "idx_dms_perms_grantee" ON "dms_document_permissions" USING btree ("grantee_type","grantee_id");--> statement-breakpoint
CREATE INDEX "idx_dms_shares_doc" ON "dms_document_shares" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "idx_dms_shares_recipient_user" ON "dms_document_shares" USING btree ("recipient_user_id");--> statement-breakpoint
CREATE INDEX "idx_dms_shares_token" ON "dms_document_shares" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_dms_doc_version_num" ON "dms_document_versions" USING btree ("document_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_dms_versions_doc" ON "dms_document_versions" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "idx_dms_versions_media" ON "dms_document_versions" USING btree ("media_asset_id");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_category" ON "dms_documents" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_folder" ON "dms_documents" USING btree ("folder_id");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_status" ON "dms_documents" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_module" ON "dms_documents" USING btree ("related_module");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_customer" ON "dms_documents" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_employee" ON "dms_documents" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_site" ON "dms_documents" USING btree ("site_id");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_elevator" ON "dms_documents" USING btree ("elevator_id");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_amc" ON "dms_documents" USING btree ("amc_contract_id");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_expiry" ON "dms_documents" USING btree ("expiry_date");--> statement-breakpoint
CREATE INDEX "idx_dms_docs_sha256" ON "dms_documents" USING btree ("sha256_hash");--> statement-breakpoint
CREATE INDEX "idx_dms_folders_parent" ON "dms_folders" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "idx_dms_folders_category" ON "dms_folders" USING btree ("category_id");