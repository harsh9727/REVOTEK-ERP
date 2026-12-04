CREATE TYPE "public"."notification_channel" AS ENUM('in_app', 'email', 'whatsapp', 'sms', 'browser_push', 'mobile_push');--> statement-breakpoint
CREATE TYPE "public"."notification_delivery_status" AS ENUM('pending', 'queued', 'processing', 'sent', 'delivered', 'read', 'failed', 'retrying', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."notification_device_platform" AS ENUM('web_push', 'android', 'ios');--> statement-breakpoint
CREATE TYPE "public"."notification_language" AS ENUM('en', 'gu');--> statement-breakpoint
CREATE TYPE "public"."notification_schedule_type" AS ENUM('once', 'recurring', 'daily_digest', 'weekly_summary');--> statement-breakpoint
CREATE TABLE "notification_delivery_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notification_id" uuid NOT NULL,
	"recipient_user_id" uuid,
	"target_address" varchar(255),
	"channel" "notification_channel" NOT NULL,
	"status" "notification_delivery_status" DEFAULT 'pending' NOT NULL,
	"provider_name" varchar(64),
	"provider_message_id" varchar(180),
	"provider_response" jsonb,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"next_retry_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"failure_reason" text,
	"is_permanent_failure" boolean DEFAULT false NOT NULL,
	"idempotency_key" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_job_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schedule_id" uuid,
	"job_type" varchar(48) NOT NULL,
	"status" varchar(32) DEFAULT 'running' NOT NULL,
	"processed_count" integer DEFAULT 0 NOT NULL,
	"created_count" integer DEFAULT 0 NOT NULL,
	"failure_count" integer DEFAULT 0 NOT NULL,
	"error_summary" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "notification_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(160) NOT NULL,
	"module" "notification_category" NOT NULL,
	"event_type" varchar(96) NOT NULL,
	"default_priority" "notification_priority" DEFAULT 'normal' NOT NULL,
	"channels" jsonb DEFAULT '["in_app"]'::jsonb NOT NULL,
	"recipient_types" jsonb DEFAULT '["assigned_employee"]'::jsonb NOT NULL,
	"role_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"department_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"specific_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"escalation_enabled" boolean DEFAULT false NOT NULL,
	"escalation_after_minutes" integer DEFAULT 240 NOT NULL,
	"escalate_to_roles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cooldown_minutes" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(160) NOT NULL,
	"module" "notification_category" NOT NULL,
	"event_type" varchar(96) NOT NULL,
	"schedule_type" "notification_schedule_type" DEFAULT 'once' NOT NULL,
	"priority" "notification_priority" DEFAULT 'normal' NOT NULL,
	"channels" jsonb DEFAULT '["in_app"]'::jsonb NOT NULL,
	"recipient_role_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"recipient_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"title" varchar(180) NOT NULL,
	"message" text NOT NULL,
	"action_path" varchar(180),
	"timezone" varchar(64) DEFAULT 'Asia/Kolkata' NOT NULL,
	"next_run_at" timestamp with time zone NOT NULL,
	"last_run_at" timestamp with time zone,
	"last_status" varchar(32),
	"interval_minutes" integer,
	"is_paused" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"config_key" varchar(40) DEFAULT 'default' NOT NULL,
	"global_enabled" boolean DEFAULT true NOT NULL,
	"in_app_enabled" boolean DEFAULT true NOT NULL,
	"email_enabled" boolean DEFAULT true NOT NULL,
	"whatsapp_enabled" boolean DEFAULT false NOT NULL,
	"sms_enabled" boolean DEFAULT false NOT NULL,
	"browser_push_enabled" boolean DEFAULT false NOT NULL,
	"mobile_push_enabled" boolean DEFAULT false NOT NULL,
	"default_priority" "notification_priority" DEFAULT 'normal' NOT NULL,
	"amc_reminder_days" jsonb DEFAULT '[30,15,7,1,0]'::jsonb NOT NULL,
	"invoice_reminder_days" jsonb DEFAULT '[7,3,1]'::jsonb NOT NULL,
	"supplier_bill_reminder_days" jsonb DEFAULT '[7,3,1]'::jsonb NOT NULL,
	"task_reminder_days" jsonb DEFAULT '[1]'::jsonb NOT NULL,
	"hr_document_reminder_days" jsonb DEFAULT '[30,15,7]'::jsonb NOT NULL,
	"retry_max_attempts" integer DEFAULT 3 NOT NULL,
	"retry_backoff_minutes" integer DEFAULT 10 NOT NULL,
	"escalation_default_minutes" integer DEFAULT 240 NOT NULL,
	"quiet_hours_policy_enabled" boolean DEFAULT false NOT NULL,
	"quiet_hours_start" varchar(5) DEFAULT '22:00' NOT NULL,
	"quiet_hours_end" varchar(5) DEFAULT '08:00' NOT NULL,
	"retention_days" integer DEFAULT 180 NOT NULL,
	"enforce_critical_security_alerts" boolean DEFAULT true NOT NULL,
	"enabled_modules" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_settings_config_key_unique" UNIQUE("config_key")
);
--> statement-breakpoint
CREATE TABLE "notification_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_key" varchar(120) NOT NULL,
	"name" varchar(160) NOT NULL,
	"module" "notification_category" NOT NULL,
	"event_type" varchar(96) NOT NULL,
	"channel" "notification_channel" DEFAULT 'email' NOT NULL,
	"language" "notification_language" DEFAULT 'en' NOT NULL,
	"subject" varchar(240) DEFAULT '' NOT NULL,
	"body" text NOT NULL,
	"variables" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_system_default" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_user_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"platform" "notification_device_platform" NOT NULL,
	"device_label" varchar(120),
	"endpoint" varchar(1000),
	"p256dh" varchar(500),
	"auth_key" varchar(500),
	"push_token" varchar(1000),
	"app_version" varchar(40),
	"is_active" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now(),
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "in_app_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "email_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "whatsapp_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "sms_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "push_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "weekly_summary_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "reminder_alerts_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "sound_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "quiet_hours_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "quiet_hours_start" varchar(5) DEFAULT '22:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "quiet_hours_end" varchar(5) DEFAULT '08:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "dnd_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "module_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "event_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "priority_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_delivery_logs" ADD CONSTRAINT "notification_delivery_logs_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_delivery_logs" ADD CONSTRAINT "notification_delivery_logs_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_job_runs" ADD CONSTRAINT "notification_job_runs_schedule_id_notification_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."notification_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_rules" ADD CONSTRAINT "notification_rules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_rules" ADD CONSTRAINT "notification_rules_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_schedules" ADD CONSTRAINT "notification_schedules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_schedules" ADD CONSTRAINT "notification_schedules_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_templates" ADD CONSTRAINT "notification_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_templates" ADD CONSTRAINT "notification_templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_user_devices" ADD CONSTRAINT "notification_user_devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_notif_delivery_status_retry" ON "notification_delivery_logs" USING btree ("status","next_retry_at");--> statement-breakpoint
CREATE INDEX "idx_notif_delivery_notif" ON "notification_delivery_logs" USING btree ("notification_id","channel");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_notif_delivery_idempotency" ON "notification_delivery_logs" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "idx_notif_job_runs_type_started" ON "notification_job_runs" USING btree ("job_type","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_notification_rules_module_event" ON "notification_rules" USING btree ("module","event_type");--> statement-breakpoint
CREATE INDEX "idx_notif_schedules_next_run" ON "notification_schedules" USING btree ("is_paused","next_run_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_notification_template_key_lang_chan" ON "notification_templates" USING btree ("template_key","channel","language");--> statement-breakpoint
CREATE INDEX "idx_notification_templates_event" ON "notification_templates" USING btree ("module","event_type");--> statement-breakpoint
CREATE INDEX "idx_notif_devices_user_active" ON "notification_user_devices" USING btree ("user_id","is_active");