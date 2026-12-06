CREATE TYPE "public"."customer_address_type" AS ENUM('billing', 'communication', 'registered', 'branch');--> statement-breakpoint
CREATE TYPE "public"."customer_document_category" AS ENUM('agreement', 'amc_contract', 'gst_certificate', 'pan_document', 'purchase_order', 'work_order', 'technical_doc', 'site_photo', 'elevator_doc', 'inspection_report', 'other');--> statement-breakpoint
CREATE TYPE "public"."customer_document_status" AS ENUM('active', 'expired', 'archived');--> statement-breakpoint
ALTER TYPE "public"."customer_type" ADD VALUE IF NOT EXISTS 'hotel' BEFORE 'industrial';--> statement-breakpoint
ALTER TYPE "public"."customer_type" ADD VALUE IF NOT EXISTS 'office' BEFORE 'industrial';--> statement-breakpoint
ALTER TYPE "public"."customer_type" ADD VALUE IF NOT EXISTS 'shopping_mall' BEFORE 'industrial';--> statement-breakpoint
ALTER TYPE "public"."customer_type" ADD VALUE IF NOT EXISTS 'government' BEFORE 'individual';--> statement-breakpoint
ALTER TYPE "public"."customer_type" ADD VALUE IF NOT EXISTS 'other';--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE IF NOT EXISTS 'customer' BEFORE 'task';--> statement-breakpoint
CREATE TABLE "customer_activity_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"entity_type" varchar(64) NOT NULL,
	"entity_id" uuid,
	"action" varchar(64) NOT NULL,
	"previous_value" jsonb,
	"new_value" jsonb,
	"remarks" text,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"address_type" "customer_address_type" DEFAULT 'billing' NOT NULL,
	"address_line_1" varchar(250) NOT NULL,
	"address_line_2" varchar(250),
	"area" varchar(120),
	"city" varchar(80) NOT NULL,
	"district" varchar(80),
	"state" varchar(80),
	"postal_code" varchar(20),
	"country" varchar(80) DEFAULT 'India' NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_code" varchar(32) NOT NULL,
	"customer_id" uuid NOT NULL,
	"site_id" uuid,
	"elevator_id" uuid,
	"media_asset_id" uuid NOT NULL,
	"category" "customer_document_category" DEFAULT 'other' NOT NULL,
	"document_name" varchar(180) NOT NULL,
	"expiry_date" date,
	"status" "customer_document_status" DEFAULT 'active' NOT NULL,
	"is_confidential" boolean DEFAULT false NOT NULL,
	"remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_documents_document_code_unique" UNIQUE("document_code")
);
--> statement-breakpoint
CREATE TABLE "customer_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"previous_status" varchar(32),
	"new_status" varchar(32) NOT NULL,
	"reason" text,
	"changed_by_user_id" uuid,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD COLUMN "contact_code" varchar(32);--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD COLUMN "is_archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "customer_category" varchar(120);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "registration_date" date;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "contact_person_name" varchar(150);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "contact_designation" varchar(100);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "business_reg_details" varchar(200);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "tax_category" varchar(64);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "alternate_email" varchar(255);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "preferred_method" varchar(24) DEFAULT 'phone' NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "same_as_billing_address" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "country" varchar(80) DEFAULT 'India';--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "profile_photo_media_id" uuid;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "company_logo_media_id" uuid;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "is_archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "archived_by" uuid;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "archive_reason" text;--> statement-breakpoint
ALTER TABLE "elevators" ADD COLUMN "controller_details" varchar(180);--> statement-breakpoint
ALTER TABLE "elevators" ADD COLUMN "warranty_start_date" date;--> statement-breakpoint
ALTER TABLE "elevators" ADD COLUMN "technical_remarks" text;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "site_manager_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "photo_media_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "document_media_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "is_archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customer_activity_logs" ADD CONSTRAINT "customer_activity_logs_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_activity_logs" ADD CONSTRAINT "customer_activity_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_documents" ADD CONSTRAINT "customer_documents_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_documents" ADD CONSTRAINT "customer_documents_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_documents" ADD CONSTRAINT "customer_documents_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_documents" ADD CONSTRAINT "customer_documents_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_status_history" ADD CONSTRAINT "customer_status_history_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_status_history" ADD CONSTRAINT "customer_status_history_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_customer_activity_cust" ON "customer_activity_logs" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_customer_activity_created" ON "customer_activity_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_customer_addresses_customer_id" ON "customer_addresses" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_customer_docs_customer" ON "customer_documents" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_customer_docs_status" ON "customer_documents" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_customer_status_hist_cust" ON "customer_status_history" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_site_manager_employee_id_employees_id_fk" FOREIGN KEY ("site_manager_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;