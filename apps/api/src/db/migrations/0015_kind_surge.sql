CREATE TABLE "payroll_attendance_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payroll_month" varchar(7) NOT NULL,
	"employee_id" uuid NOT NULL,
	"present_days" numeric(5, 1) DEFAULT '0' NOT NULL,
	"absent_days" numeric(5, 1) DEFAULT '0' NOT NULL,
	"half_days" numeric(5, 1) DEFAULT '0' NOT NULL,
	"paid_leaves" numeric(5, 1) DEFAULT '0' NOT NULL,
	"unpaid_leaves" numeric(5, 1) DEFAULT '0' NOT NULL,
	"weekly_offs" numeric(5, 1) DEFAULT '0' NOT NULL,
	"public_holidays" numeric(5, 1) DEFAULT '0' NOT NULL,
	"adjustment_reason" text NOT NULL,
	"status" varchar(24) DEFAULT 'approved' NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payroll_items" ALTER COLUMN "payable_days" SET DATA TYPE numeric(5, 1);--> statement-breakpoint
ALTER TABLE "payroll_items" ALTER COLUMN "payable_days" SET DEFAULT '0';--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "payroll_month" varchar(7) NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "calendar_days" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "present_days" numeric(5, 1) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "absent_days" numeric(5, 1) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "half_days" numeric(5, 1) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "paid_leaves" numeric(5, 1) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "unpaid_leaves" numeric(5, 1) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "weekly_offs" numeric(5, 1) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "public_holidays" numeric(5, 1) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "base_gross_pay" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "attendance_deduction" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_attendance_reviews" ADD CONSTRAINT "payroll_attendance_reviews_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_payroll_att_review_month_emp" ON "payroll_attendance_reviews" USING btree ("payroll_month","employee_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_payroll_item_emp_month" ON "payroll_items" USING btree ("employee_id","payroll_month");