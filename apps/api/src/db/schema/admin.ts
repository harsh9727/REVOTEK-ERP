import { boolean, numeric, pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps } from './base.js';

export const approvalWorkflows = pgTable('approval_workflows', {
  id: uuid('id').defaultRandom().primaryKey(),
  workflowCode: varchar('workflow_code', { length: 32 }).notNull().unique(),
  moduleName: varchar('module_name', { length: 80 }).notNull(),
  workflowName: varchar('workflow_name', { length: 150 }).notNull(),
  approverRoleCode: varchar('approver_role_code', { length: 64 }).notNull(),
  minAmountThreshold: numeric('min_amount_threshold', { precision: 14, scale: 2 })
    .default('0')
    .notNull(),
  description: text('description'),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});
