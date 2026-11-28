CREATE TYPE "public"."customer_type" AS ENUM('builder', 'society', 'commercial', 'hospital', 'industrial', 'individual');--> statement-breakpoint
CREATE TYPE "public"."elevator_drive_type" AS ENUM('traction', 'mrl', 'hydraulic');--> statement-breakpoint
CREATE TYPE "public"."elevator_status" AS ENUM('operational', 'under_maintenance', 'breakdown', 'modernizing', 'decommissioned');--> statement-breakpoint
CREATE TYPE "public"."elevator_type" AS ENUM('passenger', 'goods', 'hospital', 'capsule', 'dumbwaiter');--> statement-breakpoint
CREATE TABLE "customer_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"full_name" varchar(150) NOT NULL,
	"designation" varchar(100),
	"phone" varchar(30) NOT NULL,
	"email" varchar(255),
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_code" varchar(32) NOT NULL,
	"company_name" varchar(180) NOT NULL,
	"customer_type" "customer_type" DEFAULT 'commercial' NOT NULL,
	"gstin" varchar(24),
	"primary_phone" varchar(30) NOT NULL,
	"email" varchar(255),
	"billing_address" text,
	"city" varchar(80),
	"state" varchar(80),
	"source_lead_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "customers_customer_code_unique" UNIQUE("customer_code")
);
--> statement-breakpoint
CREATE TABLE "elevator_service_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"elevator_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"service_type" varchar(80) NOT NULL,
	"technician_employee_id" uuid,
	"summary" text NOT NULL,
	"parts_replaced" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "elevators" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"elevator_code" varchar(32) NOT NULL,
	"site_id" uuid NOT NULL,
	"elevator_name" varchar(120) NOT NULL,
	"serial_number" varchar(100),
	"make_model" varchar(150) NOT NULL,
	"elevator_type" "elevator_type" DEFAULT 'passenger' NOT NULL,
	"drive_type" "elevator_drive_type" DEFAULT 'mrl' NOT NULL,
	"capacity_kg" integer DEFAULT 680 NOT NULL,
	"stops_count" integer DEFAULT 5 NOT NULL,
	"installation_date" date,
	"warranty_expiry_date" date,
	"status" "elevator_status" DEFAULT 'operational' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "elevators_elevator_code_unique" UNIQUE("elevator_code")
);
--> statement-breakpoint
CREATE TABLE "sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_code" varchar(32) NOT NULL,
	"customer_id" uuid NOT NULL,
	"site_name" varchar(180) NOT NULL,
	"address" text NOT NULL,
	"city" varchar(80) NOT NULL,
	"state" varchar(80),
	"postal_code" varchar(20),
	"floors_count" integer DEFAULT 5 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "sites_site_code_unique" UNIQUE("site_code")
);
--> statement-breakpoint
ALTER TABLE "customer_contacts" ADD CONSTRAINT "customer_contacts_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_source_lead_id_leads_id_fk" FOREIGN KEY ("source_lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elevator_service_history" ADD CONSTRAINT "elevator_service_history_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elevator_service_history" ADD CONSTRAINT "elevator_service_history_technician_employee_id_employees_id_fk" FOREIGN KEY ("technician_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elevators" ADD CONSTRAINT "elevators_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_customer_contacts_customer_id" ON "customer_contacts" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_customers_phone" ON "customers" USING btree ("primary_phone");--> statement-breakpoint
CREATE INDEX "idx_customers_deleted_at" ON "customers" USING btree ("deleted_at");--> statement-breakpoint
CREATE INDEX "idx_elevator_service_history_elevator_id" ON "elevator_service_history" USING btree ("elevator_id");--> statement-breakpoint
CREATE INDEX "idx_elevators_site_id" ON "elevators" USING btree ("site_id");--> statement-breakpoint
CREATE INDEX "idx_elevators_status" ON "elevators" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_sites_customer_id" ON "sites" USING btree ("customer_id");