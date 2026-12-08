-- Phase 3C Additive Employee Self-Service (ESS) Migration (Zero Destructive Changes)
CREATE TABLE IF NOT EXISTS "employee_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_number" varchar(40) NOT NULL,
	"employee_id" uuid NOT NULL REFERENCES "employees"("id") ON DELETE cascade,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"category" varchar(40) NOT NULL,
	"subject" varchar(200) NOT NULL,
	"description" text NOT NULL,
	"requested_data_json" jsonb,
	"attachment_media_id" uuid REFERENCES "media_assets"("id") ON DELETE set null,
	"status" varchar(30) DEFAULT 'pending' NOT NULL,
	"reviewed_by_user_id" uuid REFERENCES "users"("id") ON DELETE set null,
	"reviewed_at" timestamp with time zone,
	"hr_remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employee_requests_request_number_unique" UNIQUE("request_number")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_employee_requests_emp_created" ON "employee_requests" USING btree ("employee_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_employee_requests_user_status" ON "employee_requests" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_employee_requests_cat_status" ON "employee_requests" USING btree ("category","status");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "employee_request_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL REFERENCES "employee_requests"("id") ON DELETE cascade,
	"author_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"message" text NOT NULL,
	"attachment_media_id" uuid REFERENCES "media_assets"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_employee_request_comments_req_created" ON "employee_request_comments" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "company_announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"body" text NOT NULL,
	"category" varchar(40) DEFAULT 'announcement' NOT NULL,
	"priority" varchar(20) DEFAULT 'normal' NOT NULL,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"target_department_id" uuid REFERENCES "departments"("id") ON DELETE set null,
	"target_role_code" varchar(64),
	"attachment_media_id" uuid REFERENCES "media_assets"("id") ON DELETE set null,
	"status" varchar(20) DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_by" uuid REFERENCES "users"("id") ON DELETE set null,
	"updated_by" uuid REFERENCES "users"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_company_announcements_status_pub" ON "company_announcements" USING btree ("status","published_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_company_announcements_cat_status" ON "company_announcements" USING btree ("category","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_company_announcements_dept" ON "company_announcements" USING btree ("target_department_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "announcement_reads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"announcement_id" uuid NOT NULL REFERENCES "company_announcements"("id") ON DELETE cascade,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_announcement_reads_ann_user" ON "announcement_reads" USING btree ("announcement_id","user_id");
