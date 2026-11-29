CREATE TYPE "public"."password_reset_token_type" AS ENUM('otp', 'reset_grant');--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD COLUMN "token_type" "password_reset_token_type" DEFAULT 'otp' NOT NULL;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;