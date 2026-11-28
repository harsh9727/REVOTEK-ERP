CREATE TYPE "public"."amc_billing_frequency" AS ENUM('monthly', 'quarterly', 'half_yearly', 'annual');--> statement-breakpoint
CREATE TYPE "public"."amc_plan_type" AS ENUM('comprehensive', 'non_comprehensive', 'semi_comprehensive');--> statement-breakpoint
CREATE TYPE "public"."amc_status" AS ENUM('draft', 'active', 'expired', 'renewed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."amc_visit_frequency" AS ENUM('monthly', 'bi_monthly', 'quarterly');--> statement-breakpoint
CREATE TYPE "public"."amc_visit_status" AS ENUM('scheduled', 'completed', 'missed', 'rescheduled');--> statement-breakpoint
CREATE TABLE "amc_contract_elevators" (
	"amc_contract_id" uuid NOT NULL,
	"elevator_id" uuid NOT NULL,
	CONSTRAINT "amc_contract_elevators_amc_contract_id_elevator_id_pk" PRIMARY KEY("amc_contract_id","elevator_id")
);
--> statement-breakpoint
CREATE TABLE "amc_contracts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contract_number" varchar(32) NOT NULL,
	"customer_id" uuid NOT NULL,
	"site_id" uuid NOT NULL,
	"plan_type" "amc_plan_type" DEFAULT 'comprehensive' NOT NULL,
	"billing_frequency" "amc_billing_frequency" DEFAULT 'quarterly' NOT NULL,
	"visit_frequency" "amc_visit_frequency" DEFAULT 'monthly' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"contract_value" numeric(14, 2) DEFAULT '0' NOT NULL,
	"status" "amc_status" DEFAULT 'active' NOT NULL,
	"renewed_from_contract_id" uuid,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "amc_contracts_contract_number_unique" UNIQUE("contract_number")
);
--> statement-breakpoint
CREATE TABLE "amc_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"amc_contract_id" uuid NOT NULL,
	"elevator_id" uuid,
	"scheduled_date" date NOT NULL,
	"completed_date" date,
	"assigned_employee_id" uuid,
	"status" "amc_visit_status" DEFAULT 'scheduled' NOT NULL,
	"remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "amc_contract_elevators" ADD CONSTRAINT "amc_contract_elevators_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_contract_elevators" ADD CONSTRAINT "amc_contract_elevators_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD CONSTRAINT "amc_contracts_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD CONSTRAINT "amc_contracts_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD CONSTRAINT "amc_visits_amc_contract_id_amc_contracts_id_fk" FOREIGN KEY ("amc_contract_id") REFERENCES "public"."amc_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD CONSTRAINT "amc_visits_elevator_id_elevators_id_fk" FOREIGN KEY ("elevator_id") REFERENCES "public"."elevators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amc_visits" ADD CONSTRAINT "amc_visits_assigned_employee_id_employees_id_fk" FOREIGN KEY ("assigned_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_amc_contracts_status" ON "amc_contracts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_amc_contracts_end_date" ON "amc_contracts" USING btree ("end_date");--> statement-breakpoint
CREATE INDEX "idx_amc_contracts_customer_id" ON "amc_contracts" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_amc_visits_contract_id" ON "amc_visits" USING btree ("amc_contract_id");--> statement-breakpoint
CREATE INDEX "idx_amc_visits_scheduled_date" ON "amc_visits" USING btree ("scheduled_date");