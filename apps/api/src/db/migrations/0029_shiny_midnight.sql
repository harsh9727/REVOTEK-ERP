CREATE TYPE "public"."notification_priority" AS ENUM('critical', 'high', 'medium', 'normal', 'low');--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE IF NOT EXISTS 'complaints' BEFORE 'inventory';--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE IF NOT EXISTS 'payroll' BEFORE 'system';--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE IF NOT EXISTS 'crm' BEFORE 'system';--> statement-breakpoint
CREATE TABLE "notification_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notification_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"read_at" timestamp with time zone,
	"is_archived" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_reminder_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reminder_key" varchar(200) NOT NULL,
	"module" varchar(48) NOT NULL,
	"entity_type" varchar(64) NOT NULL,
	"entity_id" varchar(64) NOT NULL,
	"trigger_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_reminder_logs_reminder_key_unique" UNIQUE("reminder_key")
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "module" varchar(48);--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "event_type" varchar(96);--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "priority" "notification_priority" DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "related_entity_type" varchar(64);--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "related_entity_id" varchar(64);--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "required_permission" varchar(100);--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "idempotency_key" varchar(200);--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "metadata_json" jsonb;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "created_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "is_archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "is_deleted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_recipients" ADD CONSTRAINT "notification_recipients_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_recipients" ADD CONSTRAINT "notification_recipients_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_notification_recipients_notif_user" ON "notification_recipients" USING btree ("notification_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_notification_recipients_user_state" ON "notification_recipients" USING btree ("user_id","is_deleted","is_archived","is_read");--> statement-breakpoint
CREATE INDEX "idx_notif_reminder_logs_module_date" ON "notification_reminder_logs" USING btree ("module","trigger_date");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_notifications_recipient_state" ON "notifications" USING btree ("recipient_user_id","is_archived","is_read","created_at");--> statement-breakpoint
CREATE INDEX "idx_notifications_category_priority" ON "notifications" USING btree ("category","priority");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_notifications_idempotency" ON "notifications" USING btree ("idempotency_key");