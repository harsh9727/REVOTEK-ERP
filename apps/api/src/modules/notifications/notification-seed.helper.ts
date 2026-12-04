import { eq } from 'drizzle-orm';
import type { NotificationSettingsItem } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  notificationRules,
  notificationSettings,
  notificationTemplates,
} from '../../db/schema/index.js';
import { getProviderReadiness } from './notification-providers.js';

let defaultsSeeded = false;

const STARTER_TEMPLATES = [
  {
    templateKey: 'task.assigned',
    name: 'Task Assigned (English)',
    module: 'task' as const,
    eventType: 'task.assigned',
    channel: 'email' as const,
    language: 'en' as const,
    subject: 'New Task Assigned: {{task_title}}',
    body: 'Hello {{employee_name}},\n\nA new task has been assigned to you.\n\nTask: {{task_title}}\nPriority: {{priority}}\nDue Date: {{due_date}}\n\nPlease log in to Revotek ERP to view task details: {{action_url}}',
    variables: ['employee_name', 'task_title', 'priority', 'due_date', 'action_url'],
    isActive: true,
    isSystemDefault: true,
  },
  {
    templateKey: 'task.assigned',
    name: 'Task Assigned (Gujarati)',
    module: 'task' as const,
    eventType: 'task.assigned',
    channel: 'email' as const,
    language: 'gu' as const,
    subject: 'નવું કાર્ય સોંપવામાં આવ્યું છે: {{task_title}}',
    body: 'નમસ્તે {{employee_name}},\n\nતમને નવું કાર્ય સોંપવામાં આવ્યું છે.\n\nકાર્ય: {{task_title}}\nપ્રાથમિકતા: {{priority}}\nઅંતિમ તારીખ: {{due_date}}\n\nકૃપા કરીને Revotek ERP માં વિગતો જુઓ: {{action_url}}',
    variables: ['employee_name', 'task_title', 'priority', 'due_date', 'action_url'],
    isActive: true,
    isSystemDefault: true,
  },
  {
    templateKey: 'amc.expiring',
    name: 'AMC Renewal Reminder (Email)',
    module: 'amc' as const,
    eventType: 'amc.expiring',
    channel: 'email' as const,
    language: 'en' as const,
    subject: 'AMC Renewal Reminder — {{customer_name}}',
    body: 'Hello {{employee_name}},\n\nAMC contract for {{customer_name}} ({{site_name}}) expires on {{due_date}}. Please follow up for timely renewal.\n\nOpen AMC Renewals: {{action_url}}',
    variables: ['employee_name', 'customer_name', 'site_name', 'due_date', 'action_url'],
    isActive: true,
    isSystemDefault: true,
  },
  {
    templateKey: 'complaint.emergency',
    name: 'Emergency Elevator Breakdown Alert',
    module: 'complaints' as const,
    eventType: 'complaint.emergency',
    channel: 'email' as const,
    language: 'en' as const,
    subject: '[CRITICAL] Emergency Breakdown at {{site_name}} ({{elevator_number}})',
    body: 'Emergency elevator complaint reported for {{customer_name}} at {{site_name}}, Elevator {{elevator_number}}.\n\nAssigned Technician: {{technician_name}}\nAction URL: {{action_url}}',
    variables: ['customer_name', 'site_name', 'elevator_number', 'technician_name', 'action_url'],
    isActive: true,
    isSystemDefault: true,
  },
  {
    templateKey: 'invoice.overdue',
    name: 'Invoice Payment Overdue Reminder',
    module: 'finance' as const,
    eventType: 'invoice.overdue',
    channel: 'email' as const,
    language: 'en' as const,
    subject: 'Payment Reminder: Invoice {{invoice_number}} Overdue',
    body: 'Dear {{customer_name}},\n\nInvoice {{invoice_number}} for INR {{invoice_amount}} was due on {{due_date}}. Kindly arrange payment at the earliest.\n\nView Details: {{action_url}}',
    variables: ['customer_name', 'invoice_number', 'invoice_amount', 'due_date', 'action_url'],
    isActive: true,
    isSystemDefault: true,
  },
  {
    templateKey: 'leave.decision',
    name: 'Leave Request Status Update',
    module: 'hr' as const,
    eventType: 'leave.decision',
    channel: 'in_app' as const,
    language: 'en' as const,
    subject: 'Leave Request {{approval_status}}',
    body: 'Hello {{employee_name}}, your leave request status has been updated to {{approval_status}}.',
    variables: ['employee_name', 'approval_status'],
    isActive: true,
    isSystemDefault: true,
  },
  {
    templateKey: 'payroll.paid',
    name: 'Monthly Payslip Ready',
    module: 'payroll' as const,
    eventType: 'payroll.paid',
    channel: 'email' as const,
    language: 'en' as const,
    subject: 'Payslip Available — Revotek Elevators ERP',
    body: 'Hello {{employee_name}},\n\nYour monthly salary has been processed and your payslip is ready to download in Revotek ERP: {{action_url}}',
    variables: ['employee_name', 'action_url'],
    isActive: true,
    isSystemDefault: true,
  },
];

