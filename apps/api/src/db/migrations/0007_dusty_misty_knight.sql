CREATE TYPE "public"."commercial_document_status" AS ENUM('draft', 'pending_approval', 'approved', 'issued', 'partially_paid', 'paid', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."commercial_document_type" AS ENUM('estimate', 'contract', 'invoice', 'receipt', 'work_order', 'service_report');--> statement-breakpoint
CREATE TABLE "commercial_document_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"description" varchar(300) NOT NULL,
	"quantity" numeric(10, 2) NOT NULL,
	"unit_price" numeric(14, 2) NOT NULL,
	"tax_rate_percent" numeric(5, 2) DEFAULT '18' NOT NULL,
	"line_subtotal" numeric(14, 2) NOT NULL,
	"line_tax" numeric(14, 2) NOT NULL,
	"line_total" numeric(14, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commercial_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_number" varchar(32) NOT NULL,
	"document_type" "commercial_document_type" NOT NULL,
	"customer_id" uuid NOT NULL,
	"site_id" uuid,
	"issue_date" date NOT NULL,
	"due_date" date,
	"subject" varchar(200) NOT NULL,
	"status" "commercial_document_status" DEFAULT 'draft' NOT NULL,
	"subtotal_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"tax_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"paid_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "commercial_documents_document_number_unique" UNIQUE("document_number")
);
--> statement-breakpoint
ALTER TABLE "commercial_document_items" ADD CONSTRAINT "commercial_document_items_document_id_commercial_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."commercial_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD CONSTRAINT "commercial_documents_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD CONSTRAINT "commercial_documents_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_documents" ADD CONSTRAINT "commercial_documents_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_commercial_doc_items_doc_id" ON "commercial_document_items" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "idx_commercial_docs_type" ON "commercial_documents" USING btree ("document_type");--> statement-breakpoint
CREATE INDEX "idx_commercial_docs_status" ON "commercial_documents" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_commercial_docs_customer_id" ON "commercial_documents" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_commercial_docs_issue_date" ON "commercial_documents" USING btree ("issue_date");