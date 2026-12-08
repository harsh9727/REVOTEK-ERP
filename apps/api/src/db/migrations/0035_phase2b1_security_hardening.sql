-- Phase 2B.1 Additive Security Hardening & Concurrency Migration (Zero Destructive Changes)
CREATE TABLE IF NOT EXISTS "user_refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL REFERENCES "user_sessions"("id") ON DELETE cascade,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"token_hash" varchar(128) NOT NULL,
	"replaced_by_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_user_refresh_tokens_token_hash" ON "user_refresh_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_user_refresh_tokens_session_consumed" ON "user_refresh_tokens" USING btree ("session_id","consumed_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_user_refresh_tokens_user_id" ON "user_refresh_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_user_refresh_tokens_expires_at" ON "user_refresh_tokens" USING btree ("expires_at");--> statement-breakpoint
INSERT INTO "user_refresh_tokens" ("session_id", "user_id", "token_hash", "expires_at", "revoked_at", "created_at")
SELECT s."id", s."user_id", s."refresh_token_hash", COALESCE(s."refresh_expires_at", s."expires_at"), s."revoked_at", s."created_at"
FROM "user_sessions" s
WHERE s."refresh_token_hash" IS NOT NULL
ON CONFLICT ("token_hash") DO NOTHING;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_tasks_active_amc_visit" ON "tasks" USING btree ("amc_visit_id") WHERE ("amc_visit_id" IS NOT NULL AND "deleted_at" IS NULL);
