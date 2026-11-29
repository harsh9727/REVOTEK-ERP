ALTER TABLE "password_reset_tokens" ADD COLUMN "purpose" varchar(48) DEFAULT 'password_reset' NOT NULL;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "idx_password_reset_tokens_user_purpose" ON "password_reset_tokens" USING btree ("user_id","purpose");