const STARTER_RULES = [
  {
    name: 'Emergency Elevator Breakdown Alert & Escalation',
    module: 'complaints' as const,
    eventType: 'complaint.emergency',
    defaultPriority: 'critical' as const,
    channels: ['in_app', 'email', 'sms', 'browser_push'],
    recipientTypes: ['assigned_employee', 'service_manager', 'ceo'],
    roleCodes: ['service_manager', 'service_coordinator', 'ceo_super_admin'],
    departmentIds: [],
    specificUserIds: [],
    escalationEnabled: true,
    escalationAfterMinutes: 30,
    escalateToRoles: ['ceo_super_admin', 'service_manager'],
    cooldownMinutes: 0,
    isActive: true,
  },
  {
    name: 'Pending Approval Escalation Rule',
    module: 'finance' as const,
    eventType: 'finance.approval_pending',
    defaultPriority: 'high' as const,
    channels: ['in_app', 'email'],
    recipientTypes: ['finance_manager'],
    roleCodes: ['finance_manager', 'accountant'],
    departmentIds: [],
    specificUserIds: [],
    escalationEnabled: true,
    escalationAfterMinutes: 240,
    escalateToRoles: ['ceo_super_admin'],
    cooldownMinutes: 0,
    isActive: true,
  },
  {
    name: 'Security Account Lockout Alert',
    module: 'system' as const,
    eventType: 'security.account_locked',
    defaultPriority: 'critical' as const,
    channels: ['in_app', 'email'],
    recipientTypes: ['system_admin', 'ceo'],
    roleCodes: ['ceo_super_admin', 'system_admin'],
    departmentIds: [],
    specificUserIds: [],
    escalationEnabled: false,
    escalationAfterMinutes: 60,
    escalateToRoles: ['ceo_super_admin'],
    cooldownMinutes: 5,
    isActive: true,
  },
  {
    name: 'AMC Renewal & Expiry Alerts',
    module: 'amc' as const,
    eventType: 'amc.expiring',
    defaultPriority: 'medium' as const,
    channels: ['in_app', 'email'],
    recipientTypes: ['service_manager'],
    roleCodes: ['service_manager', 'sales_manager', 'ceo_super_admin'],
    departmentIds: [],
    specificUserIds: [],
    escalationEnabled: false,
    escalationAfterMinutes: 1440,
    escalateToRoles: ['ceo_super_admin'],
    cooldownMinutes: 1440,
    isActive: true,
  },
  {
    name: 'HR Leave Approval Workflow',
    module: 'hr' as const,
    eventType: 'leave.submitted',
    defaultPriority: 'high' as const,
    channels: ['in_app'],
    recipientTypes: ['hr_manager', 'department_manager'],
    roleCodes: ['hr_manager', 'department_manager'],
    departmentIds: [],
    specificUserIds: [],
    escalationEnabled: true,
    escalationAfterMinutes: 480,
    escalateToRoles: ['hr_manager', 'ceo_super_admin'],
    cooldownMinutes: 0,
    isActive: true,
  },
];

export async function ensureNotificationDefaultsSeeded(): Promise<void> {
  if (defaultsSeeded) return;
  const db = getDb();

  await db
    .insert(notificationSettings)
    .values({ configKey: 'default' })
    .onConflictDoNothing();

  for (const tpl of STARTER_TEMPLATES) {
    await db
      .insert(notificationTemplates)
      .values(tpl)
      .onConflictDoNothing();
  }

  for (const rule of STARTER_RULES) {
    await db
      .insert(notificationRules)
      .values(rule)
      .onConflictDoNothing();
  }

  defaultsSeeded = true;
}

export async function getNotificationSettingsRecord(): Promise<NotificationSettingsItem> {
  await ensureNotificationDefaultsSeeded();
  const db = getDb();
  const [row] = await db
    .select()
    .from(notificationSettings)
    .where(eq(notificationSettings.configKey, 'default'))
    .limit(1);

  const providers = getProviderReadiness();
  if (!row) {
    return {
      globalEnabled: true,
      inAppEnabled: true,
      emailEnabled: true,
      whatsappEnabled: false,
      smsEnabled: false,
      browserPushEnabled: false,
      mobilePushEnabled: false,
      defaultPriority: 'normal',
      amcReminderDays: [30, 15, 7, 1, 0],
      invoiceReminderDays: [7, 3, 1],
      supplierBillReminderDays: [7, 3, 1],
      taskReminderDays: [1],
      hrDocumentReminderDays: [30, 15, 7],
      retryMaxAttempts: 3,
      retryBackoffMinutes: 10,
      escalationDefaultMinutes: 240,
      quietHoursPolicyEnabled: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '08:00',
      retentionDays: 180,
      enforceCriticalSecurityAlerts: true,
      enabledModules: {},
      providers,
    };
  }

  return {
    globalEnabled: row.globalEnabled,
    inAppEnabled: row.inAppEnabled,
    emailEnabled: row.emailEnabled,
    whatsappEnabled: row.whatsappEnabled,
    smsEnabled: row.smsEnabled,
    browserPushEnabled: row.browserPushEnabled,
    mobilePushEnabled: row.mobilePushEnabled,
    defaultPriority: row.defaultPriority,
    amcReminderDays: row.amcReminderDays,
    invoiceReminderDays: row.invoiceReminderDays,
    supplierBillReminderDays: row.supplierBillReminderDays,
    taskReminderDays: row.taskReminderDays,
    hrDocumentReminderDays: row.hrDocumentReminderDays,
    retryMaxAttempts: row.retryMaxAttempts,
    retryBackoffMinutes: row.retryBackoffMinutes,
    escalationDefaultMinutes: row.escalationDefaultMinutes,
    quietHoursPolicyEnabled: row.quietHoursPolicyEnabled,
    quietHoursStart: row.quietHoursStart,
    quietHoursEnd: row.quietHoursEnd,
    retentionDays: row.retentionDays,
    enforceCriticalSecurityAlerts: row.enforceCriticalSecurityAlerts,
    enabledModules: row.enabledModules ?? {},
    providers,
  };
}
