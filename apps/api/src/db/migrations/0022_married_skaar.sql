CREATE TYPE "public"."crm_customer_type" AS ENUM('individual', 'residential_society', 'builder_developer', 'commercial_building', 'hospital', 'hotel', 'office', 'shopping_mall', 'industrial_building', 'government_organization', 'other');--> statement-breakpoint
CREATE TYPE "public"."crm_priority" AS ENUM('low', 'normal', 'high', 'urgent');--> statement-breakpoint
CREATE TYPE "public"."crm_amc_opportunity_status" AS ENUM('upcoming_expiry', 'renewal_reminder', 'customer_contacted', 'requirement_confirmed', 'amc_quotation', 'negotiation', 'renewed', 'lost');--> statement-breakpoint
CREATE TYPE "public"."crm_communication_type" AS ENUM('phone_call', 'whatsapp', 'email', 'meeting', 'site_visit', 'internal_note', 'other');--> statement-breakpoint
CREATE TYPE "public"."crm_site_visit_purpose" AS ENUM('initial_visit', 'technical_inspection', 'elevator_survey', 'amc_inspection', 'quotation_discussion', 'negotiation_meeting', 'followup_visit');--> statement-breakpoint
CREATE TYPE "public"."crm_site_visit_status" AS ENUM('scheduled', 'completed', 'rescheduled', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."crm_enquiry_category" AS ENUM('new_installation', 'elevator_amc', 'elevator_repair', 'elevator_modernization', 'elevator_replacement', 'emergency_breakdown', 'maintenance_contract', 'other');--> statement-breakpoint
CREATE TYPE "public"."crm_enquiry_stage" AS ENUM('new', 'assigned', 'contacted', 'requirement_understood', 'site_visit_required', 'site_inspection', 'quotation_preparation', 'quotation_sent', 'negotiation', 'converted', 'lost');--> statement-breakpoint
CREATE TYPE "public"."crm_pipeline_stage" AS ENUM('new_lead', 'contacted', 'qualified', 'site_visit', 'requirement_confirmed', 'quotation_preparation', 'quotation_sent', 'negotiation', 'won', 'lost');--> statement-breakpoint
CREATE TYPE "public"."customer_status" AS ENUM('potential', 'active', 'inactive', 'on_hold', 'blacklisted');--> statement-breakpoint
ALTER TYPE "public"."follow_up_status" ADD VALUE IF NOT EXISTS 'pending' BEFORE 'completed';--> statement-breakpoint
ALTER TYPE "public"."follow_up_status" ADD VALUE IF NOT EXISTS 'rescheduled' BEFORE 'missed';--> statement-breakpoint
ALTER TYPE "public"."follow_up_status" ADD VALUE IF NOT EXISTS 'cancelled' BEFORE 'missed';--> statement-breakpoint
ALTER TYPE "public"."follow_up_type" ADD VALUE IF NOT EXISTS 'first_contact';--> statement-breakpoint
ALTER TYPE "public"."follow_up_type" ADD VALUE IF NOT EXISTS 'quotation_followup';--> statement-breakpoint
ALTER TYPE "public"."follow_up_type" ADD VALUE IF NOT EXISTS 'payment_followup';--> statement-breakpoint
ALTER TYPE "public"."follow_up_type" ADD VALUE IF NOT EXISTS 'amc_renewal_followup';--> statement-breakpoint
ALTER TYPE "public"."follow_up_type" ADD VALUE IF NOT EXISTS 'general';--> statement-breakpoint
ALTER TYPE "public"."lead_requirement_type" ADD VALUE IF NOT EXISTS 'repair_maintenance';--> statement-breakpoint
ALTER TYPE "public"."lead_requirement_type" ADD VALUE IF NOT EXISTS 'replacement';--> statement-breakpoint
ALTER TYPE "public"."lead_requirement_type" ADD VALUE IF NOT EXISTS 'emergency_breakdown';--> statement-breakpoint
ALTER TYPE "public"."lead_requirement_type" ADD VALUE IF NOT EXISTS 'inspection';--> statement-breakpoint
ALTER TYPE "public"."lead_requirement_type" ADD VALUE IF NOT EXISTS 'spare_parts';--> statement-breakpoint
ALTER TYPE "public"."lead_requirement_type" ADD VALUE IF NOT EXISTS 'maintenance_contract';--> statement-breakpoint
ALTER TYPE "public"."lead_stage" ADD VALUE IF NOT EXISTS 'interested' BEFORE 'site_visit';--> statement-breakpoint
ALTER TYPE "public"."lead_stage" ADD VALUE IF NOT EXISTS 'qualified' BEFORE 'site_visit';--> statement-breakpoint
ALTER TYPE "public"."lead_stage" ADD VALUE IF NOT EXISTS 'site_visit_required' BEFORE 'site_visit';--> statement-breakpoint
ALTER TYPE "public"."lead_stage" ADD VALUE IF NOT EXISTS 'site_visit_scheduled' BEFORE 'site_visit';--> statement-breakpoint
ALTER TYPE "public"."lead_stage" ADD VALUE IF NOT EXISTS 'quotation_pending' BEFORE 'proposal_sent';--> statement-breakpoint
ALTER TYPE "public"."lead_stage" ADD VALUE IF NOT EXISTS 'quotation_sent' BEFORE 'negotiation';--> statement-breakpoint
ALTER TYPE "public"."lead_stage" ADD VALUE IF NOT EXISTS 'not_interested';--> statement-breakpoint
ALTER TYPE "public"."lead_stage" ADD VALUE IF NOT EXISTS 'on_hold';--> statement-breakpoint
ALTER TYPE "public"."commercial_document_status" ADD VALUE IF NOT EXISTS 'sent' BEFORE 'partially_paid';--> statement-breakpoint
ALTER TYPE "public"."commercial_document_status" ADD VALUE IF NOT EXISTS 'viewed' BEFORE 'partially_paid';--> statement-breakpoint
ALTER TYPE "public"."commercial_document_status" ADD VALUE IF NOT EXISTS 'negotiation' BEFORE 'partially_paid';--> statement-breakpoint
ALTER TYPE "public"."commercial_document_status" ADD VALUE IF NOT EXISTS 'accepted' BEFORE 'partially_paid';--> statement-breakpoint
ALTER TYPE "public"."commercial_document_status" ADD VALUE IF NOT EXISTS 'rejected' BEFORE 'partially_paid';--> statement-breakpoint
ALTER TYPE "public"."commercial_document_status" ADD VALUE IF NOT EXISTS 'expired' BEFORE 'partially_paid';--> statement-breakpoint
ALTER TYPE "public"."commercial_document_status" ADD VALUE IF NOT EXISTS 'revised' BEFORE 'partially_paid';--> statement-breakpoint
CREATE TABLE "crm_activity_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" varchar(64) NOT NULL,
	"entity_id" uuid NOT NULL,
	"action" varchar(64) NOT NULL,
	"previous_value" jsonb,
	"new_value" jsonb,
	"remarks" text,
	"request_id" varchar(64),
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm_amc_opportunities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"opportunity_number" varchar(32) NOT NULL,
	"customer_id" uuid NOT NULL,
	"site_id" uuid,
	"elevator_id" uuid,
	"existing_contract_id" uuid,
	"renewed_contract_id" uuid,
	"existing_provider" varchar(150),
	"current_expiry_date" date,
	"proposed_amc_type" varchar(40) DEFAULT 'comprehensive' NOT NULL,
	"elevators_count" integer DEFAULT 1 NOT NULL,
	"expected_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"assigned_employee_id" uuid,
	"next_follow_up_date" date,
	"status" "crm_amc_opportunity_status" DEFAULT 'upcoming_expiry' NOT NULL,
	"lost_reason" text,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_amc_opportunities_opportunity_number_unique" UNIQUE("opportunity_number")
);
--> statement-breakpoint
CREATE TABLE "crm_communications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid,
	"enquiry_id" uuid,
	"opportunity_id" uuid,
	"customer_id" uuid,
	"follow_up_id" uuid,
	"employee_id" uuid,
	"communication_type" "crm_communication_type" DEFAULT 'phone_call' NOT NULL,
	"communication_at" timestamp with time zone DEFAULT now() NOT NULL,
	"summary" text NOT NULL,
	"outcome" text,
	"next_action" text,
	"attachment_media_id" uuid,
	"is_internal" boolean DEFAULT false NOT NULL,
	"remarks" text,
	"author_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm_enquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_number" varchar(32) NOT NULL,
	"enquiry_date" date NOT NULL,
	"lead_id" uuid,
	"customer_id" uuid,
	"contact_person" varchar(150) NOT NULL,
	"contact_phone" varchar(30),
	"enquiry_type" "crm_enquiry_category" DEFAULT 'new_installation' NOT NULL,
	"interested_service_id" uuid,
	"building_type" "crm_customer_type" DEFAULT 'commercial_building' NOT NULL,
	"floors_count" integer DEFAULT 5 NOT NULL,
	"elevators_count" integer DEFAULT 1 NOT NULL,
	"elevator_capacity_kg" integer,
	"elevator_speed_mps" varchar(32),
	"site_location" varchar(300),
	"budget" numeric(14, 2) DEFAULT '0' NOT NULL,
	"expected_requirement_date" date,
	"description" text,
	"assigned_employee_id" uuid,
	"priority" "crm_priority" DEFAULT 'normal' NOT NULL,
	"stage" "crm_enquiry_stage" DEFAULT 'new' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "crm_enquiries_enquiry_number_unique" UNIQUE("enquiry_number")
);
--> statement-breakpoint
CREATE TABLE "crm_lost_reasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(48) NOT NULL,
	"label" varchar(150) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_lost_reasons_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "crm_opportunities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"opportunity_number" varchar(32) NOT NULL,
	"opportunity_name" varchar(200) NOT NULL,
	"lead_id" uuid,
	"enquiry_id" uuid,
	"customer_id" uuid,
	"service_category" "crm_enquiry_category" DEFAULT 'new_installation' NOT NULL,
	"service_catalogue_id" uuid,
	"estimated_value" numeric(14, 2) DEFAULT '0' NOT NULL,
	"expected_closing_date" date,
	"assigned_employee_id" uuid,
	"probability_percent" integer DEFAULT 10 NOT NULL,
	"stage" "crm_pipeline_stage" DEFAULT 'new_lead' NOT NULL,
	"competitor_info" text,
	"lost_reason_category" varchar(64),
	"lost_reason" text,
	"order_confirmation_ref" varchar(120),
	"won_at" timestamp with time zone,
	"lost_at" timestamp with time zone,
	"remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "crm_opportunities_opportunity_number_unique" UNIQUE("opportunity_number")
);
--> statement-breakpoint
CREATE TABLE "crm_opportunity_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"from_stage" varchar(48),
	"to_stage" varchar(48) NOT NULL,
	"remarks" text,
	"changed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm_service_catalogue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(150) NOT NULL,
	"category" "crm_enquiry_category" DEFAULT 'new_installation' NOT NULL,
	"description" text,
	"default_price_reference" numeric(14, 2),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_service_catalogue_code_unique" UNIQUE("code"),
	CONSTRAINT "crm_service_catalogue_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "crm_site_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visit_number" varchar(32) NOT NULL,
	"lead_id" uuid,
	"enquiry_id" uuid,
	"opportunity_id" uuid,
	"customer_id" uuid,
	"site_id" uuid,
	"visit_date" date NOT NULL,
	"visit_time" varchar(16),
	"assigned_employee_id" uuid,
	"supporting_employee_id" uuid,
	"purpose" "crm_site_visit_purpose" DEFAULT 'technical_inspection' NOT NULL,
	"status" "crm_site_visit_status" DEFAULT 'scheduled' NOT NULL,
	"building_info" text,
	"elevator_info" text,
	"customer_requirements" text,
	"existing_condition" text,
	"technical_observations" text,
	"required_work" text,
	"estimated_material" text,
	"recommendation" text,
	"next_action" text,
	"photo_media_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_site_visits_visit_number_unique" UNIQUE("visit_number")
);
--> statement-breakpoint
ALTER TABLE "lead_follow_ups" ALTER COLUMN "lead_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "lead_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "enquiry_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "opportunity_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "follow_up_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "crm_site_visit_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "amc_opportunity_id" uuid;--> statement-breakpoint
ALTER TABLE "lead_follow_ups" ADD COLUMN "enquiry_id" uuid;--> statement-breakpoint
ALTER TABLE "lead_follow_ups" ADD COLUMN "opportunity_id" uuid;--> statement-breakpoint
ALTER TABLE "lead_follow_ups" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "lead_follow_ups" ADD COLUMN "communication_method" varchar(40);--> statement-breakpoint
ALTER TABLE "lead_follow_ups" ADD COLUMN "discussion_summary" text;--> statement-breakpoint
ALTER TABLE "lead_follow_ups" ADD COLUMN "customer_response" text;--> statement-breakpoint
ALTER TABLE "lead_follow_ups" ADD COLUMN "next_follow_up_date" date;--> statement-breakpoint
ALTER TABLE "lead_follow_ups" ADD COLUMN "next_follow_up_time" varchar(16);--> statement-breakpoint
ALTER TABLE "lead_follow_ups" ADD COLUMN "remarks" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lead_date" date;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lead_name" varchar(180);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "alternate_phone" varchar(30);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "whatsapp_number" varchar(30);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "customer_type" "crm_customer_type" DEFAULT 'commercial_building' NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "area" varchar(120);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "state" varchar(80);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "postal_code" varchar(20);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "interested_service_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "expected_closing_date" date;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "department_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "priority" "crm_priority" DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lost_reason_category" varchar(64);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "competitor_name" varchar(150);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "converted_opportunity_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "internal_remarks" text;--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD COLUMN "site_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD COLUMN "department" varchar(100);--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD COLUMN "alternate_phone" varchar(30);--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD COLUMN "whatsapp_number" varchar(30);--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD COLUMN "preferred_method" varchar(24) DEFAULT 'phone' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD COLUMN "remarks" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "customer_status" "customer_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "pan" varchar(16);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "alternate_phone" varchar(30);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "whatsapp_number" varchar(30);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "communication_address" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "postal_code" varchar(20);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "account_manager_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "customer_source" varchar(120);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "elevators" ADD COLUMN "brand" varchar(100);--> statement-breakpoint
ALTER TABLE "elevators" ADD COLUMN "speed_mps" varchar(32);--> statement-breakpoint
ALTER TABLE "elevators" ADD COLUMN "current_condition" varchar(150);--> statement-breakpoint
ALTER TABLE "elevators" ADD COLUMN "existing_maintenance_provider" varchar(150);--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "building_name" varchar(180);--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "building_type" varchar(80);--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "area" varchar(120);--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "buildings_count" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "contact_person" varchar(150);--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "contact_phone" varchar(30);--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "remarks" text;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "lead_id" uuid;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "enquiry_id" uuid;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "opportunity_id" uuid;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "amc_opportunity_id" uuid;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "sales_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "valid_until" date;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "viewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD COLUMN "revision_of_document_id" uuid;--> statement-breakpoint
ALTER TABLE "crm_activity_logs" ADD CONSTRAINT "crm_activity_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_amc_opportunities" ADD CONSTRAINT "crm_amc_opportunities_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_amc_opportunities" ADD CONSTRAINT "crm_amc_opportunities_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_amc_opportunities" ADD CONSTRAINT "crm_amc_opportunities_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_amc_opportunities" ADD CONSTRAINT "crm_amc_opportunities_existing_contract_id_amc_contracts_id_fk" FOREIGN KEY ("existing_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_amc_opportunities" ADD CONSTRAINT "crm_amc_opportunities_renewed_contract_id_amc_contracts_id_fk" FOREIGN KEY ("renewed_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_amc_opportunities" ADD CONSTRAINT "crm_amc_opportunities_assigned_employee_id_employees_id_fk" FOREIGN KEY ("assigned_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_communications" ADD CONSTRAINT "crm_communications_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_communications" ADD CONSTRAINT "crm_communications_enquiry_id_crm_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."crm_enquiries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_communications" ADD CONSTRAINT "crm_communications_opportunity_id_crm_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."crm_opportunities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_communications" ADD CONSTRAINT "crm_communications_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_communications" ADD CONSTRAINT "crm_communications_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_communications" ADD CONSTRAINT "crm_communications_attachment_media_id_media_assets_id_fk" FOREIGN KEY ("attachment_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_communications" ADD CONSTRAINT "crm_communications_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_enquiries" ADD CONSTRAINT "crm_enquiries_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_enquiries" ADD CONSTRAINT "crm_enquiries_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_enquiries" ADD CONSTRAINT "crm_enquiries_interested_service_id_crm_service_catalogue_id_fk" FOREIGN KEY ("interested_service_id") REFERENCES "public"."crm_service_catalogue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_enquiries" ADD CONSTRAINT "crm_enquiries_assigned_employee_id_employees_id_fk" FOREIGN KEY ("assigned_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_enquiry_id_crm_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."crm_enquiries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_service_catalogue_id_crm_service_catalogue_id_fk" FOREIGN KEY ("service_catalogue_id") REFERENCES "public"."crm_service_catalogue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_assigned_employee_id_employees_id_fk" FOREIGN KEY ("assigned_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_opportunity_history" ADD CONSTRAINT "crm_opportunity_history_opportunity_id_crm_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."crm_opportunities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_opportunity_history" ADD CONSTRAINT "crm_opportunity_history_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_site_visits" ADD CONSTRAINT "crm_site_visits_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_site_visits" ADD CONSTRAINT "crm_site_visits_enquiry_id_crm_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."crm_enquiries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_site_visits" ADD CONSTRAINT "crm_site_visits_opportunity_id_crm_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."crm_opportunities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_site_visits" ADD CONSTRAINT "crm_site_visits_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_site_visits" ADD CONSTRAINT "crm_site_visits_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_site_visits" ADD CONSTRAINT "crm_site_visits_assigned_employee_id_employees_id_fk" FOREIGN KEY ("assigned_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_site_visits" ADD CONSTRAINT "crm_site_visits_supporting_employee_id_employees_id_fk" FOREIGN KEY ("supporting_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_crm_activity_entity" ON "crm_activity_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "idx_crm_activity_created" ON "crm_activity_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_crm_amc_opps_customer" ON "crm_amc_opportunities" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_crm_amc_opps_status" ON "crm_amc_opportunities" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_crm_comms_lead" ON "crm_communications" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "idx_crm_comms_customer" ON "crm_communications" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_crm_enquiries_stage" ON "crm_enquiries" USING btree ("stage");--> statement-breakpoint
CREATE INDEX "idx_crm_enquiries_customer" ON "crm_enquiries" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_crm_enquiries_lead" ON "crm_enquiries" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "idx_crm_opps_stage" ON "crm_opportunities" USING btree ("stage");--> statement-breakpoint
CREATE INDEX "idx_crm_opps_lead" ON "crm_opportunities" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "idx_crm_opps_customer" ON "crm_opportunities" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_crm_opp_hist_opp" ON "crm_opportunity_history" USING btree ("opportunity_id");--> statement-breakpoint
CREATE INDEX "idx_crm_site_visits_date" ON "crm_site_visits" USING btree ("visit_date");--> statement-breakpoint
CREATE INDEX "idx_crm_site_visits_lead" ON "crm_site_visits" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "idx_crm_site_visits_customer" ON "crm_site_visits" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_account_manager_employee_id_employees_id_fk" FOREIGN KEY ("account_manager_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD CONSTRAINT "commercial_documents_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD CONSTRAINT "commercial_documents_sales_employee_id_employees_id_fk" FOREIGN KEY ("sales_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_lead_follow_ups_customer_id" ON "lead_follow_ups" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_lead_follow_ups_status" ON "lead_follow_ups" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_leads_assigned_emp" ON "leads" USING btree ("assigned_employee_id");