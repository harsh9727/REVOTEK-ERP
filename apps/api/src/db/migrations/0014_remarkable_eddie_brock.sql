CREATE TABLE "approval_workflows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workflow_code" varchar(32) NOT NULL,
	"module_name" varchar(80) NOT NULL,
	"workflow_name" varchar(150) NOT NULL,
	"approver_role_code" varchar(64) NOT NULL,
	"min_amount_threshold" numeric(14, 2) DEFAULT '0' NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "approval_workflows_workflow_code_unique" UNIQUE("workflow_code")
);
