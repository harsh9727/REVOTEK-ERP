CREATE TYPE "public"."guidance_article_type" AS ENUM('module_guide', 'tutorial', 'troubleshooting', 'quick_start', 'best_practice', 'policy_note');--> statement-breakpoint
CREATE TYPE "public"."guidance_impact_level" AS ENUM('direct', 'indirect', 'potential', 'none');--> statement-breakpoint
CREATE TYPE "public"."guidance_publication_status" AS ENUM('draft', 'in_review', 'approved', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."guidance_verification_status" AS ENUM('verified_implemented', 'partially_implemented', 'planned', 'requires_confirmation');--> statement-breakpoint
CREATE TABLE "guidance_announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(180) NOT NULL,
	"message" text NOT NULL,
	"severity" varchar(20) DEFAULT 'info' NOT NULL,
	"target_role_codes_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"related_article_id" uuid,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guidance_article_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"article_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"title" varchar(220) NOT NULL,
	"summary" text NOT NULL,
	"content_blocks_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status_at_snapshot" "guidance_publication_status" NOT NULL,
	"change_note" varchar(400),
	"author_user_id" uuid,
	"reviewer_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guidance_articles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(120) NOT NULL,
	"title" varchar(220) NOT NULL,
	"summary" text NOT NULL,
	"article_type" "guidance_article_type" NOT NULL,
	"module_id" uuid,
	"category_id" uuid,
	"status" "guidance_publication_status" DEFAULT 'draft' NOT NULL,
	"verification_status" "guidance_verification_status" DEFAULT 'verified_implemented' NOT NULL,
	"content_blocks_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"search_tags_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"visible_role_codes_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"required_permission_code" varchar(120),
	"related_article_slugs_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_references_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"estimated_read_minutes" integer DEFAULT 4 NOT NULL,
	"is_quick_start" boolean DEFAULT false NOT NULL,
	"is_popular" boolean DEFAULT false NOT NULL,
	"is_system_guide" boolean DEFAULT false NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"view_count" integer DEFAULT 0 NOT NULL,
	"helpful_count" integer DEFAULT 0 NOT NULL,
	"not_helpful_count" integer DEFAULT 0 NOT NULL,
	"author_user_id" uuid,
	"reviewer_user_id" uuid,
	"published_by_user_id" uuid,
	"published_at" timestamp with time zone,
	"cover_media_asset_id" uuid,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "guidance_articles_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "guidance_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(80) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"icon_name" varchar(60),
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guidance_categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "guidance_faqs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"module_id" uuid,
	"entry_kind" varchar(30) DEFAULT 'faq' NOT NULL,
	"category" varchar(80) NOT NULL,
	"question_or_problem" varchar(300) NOT NULL,
	"answer_or_resolution" text NOT NULL,
	"possible_reason" text,
	"resolution_steps_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"required_permission_code" varchar(120),
	"escalation_role" varchar(100),
	"related_feature_name" varchar(150),
	"search_keywords" varchar(400),
	"helpful_count" integer DEFAULT 0 NOT NULL,
	"not_helpful_count" integer DEFAULT 0 NOT NULL,
	"status" "guidance_publication_status" DEFAULT 'published' NOT NULL,
	"visible_role_codes_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guidance_favorites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"article_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guidance_features" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"module_id" uuid NOT NULL,
	"feature_code" varchar(100) NOT NULL,
	"name" varchar(180) NOT NULL,
	"purpose" text NOT NULL,
	"business_use_case" text NOT NULL,
	"how_to_use_steps_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"required_permissions_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"input_parameters_text" text,
	"output_result_text" text,
	"api_endpoint" varchar(180),
	"service_function" varchar(180),
	"frontend_component" varchar(180),
	"db_operations_text" text,
	"validation_rules_text" text,
	"error_scenarios_text" text,
	"cross_module_effects_text" text,
	"implementation_status" "guidance_verification_status" DEFAULT 'verified_implemented' NOT NULL,
	"source_ref" varchar(250),
	"status" "guidance_publication_status" DEFAULT 'published' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guidance_features_feature_code_unique" UNIQUE("feature_code")
);
--> statement-breakpoint
CREATE TABLE "guidance_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"target_type" varchar(30) NOT NULL,
	"target_id" uuid NOT NULL,
	"is_helpful" boolean NOT NULL,
	"comment" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guidance_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"module_id" uuid NOT NULL,
	"page_name" varchar(150) NOT NULL,
	"form_name" varchar(150) NOT NULL,
	"field_name" varchar(120) NOT NULL,
	"display_label" varchar(150) NOT NULL,
	"field_type" varchar(50) NOT NULL,
	"is_required" boolean DEFAULT false NOT NULL,
	"is_auto_generated" boolean DEFAULT false NOT NULL,
	"is_editable" boolean DEFAULT true NOT NULL,
	"editable_roles_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"purpose" text NOT NULL,
	"why_exists" text NOT NULL,
	"how_to_enter" text NOT NULL,
	"valid_format" varchar(250),
	"example_value" varchar(250),
	"default_value" varchar(150),
	"validation_rules_text" text,
	"db_column_name" varchar(120),
	"db_table_name" varchar(120),
	"data_source_description" varchar(250),
	"field_dependencies_text" text,
	"cross_module_impact_text" text,
	"common_mistakes_text" text,
	"related_field_ids_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"verification_status" "guidance_verification_status" DEFAULT 'verified_implemented' NOT NULL,
	"source_ref" varchar(250),
	"status" "guidance_publication_status" DEFAULT 'published' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guidance_glossary" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"term" varchar(150) NOT NULL,
	"gujarati_term" varchar(180),
	"short_definition" text NOT NULL,
	"gujarati_explanation" text,
	"business_meaning" text NOT NULL,
	"module_id" uuid,
	"example_usage" text,
	"related_terms_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "guidance_publication_status" DEFAULT 'published' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guidance_glossary_term_unique" UNIQUE("term")
);
--> statement-breakpoint
CREATE TABLE "guidance_impact_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"module_id" uuid NOT NULL,
	"operation_type" varchar(40) NOT NULL,
	"operation_title" varchar(180) NOT NULL,
	"current_module_changes" text NOT NULL,
	"affected_db_tables_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"affected_modules_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"triggered_notifications_text" text,
	"affected_reports_metrics_text" text,
	"required_permissions_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"historical_record_behavior" text NOT NULL,
	"restrictions_text" text,
	"is_reversible" boolean DEFAULT false NOT NULL,
	"reversal_instructions" text,
	"failure_handling_text" text,
	"overall_impact_level" "guidance_impact_level" DEFAULT 'direct' NOT NULL,
	"source_ref" varchar(250),
	"verification_status" "guidance_verification_status" DEFAULT 'verified_implemented' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guidance_module_relationships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_module_id" uuid NOT NULL,
	"target_module_id" uuid NOT NULL,
	"relationship_label" varchar(150) NOT NULL,
	"purpose" text NOT NULL,
	"data_transferred" text NOT NULL,
	"db_relationship_ref" varchar(250),
	"api_or_service_ref" varchar(250),
	"trigger_action" varchar(150),
	"direction" varchar(30) DEFAULT 'outgoing' NOT NULL,
	"is_mandatory" boolean DEFAULT false NOT NULL,
	"verification_status" "guidance_verification_status" DEFAULT 'verified_implemented' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guidance_modules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(80) NOT NULL,
	"name" varchar(150) NOT NULL,
	"summary" text NOT NULL,
	"why_developed" text NOT NULL,
	"problem_solved" text NOT NULL,
	"objectives_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"target_roles_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"business_owner_role" varchar(100),
	"frontend_base_path" varchar(150),
	"backend_api_prefix" varchar(150),
	"primary_tables_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"implementation_status" "guidance_verification_status" DEFAULT 'verified_implemented' NOT NULL,
	"required_permission_code" varchar(120),
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guidance_modules_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "guidance_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"article_id" uuid NOT NULL,
	"user_id" uuid,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guidance_workflows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"module_id" uuid NOT NULL,
	"workflow_code" varchar(100) NOT NULL,
	"name" varchar(180) NOT NULL,
	"summary" text NOT NULL,
	"trigger_event" varchar(200) NOT NULL,
	"steps_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"business_rules_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"common_mistakes_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"implementation_status" "guidance_verification_status" DEFAULT 'verified_implemented' NOT NULL,
	"source_ref" varchar(250),
	"status" "guidance_publication_status" DEFAULT 'published' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guidance_workflows_workflow_code_unique" UNIQUE("workflow_code")
);
--> statement-breakpoint
ALTER TABLE "guidance_announcements" ADD CONSTRAINT "guidance_announcements_related_article_id_guidance_articles_id_fk" FOREIGN KEY ("related_article_id") REFERENCES "public"."guidance_articles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_article_versions" ADD CONSTRAINT "guidance_article_versions_article_id_guidance_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."guidance_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_article_versions" ADD CONSTRAINT "guidance_article_versions_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_article_versions" ADD CONSTRAINT "guidance_article_versions_reviewer_user_id_users_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_articles" ADD CONSTRAINT "guidance_articles_module_id_guidance_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."guidance_modules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_articles" ADD CONSTRAINT "guidance_articles_category_id_guidance_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."guidance_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_articles" ADD CONSTRAINT "guidance_articles_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_articles" ADD CONSTRAINT "guidance_articles_reviewer_user_id_users_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_articles" ADD CONSTRAINT "guidance_articles_published_by_user_id_users_id_fk" FOREIGN KEY ("published_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_articles" ADD CONSTRAINT "guidance_articles_cover_media_asset_id_media_assets_id_fk" FOREIGN KEY ("cover_media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_faqs" ADD CONSTRAINT "guidance_faqs_module_id_guidance_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."guidance_modules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_favorites" ADD CONSTRAINT "guidance_favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_favorites" ADD CONSTRAINT "guidance_favorites_article_id_guidance_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."guidance_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_features" ADD CONSTRAINT "guidance_features_module_id_guidance_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."guidance_modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_feedback" ADD CONSTRAINT "guidance_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_fields" ADD CONSTRAINT "guidance_fields_module_id_guidance_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."guidance_modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_glossary" ADD CONSTRAINT "guidance_glossary_module_id_guidance_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."guidance_modules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_impact_rules" ADD CONSTRAINT "guidance_impact_rules_module_id_guidance_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."guidance_modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_module_relationships" ADD CONSTRAINT "guidance_module_relationships_source_module_id_guidance_modules_id_fk" FOREIGN KEY ("source_module_id") REFERENCES "public"."guidance_modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_module_relationships" ADD CONSTRAINT "guidance_module_relationships_target_module_id_guidance_modules_id_fk" FOREIGN KEY ("target_module_id") REFERENCES "public"."guidance_modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_views" ADD CONSTRAINT "guidance_views_article_id_guidance_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."guidance_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_views" ADD CONSTRAINT "guidance_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_workflows" ADD CONSTRAINT "guidance_workflows_module_id_guidance_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."guidance_modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_guidance_announcements_active" ON "guidance_announcements" USING btree ("is_active","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_guidance_article_version" ON "guidance_article_versions" USING btree ("article_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_guidance_versions_article" ON "guidance_article_versions" USING btree ("article_id");--> statement-breakpoint
CREATE INDEX "idx_guidance_articles_status_type" ON "guidance_articles" USING btree ("status","article_type");--> statement-breakpoint
CREATE INDEX "idx_guidance_articles_module" ON "guidance_articles" USING btree ("module_id");--> statement-breakpoint
CREATE INDEX "idx_guidance_articles_category" ON "guidance_articles" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "idx_guidance_articles_updated" ON "guidance_articles" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "idx_guidance_articles_deleted" ON "guidance_articles" USING btree ("deleted_at");--> statement-breakpoint
CREATE INDEX "idx_guidance_categories_active" ON "guidance_categories" USING btree ("is_active","display_order");--> statement-breakpoint
CREATE INDEX "idx_guidance_faqs_module_kind" ON "guidance_faqs" USING btree ("module_id","entry_kind","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_guidance_favorite_user_article" ON "guidance_favorites" USING btree ("user_id","article_id");--> statement-breakpoint
CREATE INDEX "idx_guidance_favorites_user" ON "guidance_favorites" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_guidance_features_module" ON "guidance_features" USING btree ("module_id");--> statement-breakpoint
CREATE INDEX "idx_guidance_features_status" ON "guidance_features" USING btree ("implementation_status");--> statement-breakpoint
CREATE INDEX "idx_guidance_feedback_target" ON "guidance_feedback" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_guidance_field_form_key" ON "guidance_fields" USING btree ("module_id","form_name","field_name");--> statement-breakpoint
CREATE INDEX "idx_guidance_fields_module" ON "guidance_fields" USING btree ("module_id");--> statement-breakpoint
CREATE INDEX "idx_guidance_fields_table" ON "guidance_fields" USING btree ("db_table_name");--> statement-breakpoint
CREATE INDEX "idx_guidance_fields_required" ON "guidance_fields" USING btree ("is_required");--> statement-breakpoint
CREATE INDEX "idx_guidance_glossary_module" ON "guidance_glossary" USING btree ("module_id");--> statement-breakpoint
CREATE INDEX "idx_guidance_impact_mod_op" ON "guidance_impact_rules" USING btree ("module_id","operation_type");--> statement-breakpoint
CREATE INDEX "idx_guidance_rel_source" ON "guidance_module_relationships" USING btree ("source_module_id");--> statement-breakpoint
CREATE INDEX "idx_guidance_rel_target" ON "guidance_module_relationships" USING btree ("target_module_id");--> statement-breakpoint
CREATE INDEX "idx_guidance_modules_order_active" ON "guidance_modules" USING btree ("display_order","is_active");--> statement-breakpoint
CREATE INDEX "idx_guidance_views_article_date" ON "guidance_views" USING btree ("article_id","viewed_at");--> statement-breakpoint
CREATE INDEX "idx_guidance_workflows_module" ON "guidance_workflows" USING btree ("module_id");