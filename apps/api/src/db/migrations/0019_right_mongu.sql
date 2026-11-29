CREATE TYPE "public"."asset_allocation_status" AS ENUM('allocated', 'returned', 'damaged', 'lost');--> statement-breakpoint
CREATE TYPE "public"."candidate_stage" AS ENUM('applied', 'shortlisted', 'interview_scheduled', 'interview_completed', 'selected', 'rejected', 'offer_released', 'joined');--> statement-breakpoint
CREATE TYPE "public"."employee_exit_status" AS ENUM('submitted', 'manager_approved', 'hr_approved', 'clearance_pending', 'completed', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."interview_status" AS ENUM('scheduled', 'completed', 'cancelled', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."recruitment_job_status" AS ENUM('open', 'on_hold', 'closed');--> statement-breakpoint
CREATE TYPE "public"."employee_skill_level" AS ENUM('beginner', 'intermediate', 'expert');--> statement-breakpoint
CREATE TYPE "public"."hr_approval_decision" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
ALTER TYPE "public"."employee_status" ADD VALUE 'inactive' BEFORE 'on_leave';--> statement-breakpoint
ALTER TYPE "public"."employee_status" ADD VALUE 'suspended' BEFORE 'resigned';--> statement-breakpoint
ALTER TYPE "public"."employee_status" ADD VALUE 'retired' BEFORE 'archived';--> statement-breakpoint
ALTER TYPE "public"."employment_type" ADD VALUE 'permanent' BEFORE 'contract';--> statement-breakpoint
ALTER TYPE "public"."employment_type" ADD VALUE 'temporary' BEFORE 'intern';--> statement-breakpoint
ALTER TYPE "public"."employment_type" ADD VALUE 'probation' BEFORE 'intern';--> statement-breakpoint
ALTER TYPE "public"."attendance_status" ADD VALUE 'wfh';--> statement-breakpoint
CREATE TABLE "candidate_interviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid NOT NULL,
	"interviewer_employee_id" uuid,
	"scheduled_at" timestamp with time zone NOT NULL,
	"mode" varchar(32) DEFAULT 'in_person' NOT NULL,
	"location_or_link" varchar(255),
	"feedback" text,
	"rating" integer,
	"status" "interview_status" DEFAULT 'scheduled' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_asset_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"allocation_number" varchar(32) NOT NULL,
	"employee_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"category" varchar(40) DEFAULT 'tool' NOT NULL,
	"serial_number" varchar(80),
	"quantity" numeric(12, 2) DEFAULT '1' NOT NULL,
	"allocated_date" date NOT NULL,
	"expected_return_date" date,
	"returned_date" date,
	"condition_on_issue" varchar(80) DEFAULT 'good' NOT NULL,
	"condition_on_return" varchar(80),
	"acknowledged_by_employee" boolean DEFAULT false NOT NULL,
	"acknowledged_at" timestamp with time zone,
	"status" "asset_allocation_status" DEFAULT 'allocated' NOT NULL,
	"issue_movement_id" uuid,
	"return_movement_id" uuid,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employee_asset_allocations_allocation_number_unique" UNIQUE("allocation_number")
);
--> statement-breakpoint
CREATE TABLE "employee_exits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"resignation_date" date NOT NULL,
	"notice_period_days" integer DEFAULT 30 NOT NULL,
	"last_working_day" date NOT NULL,
	"reason" text NOT NULL,
	"status" "employee_exit_status" DEFAULT 'submitted' NOT NULL,
	"exit_interview_notes" text,
	"assets_returned" boolean DEFAULT false NOT NULL,
	"tools_returned" boolean DEFAULT false NOT NULL,
	"pending_tasks_cleared" boolean DEFAULT false NOT NULL,
	"outstanding_advance_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"final_settlement_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"settlement_status" varchar(24) DEFAULT 'pending' NOT NULL,
	"relieving_letter_number" varchar(48),
	"experience_letter_number" varchar(48),
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_onboardings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"status" varchar(24) DEFAULT 'in_progress' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employee_onboardings_employee_id_unique" UNIQUE("employee_id")
);
--> statement-breakpoint
CREATE TABLE "employee_skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"level" "employee_skill_level" DEFAULT 'beginner' NOT NULL,
	"assessed_date" date NOT NULL,
	"assessed_by_employee_id" uuid,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "onboarding_checklist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"onboarding_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"task_key" varchar(64) NOT NULL,
	"title" varchar(160) NOT NULL,
	"category" varchar(48) NOT NULL,
	"assigned_to_user_id" uuid,
	"is_completed" boolean DEFAULT false NOT NULL,
	"completed_by_user_id" uuid,
	"completed_at" timestamp with time zone,
	"due_date" date,
	"remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "performance_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"review_period" varchar(64) NOT NULL,
	"title" varchar(180) NOT NULL,
	"target_value" numeric(12, 2) DEFAULT '1' NOT NULL,
	"achieved_value" numeric(12, 2) DEFAULT '0' NOT NULL,
	"unit" varchar(32) DEFAULT 'count' NOT NULL,
	"status" varchar(24) DEFAULT 'active' NOT NULL,
	"due_date" date,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recruitment_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"candidate_name" varchar(150) NOT NULL,
	"email" varchar(255) NOT NULL,
	"phone" varchar(30) NOT NULL,
	"experience_summary" varchar(255),
	"skills" text,
	"resume_media_id" uuid,
	"applied_date" date NOT NULL,
	"stage" "candidate_stage" DEFAULT 'applied' NOT NULL,
	"linked_employee_id" uuid,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recruitment_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_code" varchar(32) NOT NULL,
	"title" varchar(150) NOT NULL,
	"department_id" uuid,
	"designation_id" uuid,
	"required_experience" varchar(80),
	"required_skills" text,
	"description" text NOT NULL,
	"openings_count" integer DEFAULT 1 NOT NULL,
	"status" "recruitment_job_status" DEFAULT 'open' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recruitment_jobs_job_code_unique" UNIQUE("job_code")
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(120) NOT NULL,
	"category" varchar(64) DEFAULT 'technical' NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skills_code_unique" UNIQUE("code"),
	CONSTRAINT "skills_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "training_enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"attendance_status" varchar(24) DEFAULT 'enrolled' NOT NULL,
	"assessment_score" integer,
	"assessment_result" varchar(24) DEFAULT 'pending' NOT NULL,
	"certificate_media_id" uuid,
	"certificate_issued_date" date,
	"certificate_expiry_date" date,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "training_programs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(32) NOT NULL,
	"title" varchar(160) NOT NULL,
	"skill_id" uuid,
	"trainer_name" varchar(120) NOT NULL,
	"scheduled_date" date NOT NULL,
	"duration_hours" numeric(5, 1) DEFAULT '2' NOT NULL,
	"location" varchar(120),
	"status" varchar(24) DEFAULT 'scheduled' NOT NULL,
	"description" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_programs_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "attendance_correction_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attendance_record_id" uuid,
	"employee_id" uuid NOT NULL,
	"attendance_date" date NOT NULL,
	"original_status" "attendance_status",
	"original_check_in_at" timestamp with time zone,
	"original_check_out_at" timestamp with time zone,
	"requested_status" "attendance_status" NOT NULL,
	"requested_check_in_at" timestamp with time zone,
	"requested_check_out_at" timestamp with time zone,
	"reason" text NOT NULL,
	"status" "hr_approval_decision" DEFAULT 'pending' NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"review_remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leave_balance_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"leave_balance_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"leave_type_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"delta_days" numeric(5, 1) NOT NULL,
	"balance_after" numeric(5, 1) NOT NULL,
	"transaction_type" varchar(40) NOT NULL,
	"reference_id" uuid,
	"reason" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shift_change_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"current_shift_id" uuid,
	"requested_shift_id" uuid NOT NULL,
	"effective_date" date NOT NULL,
	"reason" text NOT NULL,
	"status" "hr_approval_decision" DEFAULT 'pending' NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"review_remarks" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "holidays" DROP CONSTRAINT "holidays_holiday_date_unique";--> statement-breakpoint
