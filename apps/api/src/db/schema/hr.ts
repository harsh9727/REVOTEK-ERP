import {
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { users } from './identity.js';
import { mediaAssets } from './media.js';

export const employmentTypeEnum = pgEnum('employment_type', [
  'full_time',
  'part_time',
  'contract',
  'intern',
]);

export const employeeStatusEnum = pgEnum('employee_status', [
  'active',
  'on_leave',
  'probation',
  'resigned',
  'terminated',
  'archived',
]);

export const employeeDocumentTypeEnum = pgEnum('employee_document_type', [
  'aadhaar',
  'pan',
  'passport',
  'driving_license',
  'offer_letter',
  'experience_letter',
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
    email: varchar('email', { length: 255 }).notNull().unique(),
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
    exitDate: date('exit_date'),
    dateOfBirth: date('date_of_birth'),
    gender: varchar('gender', { length: 24 }),
    address: text('address'),
    city: varchar('city', { length: 80 }),
    state: varchar('state', { length: 80 }),
    postalCode: varchar('postal_code', { length: 20 }),
    emergencyContactName: varchar('emergency_contact_name', { length: 150 }),
    emergencyContactPhone: varchar('emergency_contact_phone', { length: 30 }),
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
    status: performanceReviewStatusEnum('status').default('draft').notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_performance_reviews_employee_id').on(table.employeeId)],
);
