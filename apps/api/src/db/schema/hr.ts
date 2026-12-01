import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { users } from './identity.js';
import { mediaAssets } from './media.js';

export const employmentTypeEnum = pgEnum('employment_type', [
  'full_time',
  'part_time',
  'permanent',
  'contract',
  'temporary',
  'probation',
  'intern',
]);

export const employeeStatusEnum = pgEnum('employee_status', [
  'active',
  'inactive',
  'on_leave',
  'probation',
  'suspended',
  'resigned',
  'terminated',
  'retired',
  'archived',
]);

export const employeeDocumentTypeEnum = pgEnum('employee_document_type', [
  'resume',
  'aadhaar',
  'pan',
  'passport',
  'driving_license',
  'education_certificate',
  'experience_letter',
  'appointment_letter',
  'offer_letter',
  'employment_agreement',
  'salary_document',
  'training_certificate',
  'certificate',
  'other',
]);

export const documentVerificationStatusEnum = pgEnum('document_verification_status', [
  'pending',
  'verified',
  'rejected',
]);

export const performanceReviewStatusEnum = pgEnum('performance_review_status', [
  'draft',
  'submitted',
  'acknowledged',
]);

export const departments = pgTable(
  'departments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 32 }).notNull().unique(),
    name: varchar('name', { length: 120 }).notNull().unique(),
    headEmployeeId: uuid('head_employee_id'),
    description: text('description'),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [index('idx_departments_is_active').on(table.isActive)],
);

export const designations = pgTable(
  'designations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 32 }).notNull().unique(),
    name: varchar('name', { length: 120 }).notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    reportingManagerDesignationId: uuid('reporting_manager_designation_id'),
    level: integer('level').default(1).notNull(),
    description: text('description'),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [index('idx_designations_department_id').on(table.departmentId)],
);

export const employees = pgTable(
  'employees',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeCode: varchar('employee_code', { length: 32 }).notNull().unique(),
    userId: uuid('user_id')
      .unique()
      .references(() => users.id, { onDelete: 'set null' }),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    firstName: varchar('first_name', { length: 60 }),
    middleName: varchar('middle_name', { length: 60 }),
    lastName: varchar('last_name', { length: 60 }),
    email: varchar('email', { length: 255 }).notNull().unique(),
    personalEmail: varchar('personal_email', { length: 255 }),
    phone: varchar('phone', { length: 30 }).notNull(),
    alternatePhone: varchar('alternate_phone', { length: 30 }),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    designationId: uuid('designation_id')
      .notNull()
      .references(() => designations.id, { onDelete: 'restrict' }),
    reportingManagerId: uuid('reporting_manager_id'),
    employmentType: employmentTypeEnum('employment_type').default('full_time').notNull(),
    status: employeeStatusEnum('status').default('active').notNull(),
    joiningDate: date('joining_date').notNull(),
    probationStartDate: date('probation_start_date'),
    probationEndDate: date('probation_end_date'),
    confirmationDate: date('confirmation_date'),
    exitDate: date('exit_date'),
    workLocation: varchar('work_location', { length: 120 }),
    assignedShiftId: uuid('assigned_shift_id'),
    dateOfBirth: date('date_of_birth'),
    gender: varchar('gender', { length: 24 }),
    bloodGroup: varchar('blood_group', { length: 10 }),
    address: text('address'),
    permanentAddress: text('permanent_address'),
    country: varchar('country', { length: 80 }),
    city: varchar('city', { length: 80 }),
    state: varchar('state', { length: 80 }),
    postalCode: varchar('postal_code', { length: 20 }),
    emergencyContactName: varchar('emergency_contact_name', { length: 150 }),
    emergencyContactPhone: varchar('emergency_contact_phone', { length: 30 }),
    emergencyContactRelationship: varchar('emergency_contact_relationship', { length: 60 }),
    profileMediaId: uuid('profile_media_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_employees_department_id').on(table.departmentId),
    index('idx_employees_designation_id').on(table.designationId),
    index('idx_employees_status').on(table.status),
    index('idx_employees_employment_type').on(table.employmentType),
    index('idx_employees_joining_date').on(table.joiningDate),
    index('idx_employees_assigned_shift_id').on(table.assignedShiftId),
    index('idx_employees_deleted_at').on(table.deletedAt),
  ],
);

export const employeeDocuments = pgTable(
  'employee_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    documentType: employeeDocumentTypeEnum('document_type').notNull(),
    title: varchar('title', { length: 150 }).notNull(),
    documentNumber: varchar('document_number', { length: 100 }),
    issuedDate: date('issued_date'),
    expiryDate: date('expiry_date'),
    mediaAssetId: uuid('media_asset_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    verificationStatus: documentVerificationStatusEnum('verification_status')
      .default('pending')
      .notNull(),
    verifiedByUserId: uuid('verified_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    rejectionReason: text('rejection_reason'),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [index('idx_employee_documents_employee_id').on(table.employeeId)],
);

export const performanceReviews = pgTable(
  'performance_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    reviewerEmployeeId: uuid('reviewer_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    reviewPeriod: varchar('review_period', { length: 64 }).notNull(),
    reviewDate: date('review_date').notNull(),
    rating: integer('rating').notNull(),
    goalsSummary: text('goals_summary').notNull(),
    strengths: text('strengths'),
    areasForImprovement: text('areas_for_improvement'),
    employeeFeedback: text('employee_feedback'),
    appreciationNote: text('appreciation_note'),
    warningIssued: boolean('warning_issued').default(false).notNull(),
    promotionRecommended: boolean('promotion_recommended').default(false).notNull(),
    verifiedMetrics: jsonb('verified_metrics'),
    status: performanceReviewStatusEnum('status').default('draft').notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_performance_reviews_employee_id').on(table.employeeId)],
);