ALTER TABLE "employee_documents" ALTER COLUMN "document_type" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."employee_document_type";--> statement-breakpoint
CREATE TYPE "public"."employee_document_type" AS ENUM('resume', 'aadhaar', 'pan', 'passport', 'driving_license', 'education_certificate', 'experience_letter', 'appointment_letter', 'offer_letter', 'employment_agreement', 'salary_document', 'training_certificate', 'certificate', 'other');--> statement-breakpoint
ALTER TABLE "employee_documents" ALTER COLUMN "document_type" SET DATA TYPE "public"."employee_document_type" USING "document_type"::"public"."employee_document_type";--> statement-breakpoint
ALTER TABLE "leave_requests" ALTER COLUMN "total_days" SET DATA TYPE numeric(5, 1);--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "head_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "designations" ADD COLUMN "reporting_manager_designation_id" uuid;--> statement-breakpoint
ALTER TABLE "employee_documents" ADD COLUMN "verified_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "employee_documents" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "employee_documents" ADD COLUMN "rejection_reason" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "first_name" varchar(60);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "middle_name" varchar(60);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "last_name" varchar(60);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "personal_email" varchar(255);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "probation_start_date" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "probation_end_date" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "confirmation_date" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "work_location" varchar(120);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "assigned_shift_id" uuid;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "blood_group" varchar(10);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "permanent_address" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "emergency_contact_relationship" varchar(60);--> statement-breakpoint
ALTER TABLE "performance_reviews" ADD COLUMN "employee_feedback" text;--> statement-breakpoint
ALTER TABLE "performance_reviews" ADD COLUMN "appreciation_note" text;--> statement-breakpoint
ALTER TABLE "performance_reviews" ADD COLUMN "warning_issued" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "performance_reviews" ADD COLUMN "promotion_recommended" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "performance_reviews" ADD COLUMN "verified_metrics" jsonb;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "late_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "early_departure_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "overtime_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "overtime_approved" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "is_missing_punch" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "is_field_visit" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "site_id" uuid;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "check_in_lat" numeric(10, 7);--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "check_in_lng" numeric(10, 7);--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "check_out_lat" numeric(10, 7);--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "check_out_lng" numeric(10, 7);--> statement-breakpoint
ALTER TABLE "holidays" ADD COLUMN "department_id" uuid;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "is_half_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "half_day_session" varchar(16);--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "supporting_media_id" uuid;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "approval_stage" varchar(32) DEFAULT 'pending_manager' NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "manager_approved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "manager_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "manager_remarks" text;--> statement-breakpoint
ALTER TABLE "leave_types" ADD COLUMN "allow_half_day" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_types" ADD COLUMN "requires_document" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "break_minutes" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "weekly_off_days" jsonb DEFAULT '[0]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "overtime_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "overtime_rate_multiplier" numeric(4, 2) DEFAULT '1.50' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "overtime_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "overtime_pay" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "tds_deduction" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "calculation_breakdown" jsonb;--> statement-breakpoint
ALTER TABLE "salary_advances" ADD COLUMN "recovery_installment_amount" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "salary_structures" ADD COLUMN "bank_name" varchar(120);--> statement-breakpoint
ALTER TABLE "salary_structures" ADD COLUMN "bank_account_number" varchar(64);--> statement-breakpoint
ALTER TABLE "salary_structures" ADD COLUMN "ifsc_code" varchar(24);--> statement-breakpoint
ALTER TABLE "salary_structures" ADD COLUMN "uan_number" varchar(32);--> statement-breakpoint
ALTER TABLE "salary_structures" ADD COLUMN "esic_number" varchar(32);--> statement-breakpoint
ALTER TABLE "salary_structures" ADD COLUMN "pf_applicable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "salary_structures" ADD COLUMN "esi_applicable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "salary_structures" ADD COLUMN "pt_applicable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "hr_leave_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "hr_expiry_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "payroll_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate_interviews" ADD CONSTRAINT "candidate_interviews_candidate_id_recruitment_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."recruitment_candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_interviews" ADD CONSTRAINT "candidate_interviews_interviewer_employee_id_employees_id_fk" FOREIGN KEY ("interviewer_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_asset_allocations" ADD CONSTRAINT "employee_asset_allocations_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_asset_allocations" ADD CONSTRAINT "employee_asset_allocations_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_asset_allocations" ADD CONSTRAINT "employee_asset_allocations_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_asset_allocations" ADD CONSTRAINT "employee_asset_allocations_issue_movement_id_stock_movements_id_fk" FOREIGN KEY ("issue_movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_asset_allocations" ADD CONSTRAINT "employee_asset_allocations_return_movement_id_stock_movements_id_fk" FOREIGN KEY ("return_movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_exits" ADD CONSTRAINT "employee_exits_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_exits" ADD CONSTRAINT "employee_exits_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_onboardings" ADD CONSTRAINT "employee_onboardings_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_skills" ADD CONSTRAINT "employee_skills_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_skills" ADD CONSTRAINT "employee_skills_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_skills" ADD CONSTRAINT "employee_skills_assessed_by_employee_id_employees_id_fk" FOREIGN KEY ("assessed_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_checklist_items" ADD CONSTRAINT "onboarding_checklist_items_onboarding_id_employee_onboardings_id_fk" FOREIGN KEY ("onboarding_id") REFERENCES "public"."employee_onboardings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_checklist_items" ADD CONSTRAINT "onboarding_checklist_items_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_checklist_items" ADD CONSTRAINT "onboarding_checklist_items_assigned_to_user_id_users_id_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_checklist_items" ADD CONSTRAINT "onboarding_checklist_items_completed_by_user_id_users_id_fk" FOREIGN KEY ("completed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performance_goals" ADD CONSTRAINT "performance_goals_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recruitment_candidates" ADD CONSTRAINT "recruitment_candidates_job_id_recruitment_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."recruitment_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recruitment_candidates" ADD CONSTRAINT "recruitment_candidates_resume_media_id_media_assets_id_fk" FOREIGN KEY ("resume_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recruitment_candidates" ADD CONSTRAINT "recruitment_candidates_linked_employee_id_employees_id_fk" FOREIGN KEY ("linked_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recruitment_jobs" ADD CONSTRAINT "recruitment_jobs_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recruitment_jobs" ADD CONSTRAINT "recruitment_jobs_designation_id_designations_id_fk" FOREIGN KEY ("designation_id") REFERENCES "public"."designations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_enrollments" ADD CONSTRAINT "training_enrollments_program_id_training_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."training_programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_enrollments" ADD CONSTRAINT "training_enrollments_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_enrollments" ADD CONSTRAINT "training_enrollments_certificate_media_id_media_assets_id_fk" FOREIGN KEY ("certificate_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_programs" ADD CONSTRAINT "training_programs_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_correction_requests" ADD CONSTRAINT "attendance_correction_requests_attendance_record_id_attendance_records_id_fk" FOREIGN KEY ("attendance_record_id") REFERENCES "public"."attendance_records"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_correction_requests" ADD CONSTRAINT "attendance_correction_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_correction_requests" ADD CONSTRAINT "attendance_correction_requests_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_balance_transactions" ADD CONSTRAINT "leave_balance_transactions_leave_balance_id_leave_balances_id_fk" FOREIGN KEY ("leave_balance_id") REFERENCES "public"."leave_balances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_balance_transactions" ADD CONSTRAINT "leave_balance_transactions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_balance_transactions" ADD CONSTRAINT "leave_balance_transactions_leave_type_id_leave_types_id_fk" FOREIGN KEY ("leave_type_id") REFERENCES "public"."leave_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_change_requests" ADD CONSTRAINT "shift_change_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_change_requests" ADD CONSTRAINT "shift_change_requests_current_shift_id_shifts_id_fk" FOREIGN KEY ("current_shift_id") REFERENCES "public"."shifts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_change_requests" ADD CONSTRAINT "shift_change_requests_requested_shift_id_shifts_id_fk" FOREIGN KEY ("requested_shift_id") REFERENCES "public"."shifts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_change_requests" ADD CONSTRAINT "shift_change_requests_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_interviews_candidate" ON "candidate_interviews" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "idx_emp_assets_employee" ON "employee_asset_allocations" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "idx_emp_assets_status" ON "employee_asset_allocations" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_employee_exits_emp" ON "employee_exits" USING btree ("employee_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_emp_skill" ON "employee_skills" USING btree ("employee_id","skill_id");--> statement-breakpoint
CREATE INDEX "idx_onboarding_items_emp" ON "onboarding_checklist_items" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "idx_performance_goals_emp" ON "performance_goals" USING btree ("employee_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_candidate_job_email" ON "recruitment_candidates" USING btree ("job_id","email");--> statement-breakpoint
CREATE INDEX "idx_candidates_stage" ON "recruitment_candidates" USING btree ("stage");--> statement-breakpoint
CREATE INDEX "idx_recruitment_jobs_status" ON "recruitment_jobs" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_training_program_emp" ON "training_enrollments" USING btree ("program_id","employee_id");--> statement-breakpoint
CREATE INDEX "idx_att_correction_emp" ON "attendance_correction_requests" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "idx_att_correction_status" ON "attendance_correction_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_leave_balance_tx_emp" ON "leave_balance_transactions" USING btree ("employee_id","year");--> statement-breakpoint
CREATE INDEX "idx_shift_change_req_emp" ON "shift_change_requests" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "idx_shift_change_req_status" ON "shift_change_requests" USING btree ("status");--> statement-breakpoint
ALTER TABLE "employee_documents" ADD CONSTRAINT "employee_documents_verified_by_user_id_users_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_supporting_media_id_media_assets_id_fk" FOREIGN KEY ("supporting_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_manager_approved_by_user_id_users_id_fk" FOREIGN KEY ("manager_approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_holidays_dept_date" ON "holidays" USING btree ("department_id","holiday_date");