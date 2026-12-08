-- Phase 2B Additive Mobile Foundations Migration (Zero Destructive Changes)
ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "device_id" varchar(128);--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "refresh_token_hash" varchar(128);--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "refresh_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "last_refreshed_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_sessions_refresh_token_hash_unique" ON "user_sessions" USING btree ("refresh_token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_user_sessions_device_id" ON "user_sessions" USING btree ("user_id","device_id");--> statement-breakpoint

ALTER TABLE "sites" ADD COLUMN IF NOT EXISTS "latitude" numeric(10, 7);--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN IF NOT EXISTS "longitude" numeric(10, 7);--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN IF NOT EXISTS "geofence_radius_meters" integer DEFAULT 250 NOT NULL;--> statement-breakpoint

ALTER TABLE "notification_user_devices" ADD COLUMN IF NOT EXISTS "device_id" varchar(128);--> statement-breakpoint
ALTER TABLE "notification_user_devices" ADD COLUMN IF NOT EXISTS "os_version" varchar(64);--> statement-breakpoint
ALTER TABLE "notification_user_devices" ADD COLUMN IF NOT EXISTS "device_model" varchar(120);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_notif_devices_user_device" ON "notification_user_devices" USING btree ("user_id","device_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "action_location_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"employee_id" uuid REFERENCES "employees"("id") ON DELETE set null,
	"action_type" varchar(48) NOT NULL,
	"entity_type" varchar(48) NOT NULL,
	"entity_id" uuid NOT NULL,
	"site_id" uuid REFERENCES "sites"("id") ON DELETE set null,
	"latitude" numeric(10, 7) NOT NULL,
	"longitude" numeric(10, 7) NOT NULL,
	"accuracy_meters" numeric(8, 2),
	"altitude_meters" numeric(8, 2),
	"distance_from_site_meters" integer,
	"geofence_status" varchar(32) DEFAULT 'not_evaluated' NOT NULL,
	"is_mock_location" boolean DEFAULT false NOT NULL,
	"device_id" varchar(128),
	"app_version" varchar(40),
	"captured_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metadata_json" jsonb
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_action_location_emp_captured" ON "action_location_events" USING btree ("employee_id","captured_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_action_location_entity" ON "action_location_events" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_action_location_action_captured" ON "action_location_events" USING btree ("action_type","captured_at");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "mobile_idempotency_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"method" varchar(12) NOT NULL,
	"path" varchar(240) NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"status" varchar(24) DEFAULT 'in_progress' NOT NULL,
	"response_status" integer,
	"response_body" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_mobile_idempotency_user_method_path_key" ON "mobile_idempotency_keys" USING btree ("user_id","method","path","idempotency_key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_mobile_idempotency_expires_at" ON "mobile_idempotency_keys" USING btree ("expires_at");
