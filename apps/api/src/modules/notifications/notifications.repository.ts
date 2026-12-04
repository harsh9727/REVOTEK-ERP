import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type {
  NotificationFeedResponse,
  NotificationPreferenceItem,
  UpdateNotificationPreferencesInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  amcReminderLogs,
  amcVisits,
  attendanceCorrectionRequests,
  candidateInterviews,
  commercialDocuments,
  crmAmcOpportunities,
  customerDocuments,
  customers,
  employeeDocuments,
  employees,
  financeReminderLogs,
  goodsReceipts,
  inventoryMaterialIssues,
  inventoryMaterialReturns,
  inventoryReminderLogs,
  inventoryReservations,
  inventorySerialBatches,
  inventoryStockAdjustments,
  inventoryTools,
  items,
  leadFollowUps,
  leads,
  leaveRequests,
  notificationPreferences,
  notifications,
  payrollRuns,
  purchaseOrders,
  purchaseReminderLogs,
  purchaseRequests,
  roles,
  stockBalances,
  supplierInvoices,
  tasks,
  trainingEnrollments,
  userRoles,
  users,
} from '../../db/schema/index.js';
import { getAmcSettings } from '../amc/amc-seed.helper.js';
import { dmsOpsRepository } from '../dms/dms-ops.repository.js';
import { purchasesOpsRepository } from '../purchases/purchases-ops.repository.js';

export const notificationsRepository = {
  async listFeed(
    userId: string,
    unreadOnly = false,
    allowedCategories?: Set<string>,
  ): Promise<NotificationFeedResponse> {
    const db = getDb();
    const scope = or(
      eq(notifications.recipientUserId, userId),
      isNull(notifications.recipientUserId),
    );
    const conds = unreadOnly ? and(scope, eq(notifications.isRead, false)) : scope;

    const rows = await db
      .select()
      .from(notifications)
      .where(conds)
      .orderBy(desc(notifications.createdAt))
      .limit(150);

    const visibleRows = rows.filter((r) => {
      if (r.recipientUserId === userId) return true;
      if (!allowedCategories) return true;
      return allowedCategories.has(r.category);
    });

    const unreadCount = visibleRows.filter((r) => !r.isRead).length;

    return {
      items: visibleRows.slice(0, 100).map((r) => ({
        id: r.id,
        category: r.category,
        severity: r.severity,
        title: r.title,
        message: r.message,
        actionPath: r.actionPath,
        isRead: r.isRead,
        readAt: r.readAt ? r.readAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
      unreadCount,
    };
  },

  async markRead(id: string, userId: string) {
    const db = getDb();
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(and(eq(notifications.id, id), eq(notifications.recipientUserId, userId)))
      .returning();
    if (updated) return updated;

    // Fallback for legacy un-targeted row if owned/accessible
    const [legacy] = await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(and(eq(notifications.id, id), isNull(notifications.recipientUserId)))
      .returning();
    return legacy ?? null;
  },

  async markAllRead(userId: string) {
    const db = getDb();
    await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(and(eq(notifications.isRead, false), eq(notifications.recipientUserId, userId)));
  },

  async getPreferences(userId: string): Promise<NotificationPreferenceItem> {
    const db = getDb();
    const [pref] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);

    return pref
      ? {
          amcExpiryAlerts: pref.amcExpiryAlerts,
          amcVisitAlerts: pref.amcVisitAlerts,
          overdueTaskAlerts: pref.overdueTaskAlerts,
          lowStockAlerts: pref.lowStockAlerts,
          inventoryWorkflowAlerts: pref.inventoryWorkflowAlerts,
          purchaseWorkflowAlerts: pref.purchaseWorkflowAlerts,
          paymentDueAlerts: pref.paymentDueAlerts,
          hrLeaveAlerts: pref.hrLeaveAlerts,
          hrExpiryAlerts: pref.hrExpiryAlerts,
          payrollAlerts: pref.payrollAlerts,
          documentAlerts: pref.documentAlerts,
          emailDigestEnabled: pref.emailDigestEnabled,
        }
      : {
          amcExpiryAlerts: true,
          amcVisitAlerts: true,
          overdueTaskAlerts: true,
          lowStockAlerts: true,
          inventoryWorkflowAlerts: true,
          purchaseWorkflowAlerts: true,
          paymentDueAlerts: true,
          hrLeaveAlerts: true,
          hrExpiryAlerts: true,
          payrollAlerts: true,
          documentAlerts: true,
          emailDigestEnabled: false,
        };
  },

  async upsertPreferences(
    userId: string,
    input: UpdateNotificationPreferencesInput,
  ): Promise<NotificationPreferenceItem> {
    const db = getDb();
    const [existing] = await db
      .select({ id: notificationPreferences.id })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);

    if (existing) {
      await db
        .update(notificationPreferences)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(notificationPreferences.id, existing.id));
    } else {
      await db.insert(notificationPreferences).values({ userId, ...input });
    }
    return input;
  },

  async syncSystemReminders(): Promise<{ createdCount: number }> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const in14Days = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

    const [activeUserRoles, prefsRows, existingUnread] = await Promise.all([
      db
        .select({
          userId: users.id,
          roleCode: roles.code,
        })
        .from(users)
        .innerJoin(userRoles, eq(users.id, userRoles.userId))
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(and(eq(users.status, 'active'), isNull(users.deletedAt))),
      db.select().from(notificationPreferences),
      db
        .select({ recipientUserId: notifications.recipientUserId, title: notifications.title })
        .from(notifications)
        .where(eq(notifications.isRead, false)),
    ]);

    const rolesByUser = new Map<string, Set<string>>();
    for (const row of activeUserRoles) {
      const set = rolesByUser.get(row.userId) ?? new Set();
      set.add(row.roleCode);
      rolesByUser.set(row.userId, set);
    }

    const prefByUser = new Map(prefsRows.map((p) => [p.userId, p]));
    const existingKeys = new Set(
      existingUnread.map((e) => `${e.recipientUserId ?? 'global'}::${e.title}`),
    );

    const recipientsForRoles = (
      targetRoles: string[],
      prefCheck?: (pref: typeof notificationPreferences.$inferSelect) => boolean,
    ): string[] => {
      const targetSet = new Set(targetRoles);
      const result: string[] = [];
      for (const [uid, rSet] of rolesByUser.entries()) {
        if (!Array.from(rSet).some((r) => targetSet.has(r))) continue;
        const pref = prefByUser.get(uid);
        if (pref && prefCheck && !prefCheck(pref)) continue;
        result.push(uid);
      }
      return result;
    };

    const toInsert: Array<{
      recipientUserId: string;
      category: 'amc' | 'customer' | 'task' | 'inventory' | 'purchases' | 'finance' | 'hr' | 'system';
      severity: 'info' | 'warning' | 'critical';
      title: string;
      message: string;
      actionPath: string;
    }> = [];

    const pushForUsers = (
      userIds: string[],
      payload: Omit<(typeof toInsert)[number], 'recipientUserId'>,
    ) => {
      for (const uid of userIds) {
        const key = `${uid}::${payload.title}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          toInsert.push({ ...payload, recipientUserId: uid });
        }
      }
    };

    // Operational Alerts — AMC Expiries & PM Visits (configurable lead days + deduplication)
    const amcSettings = await getAmcSettings();
    const maxLeadDays = Math.max(30, ...(amcSettings.reminderLeadDays || [30, 15, 7, 1]));
    const amcHorizon = new Date(Date.now() + maxLeadDays * 86_400_000).toISOString().slice(0, 10);

    const opsUsersAmc = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'super_admin', 'admin', 'service_manager', 'sales_manager'],
      (p) => p.amcExpiryAlerts,
    );
    const expiringAmcs = await db
      .select({
        id: amcContracts.id,
        contractNumber: amcContracts.contractNumber,
        endDate: amcContracts.endDate,
      })
      .from(amcContracts)
      .where(
        and(
          isNull(amcContracts.deletedAt),
          eq(amcContracts.status, 'active'),
          sql`${amcContracts.endDate} >= ${todayStr}`,
          sql`${amcContracts.endDate} <= ${amcHorizon}`,
        ),
      )
      .limit(100);

    const leadSet = new Set(amcSettings.reminderLeadDays);
    for (const amc of expiringAmcs) {
      const daysLeft = Math.ceil((Date.parse(amc.endDate) - Date.parse(todayStr)) / 86_400_000);
      if (!leadSet.has(daysLeft) && daysLeft > 30) continue;
      const reminderKey = `amc_expiry:${amc.id}:${daysLeft <= 1 ? 1 : daysLeft <= 7 ? 7 : daysLeft <= 15 ? 15 : 30}:${todayStr.slice(0, 7)}`;
      const insertedLog = await db
        .insert(amcReminderLogs)
        .values({
          reminderKey,
          entityType: 'amc_contract',
          entityId: amc.id,
          triggerDate: todayStr,
          leadDays: daysLeft,
        })
        .onConflictDoNothing()
        .returning({ id: amcReminderLogs.id });
      if (insertedLog.length === 0) continue;

      pushForUsers(opsUsersAmc, {
        category: 'amc',
        severity: daysLeft <= 7 ? 'critical' : 'warning',
        title: `AMC Renewal Due (${daysLeft}d): ${amc.contractNumber}`,
        message: `Contract ${amc.contractNumber} expires on ${amc.endDate}. Schedule renewal follow-up.`,
        actionPath: '/amc/renewals',
      });
    }

    const visitAlertUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'super_admin', 'admin', 'service_manager', 'service_coordinator'],
      (p) => p.amcVisitAlerts,
    );
    const dueAmcVisits = await db
      .select({
        id: amcVisits.id,
        visitNumber: amcVisits.visitNumber,
        scheduledDate: amcVisits.scheduledDate,
        contractNumber: amcContracts.contractNumber,
      })
      .from(amcVisits)
      .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
      .where(
        and(
          isNull(amcContracts.deletedAt),
          eq(amcContracts.status, 'active'),
          inArray(amcVisits.status, ['scheduled', 'assigned', 'rescheduled']),
          lte(amcVisits.scheduledDate, in14Days),
        ),
      )
      .limit(50);

    for (const v of dueAmcVisits) {
      const isOverdue = v.scheduledDate < todayStr;
      if (!isOverdue && v.scheduledDate > todayStr) continue;
      const reminderKey = `amc_visit:${v.id}:${isOverdue ? 'overdue' : 'due'}:${todayStr}`;
      const insertedLog = await db
        .insert(amcReminderLogs)
        .values({
          reminderKey,
          entityType: 'amc_visit',
          entityId: v.id,
          triggerDate: todayStr,
          leadDays: 0,
        })
        .onConflictDoNothing()
        .returning({ id: amcReminderLogs.id });
      if (insertedLog.length === 0) continue;

      pushForUsers(visitAlertUsers, {
        category: 'amc',
        severity: isOverdue ? 'critical' : 'info',
        title: `${isOverdue ? 'Overdue' : 'Due Today'} AMC Visit: ${v.visitNumber ?? v.contractNumber}`,
        message: `Preventive service visit for ${v.contractNumber} scheduled on ${v.scheduledDate}.`,
        actionPath: '/amc/visits',
      });
    }

    const taskUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'super_admin', 'admin', 'service_manager', 'service_coordinator'],
      (p) => p.overdueTaskAlerts,
    );
    const overdueTasks = await db
      .select({ taskNumber: tasks.taskNumber, title: tasks.title, dueDate: tasks.dueDate })
      .from(tasks)
      .where(
        and(
          isNull(tasks.deletedAt),
          sql`${tasks.status} NOT IN ('completed', 'submitted_for_review', 'approved', 'verified', 'cancelled')`,
          sql`${tasks.dueDate} < ${todayStr}`,
        ),
      )
      .limit(10);

    for (const task of overdueTasks) {
      pushForUsers(taskUsers, {
        category: 'task',
        severity: 'critical',
        title: `Overdue Task: ${task.taskNumber}`,
        message: `${task.title} was due on ${task.dueDate}.`,
        actionPath: '/tasks/overdue',
      });
    }

    const finUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'super_admin', 'admin', 'accounts_manager', 'accountant'],
      (p) => p.paymentDueAlerts,
    );
    const openInvoices = await db
      .select({
        documentNumber: commercialDocuments.documentNumber,
        dueDate: commercialDocuments.dueDate,
      })
      .from(commercialDocuments)
      .where(
        and(
          isNull(commercialDocuments.deletedAt),
          eq(commercialDocuments.documentType, 'invoice'),
          sql`${commercialDocuments.status} IN ('issued', 'sent', 'viewed', 'partially_paid')`,
          sql`${commercialDocuments.dueDate} < ${todayStr}`,
        ),
      )
      .limit(10);

    for (const inv of openInvoices) {
      const remKey = `fin:inv-overdue:${inv.documentNumber}:${todayStr}`;
      const inserted = await db
        .insert(financeReminderLogs)
        .values({ reminderKey: remKey })
        .onConflictDoNothing()
        .returning({ id: financeReminderLogs.id });
      if (inserted.length > 0) {
        pushForUsers(finUsers, {
          category: 'finance',
          severity: 'warning',
          title: `Overdue Invoice: ${inv.documentNumber}`,
          message: `Customer invoice ${inv.documentNumber} passed due date ${inv.dueDate}.`,
          actionPath: '/finance/receivables',
        });
      }
    }

    const overdueBills = await db
      .select({
        invoiceNumber: supplierInvoices.invoiceNumber,
        dueDate: supplierInvoices.dueDate,
      })
      .from(supplierInvoices)
      .where(
        and(
          isNull(supplierInvoices.deletedAt),
          sql`${supplierInvoices.status} IN ('pending', 'partially_paid')`,
          sql`${supplierInvoices.dueDate} < ${todayStr}`,
        ),
      )
      .limit(10);

    for (const bill of overdueBills) {
      const remKey = `fin:bill-overdue:${bill.invoiceNumber}:${todayStr}`;
      const inserted = await db
        .insert(financeReminderLogs)
        .values({ reminderKey: remKey })
        .onConflictDoNothing()
        .returning({ id: financeReminderLogs.id });
      if (inserted.length > 0) {
        pushForUsers(finUsers, {
          category: 'finance',
          severity: 'warning',
          title: `Overdue Supplier Bill: ${bill.invoiceNumber}`,
          message: `Supplier bill ${bill.invoiceNumber} passed due date ${bill.dueDate}.`,
          actionPath: '/finance/payables',
        });
      }
    }

    const invUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'super_admin', 'admin', 'store_manager', 'inventory_manager', 'service_manager'],
      (p) => p.lowStockAlerts,
    );
    const invWorkflowUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'super_admin', 'admin', 'store_manager', 'inventory_manager', 'service_manager', 'accountant'],
      (p) => p.inventoryWorkflowAlerts,
    );

    const logInvReminder = async (
      reminderKey: string,
      entityType: string,
      entityId: string,
    ): Promise<boolean> => {
      const inserted = await db
        .insert(inventoryReminderLogs)
        .values({ reminderKey, entityType, entityId, triggerDate: todayStr })
        .onConflictDoNothing()
        .returning({ id: inventoryReminderLogs.id });
      return inserted.length > 0;
    };

    const [activeItems, balRows, pendingGrns, pendingIssues, pendingReturns, pendingAdj, overdueTools, expiringReservations, expiringWarranties] =
      await Promise.all([
        db
          .select({ id: items.id, sku: items.sku, name: items.name, reorderLevel: items.reorderLevel })
          .from(items)
          .where(and(isNull(items.deletedAt), eq(items.isActive, true))),
        db
          .select({
            itemId: stockBalances.itemId,
            qty: sql<string>`COALESCE(SUM(${stockBalances.quantityOnHand}), 0)::text`,
            reserved: sql<string>`COALESCE(SUM(${stockBalances.reservedQty}), 0)::text`,
          })
          .from(stockBalances)
          .groupBy(stockBalances.itemId),
        db
          .select({ id: goodsReceipts.id, grnNumber: goodsReceipts.grnNumber })
          .from(goodsReceipts)
          .where(eq(goodsReceipts.status, 'pending_verification'))
          .limit(30),
        db
          .select({ id: inventoryMaterialIssues.id, issueNumber: inventoryMaterialIssues.issueNumber, status: inventoryMaterialIssues.status })
          .from(inventoryMaterialIssues)
          .where(inArray(inventoryMaterialIssues.status, ['requested', 'approved']))
          .limit(30),
        db
          .select({ id: inventoryMaterialReturns.id, returnNumber: inventoryMaterialReturns.returnNumber })
          .from(inventoryMaterialReturns)
          .where(eq(inventoryMaterialReturns.status, 'pending_verification'))
          .limit(30),
        db
          .select({ id: inventoryStockAdjustments.id, adjustmentNumber: inventoryStockAdjustments.adjustmentNumber })
          .from(inventoryStockAdjustments)
          .where(eq(inventoryStockAdjustments.status, 'pending_approval'))
          .limit(30),
        db
          .select({ id: inventoryTools.id, toolCode: inventoryTools.toolCode, toolName: inventoryTools.toolName, expectedReturnDate: inventoryTools.expectedReturnDate })
          .from(inventoryTools)
          .where(
            and(
              eq(inventoryTools.status, 'assigned'),
              sql`${inventoryTools.expectedReturnDate} IS NOT NULL`,
              sql`${inventoryTools.expectedReturnDate} < ${todayStr}`,
            ),
          )
          .limit(30),
        db
          .select({ id: inventoryReservations.id, reservationNumber: inventoryReservations.reservationNumber, expiryDate: inventoryReservations.expiryDate })
          .from(inventoryReservations)
          .where(
            and(
              inArray(inventoryReservations.status, ['active', 'partially_issued']),
              sql`${inventoryReservations.expiryDate} IS NOT NULL`,
              sql`${inventoryReservations.expiryDate} <= ${in14Days}`,
            ),
          )
          .limit(30),
        db
          .select({ id: inventorySerialBatches.id, serialNumber: inventorySerialBatches.serialNumber, warrantyEndDate: inventorySerialBatches.warrantyEndDate })
          .from(inventorySerialBatches)
          .where(
            and(
              sql`${inventorySerialBatches.warrantyEndDate} IS NOT NULL`,
              sql`${inventorySerialBatches.warrantyEndDate} >= ${todayStr}`,
              sql`${inventorySerialBatches.warrantyEndDate} <= ${in30Days}`,
            ),
          )
          .limit(30),
      ]);

    const balMap = new Map(
      balRows.map((b) => [b.itemId, { onHand: Number(b.qty), available: Math.max(0, Number(b.qty) - Number(b.reserved)) }]),
    );

    for (const item of activeItems) {
      const stats = balMap.get(item.id) ?? { onHand: 0, available: 0 };
      if (stats.onHand <= 0) {
        if (await logInvReminder(`inv_out:${item.id}:${todayStr}`, 'item', item.id)) {
          pushForUsers(invUsers, {
            category: 'inventory',
            severity: 'critical',
            title: `Out of Stock: ${item.sku}`,
            message: `${item.name} has zero stock on hand across warehouses.`,
            actionPath: '/inventory/low-stock',
          });
        }
      } else if (stats.available <= Number(item.reorderLevel)) {
        if (await logInvReminder(`inv_low:${item.id}:${todayStr}`, 'item', item.id)) {
          pushForUsers(invUsers, {
            category: 'inventory',
            severity: 'warning',
            title: `Low Stock Alert: ${item.sku}`,
            message: `${item.name} has ${stats.available} available units (on-hand ${stats.onHand}, reorder level ${item.reorderLevel}).`,
            actionPath: '/inventory/low-stock',
          });
        }
      }
    }

    for (const grn of pendingGrns) {
      if (await logInvReminder(`inv_grn:${grn.id}:${todayStr}`, 'goods_receipt', grn.id)) {
        pushForUsers(invWorkflowUsers, {
          category: 'inventory',
          severity: 'warning',
          title: `GRN Verification Pending: ${grn.grnNumber}`,
          message: `Goods receipt ${grn.grnNumber} awaits QA inspection and stock verification.`,
          actionPath: '/inventory/grn',
        });
      }
    }

    for (const iss of pendingIssues) {
      if (await logInvReminder(`inv_issue:${iss.id}:${iss.status}:${todayStr}`, 'material_issue', iss.id)) {
        pushForUsers(invWorkflowUsers, {
          category: 'inventory',
          severity: 'info',
          title: `Material Issue ${iss.status === 'requested' ? 'Approval' : 'Dispatch'} Pending: ${iss.issueNumber}`,
          message: `Material issue ${iss.issueNumber} requires action.`,
          actionPath: '/inventory/material-issues',
        });
      }
    }

    for (const ret of pendingReturns) {
      if (await logInvReminder(`inv_return:${ret.id}:${todayStr}`, 'material_return', ret.id)) {
        pushForUsers(invWorkflowUsers, {
          category: 'inventory',
          severity: 'info',
          title: `Material Return Verification: ${ret.returnNumber}`,
          message: `Material return ${ret.returnNumber} awaits storekeeper condition inspection.`,
          actionPath: '/inventory/material-returns',
        });
      }
    }

    for (const adj of pendingAdj) {
      if (await logInvReminder(`inv_adj:${adj.id}:${todayStr}`, 'stock_adjustment', adj.id)) {
        pushForUsers(invWorkflowUsers, {
          category: 'inventory',
          severity: 'warning',
          title: `Stock Adjustment Approval Pending: ${adj.adjustmentNumber}`,
          message: `Adjustment ${adj.adjustmentNumber} requires manager approval.`,
          actionPath: '/inventory/adjustments',
        });
      }
    }

    for (const tool of overdueTools) {
      if (await logInvReminder(`inv_tool:${tool.id}:${todayStr}`, 'inventory_tool', tool.id)) {
        pushForUsers(invWorkflowUsers, {
          category: 'inventory',
          severity: 'warning',
          title: `Overdue Tool Return: ${tool.toolCode}`,
          message: `${tool.toolName} was due back on ${tool.expectedReturnDate}.`,
          actionPath: '/inventory/tools',
        });
      }
    }

    for (const res of expiringReservations) {
      if (await logInvReminder(`inv_res:${res.id}:${todayStr}`, 'inventory_reservation', res.id)) {
        pushForUsers(invWorkflowUsers, {
          category: 'inventory',
          severity: 'info',
          title: `Stock Reservation Expiring: ${res.reservationNumber}`,
          message: `Reservation ${res.reservationNumber} expires on ${res.expiryDate}.`,
          actionPath: '/inventory/reservations',
        });
      }
    }

    for (const ser of expiringWarranties) {
      if (await logInvReminder(`inv_warr:${ser.id}:${todayStr.slice(0, 7)}`, 'inventory_serial', ser.id)) {
        pushForUsers(invWorkflowUsers, {
          category: 'inventory',
          severity: 'info',
          title: `Component Warranty Expiring: ${ser.serialNumber ?? ser.id.slice(0, 8)}`,
          message: `Tracked part warranty ends on ${ser.warrantyEndDate}.`,
          actionPath: '/inventory/serials',
        });
      }
    }

    // HR & Payroll Alerts
    const hrLeaveUsers = recipientsForRoles(
      ['super_admin', 'admin', 'hr_manager', 'department_manager'],
      (p) => p.hrLeaveAlerts,
    );
    const hrExpiryUsers = recipientsForRoles(
      ['super_admin', 'admin', 'hr_manager', 'hr_executive'],
      (p) => p.hrExpiryAlerts,
    );
    const payrollAlertUsers = recipientsForRoles(
      ['super_admin', 'admin', 'hr_manager', 'accounts_manager'],
      (p) => p.payrollAlerts,
    );

    const [
      pendingLeavesRow,
      pendingCorrRow,
      expiringDocs,
      expiringCerts,
      probationEmps,
      draftPayrollRuns,
      upcomingInterviews,
    ] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(leaveRequests)
        .where(eq(leaveRequests.status, 'pending')),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceCorrectionRequests)
        .where(eq(attendanceCorrectionRequests.status, 'pending')),
      db
        .select({
          title: employeeDocuments.title,
          expiryDate: employeeDocuments.expiryDate,
          employeeName: employees.fullName,
        })
        .from(employeeDocuments)
        .innerJoin(employees, eq(employeeDocuments.employeeId, employees.id))
        .where(
          and(
            isNull(employeeDocuments.deletedAt),
            gte(employeeDocuments.expiryDate, todayStr),
            lte(employeeDocuments.expiryDate, in30Days),
          ),
        )
        .limit(10),
      db
        .select({
          employeeName: employees.fullName,
          expiryDate: trainingEnrollments.certificateExpiryDate,
        })
        .from(trainingEnrollments)
        .innerJoin(employees, eq(trainingEnrollments.employeeId, employees.id))
        .where(
          and(
            gte(trainingEnrollments.certificateExpiryDate, todayStr),
            lte(trainingEnrollments.certificateExpiryDate, in30Days),
          ),
        )
        .limit(10),
      db
        .select({
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          probationEndDate: employees.probationEndDate,
        })
        .from(employees)
        .where(
          and(
            isNull(employees.deletedAt),
            eq(employees.status, 'probation'),
            gte(employees.probationEndDate, todayStr),
            lte(employees.probationEndDate, in14Days),
          ),
        )
        .limit(10),
      db
        .select({ runNumber: payrollRuns.runNumber, payrollMonth: payrollRuns.payrollMonth })
        .from(payrollRuns)
        .where(eq(payrollRuns.status, 'draft'))
        .limit(5),
      db
        .select({ id: candidateInterviews.id, scheduledAt: candidateInterviews.scheduledAt })
        .from(candidateInterviews)
        .where(
          and(
            eq(candidateInterviews.status, 'scheduled'),
            gte(candidateInterviews.scheduledAt, new Date()),
          ),
        )
        .limit(5),
    ]);

    if ((pendingLeavesRow[0]?.count ?? 0) > 0) {
      const leaveCount = pendingLeavesRow[0]?.count ?? 0;
      pushForUsers(hrLeaveUsers, {
        category: 'hr',
        severity: 'warning',
        title: `Pending Leave Approvals (${leaveCount})`,
        message: `${leaveCount} employee leave request(s) await review.`,
        actionPath: '/hr/leave',
      });
    }

    if ((pendingCorrRow[0]?.count ?? 0) > 0) {
      const corrCount = pendingCorrRow[0]?.count ?? 0;
      pushForUsers(hrLeaveUsers, {
        category: 'hr',
        severity: 'warning',
        title: `Pending Attendance Corrections (${corrCount})`,
        message: `${corrCount} attendance regularization request(s) need approval.`,
        actionPath: '/hr/attendance',
      });
    }

    for (const doc of expiringDocs) {
      pushForUsers(hrExpiryUsers, {
        category: 'hr',
        severity: 'warning',
        title: `Expiring Document: ${doc.employeeName}`,
        message: `${doc.title} for ${doc.employeeName} expires on ${doc.expiryDate}.`,
        actionPath: '/hr/documents',
      });
    }

    for (const cert of expiringCerts) {
      pushForUsers(hrExpiryUsers, {
        category: 'hr',
        severity: 'warning',
        title: `Certification Expiring: ${cert.employeeName}`,
        message: `Training certification for ${cert.employeeName} expires on ${cert.expiryDate}.`,
        actionPath: '/hr/training',
      });
    }

    for (const emp of probationEmps) {
      pushForUsers(hrExpiryUsers, {
        category: 'hr',
        severity: 'info',
        title: `Probation Review Due: ${emp.employeeCode}`,
        message: `${emp.fullName}'s probation period ends on ${emp.probationEndDate}.`,
        actionPath: '/hr/employees',
      });
    }

    if (upcomingInterviews.length > 0) {
      pushForUsers(hrExpiryUsers, {
        category: 'hr',
        severity: 'info',
        title: `Scheduled Candidate Interviews (${upcomingInterviews.length})`,
        message: `${upcomingInterviews.length} recruitment interview(s) are scheduled.`,
        actionPath: '/hr/recruitment',
      });
    }

    for (const run of draftPayrollRuns) {
      pushForUsers(payrollAlertUsers, {
        category: 'hr',
        severity: 'warning',
        title: `Payroll Draft Pending Approval: ${run.runNumber}`,
        message: `Payroll run ${run.runNumber} for ${run.payrollMonth} requires approval.`,
        actionPath: '/payroll/monthly',
      });
    }

    // CRM Alerts: Overdue follow-ups & expiring AMC renewal opportunities
    const crmSalesUsers = recipientsForRoles([
      'ceo_super_admin',
      'super_admin',
      'admin',
      'sales_manager',
      'sales_executive',
    ]);
    const crmRenewalUsers = recipientsForRoles(
      ['super_admin', 'admin', 'sales_manager', 'service_manager'],
      (p) => p.amcExpiryAlerts,
    );

    const [overdueFollowUps, expiringAmcOpps] = await Promise.all([
      db
        .select({
          leadNumber: leads.leadNumber,
          contactName: leads.contactName,
          scheduledAt: leadFollowUps.scheduledAt,
        })
        .from(leadFollowUps)
        .leftJoin(leads, eq(leadFollowUps.leadId, leads.id))
        .where(
          and(
            sql`${leadFollowUps.status} IN ('scheduled', 'pending')`,
            sql`${leadFollowUps.scheduledAt} < NOW()`,
          ),
        )
        .limit(10),
      db
        .select({
          opportunityNumber: crmAmcOpportunities.opportunityNumber,
          customerName: customers.companyName,
          currentExpiryDate: crmAmcOpportunities.currentExpiryDate,
        })
        .from(crmAmcOpportunities)
        .innerJoin(customers, eq(crmAmcOpportunities.customerId, customers.id))
        .where(
          and(
            sql`${crmAmcOpportunities.status} NOT IN ('renewed', 'lost')`,
            sql`${crmAmcOpportunities.currentExpiryDate} IS NOT NULL`,
            sql`${crmAmcOpportunities.currentExpiryDate} <= ${in30Days}`,
          ),
        )
        .limit(10),
    ]);

    for (const fu of overdueFollowUps) {
      pushForUsers(crmSalesUsers, {
        category: 'system',
        severity: 'warning',
        title: `Overdue CRM Follow-Up: ${fu.leadNumber ?? fu.contactName ?? 'Lead'}`,
        message: `Follow-up scheduled for ${fu.scheduledAt.toISOString().slice(0, 10)} requires action.`,
        actionPath: '/crm/follow-ups',
      });
    }

    for (const opp of expiringAmcOpps) {
      pushForUsers(crmRenewalUsers, {
        category: 'amc',
        severity: 'warning',
        title: `AMC Renewal Opportunity: ${opp.opportunityNumber}`,
        message: `${opp.customerName} AMC expires on ${opp.currentExpiryDate ?? todayStr}.`,
        actionPath: '/crm/amc-renewals',
      });
    }

    // Customer Alerts: Expiring customer documents
    const customerNotifyUsers = recipientsForRoles([
      'ceo_super_admin',
      'system_admin',
      'sales_manager',
      'customer_care',
    ]);
    const expiringCustDocs = await db
      .select({
        documentCode: customerDocuments.documentCode,
        documentName: customerDocuments.documentName,
        expiryDate: customerDocuments.expiryDate,
        customerName: customers.companyName,
      })
      .from(customerDocuments)
      .innerJoin(customers, eq(customerDocuments.customerId, customers.id))
      .where(
        and(
          eq(customerDocuments.status, 'active'),
          sql`${customerDocuments.expiryDate} IS NOT NULL`,
          sql`${customerDocuments.expiryDate} <= ${in30Days}`,
        ),
      )
      .limit(10);

    for (const cdoc of expiringCustDocs) {
      pushForUsers(customerNotifyUsers, {
        category: 'customer',
        severity: 'warning',
        title: `Customer Document Expiring: ${cdoc.documentCode}`,
        message: `${cdoc.customerName} — ${cdoc.documentName} expires on ${cdoc.expiryDate ?? todayStr}.`,
        actionPath: '/customers/documents',
      });
    }

    // Purchase Workflow Alerts: Pending PR/PO approvals, Overdue POs, Due Supplier Bills & Budget >= 75%
    const purchaseUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'super_admin', 'admin', 'purchase_manager', 'purchase_executive', 'accountant', 'department_manager'],
      (p) => p.purchaseWorkflowAlerts,
    );
    const logPurReminder = async (
      reminderKey: string,
      entityType: string,
      entityId: string,
    ): Promise<boolean> => {
      const inserted = await db
        .insert(purchaseReminderLogs)
        .values({ reminderKey, entityType, entityId, triggerDate: todayStr })
        .onConflictDoNothing()
        .returning({ id: purchaseReminderLogs.id });
      return inserted.length > 0;
    };

    const [pendingPrs, pendingPos, overduePos, dueSupInvoices, budgets] = await Promise.all([
      db
        .select({ id: purchaseRequests.id, requestNumber: purchaseRequests.requestNumber })
        .from(purchaseRequests)
        .where(and(isNull(purchaseRequests.deletedAt), inArray(purchaseRequests.status, ['pending_approval', 'submitted'])))
        .limit(30),
      db
        .select({ id: purchaseOrders.id, poNumber: purchaseOrders.poNumber })
        .from(purchaseOrders)
        .where(and(isNull(purchaseOrders.deletedAt), eq(purchaseOrders.status, 'pending_approval')))
        .limit(30),
      db
        .select({ id: purchaseOrders.id, poNumber: purchaseOrders.poNumber, expectedDate: purchaseOrders.expectedDate })
        .from(purchaseOrders)
        .where(
          and(
            isNull(purchaseOrders.deletedAt),
            inArray(purchaseOrders.status, ['approved', 'sent_to_supplier', 'acknowledged', 'in_progress', 'partially_received']),
            sql`${purchaseOrders.expectedDate} IS NOT NULL`,
            sql`${purchaseOrders.expectedDate} < ${todayStr}`,
          ),
        )
        .limit(30),
      db
        .select({ id: supplierInvoices.id, invoiceNumber: supplierInvoices.invoiceNumber, dueDate: supplierInvoices.dueDate })
        .from(supplierInvoices)
        .where(
          and(
            isNull(supplierInvoices.deletedAt),
            inArray(supplierInvoices.status, ['pending', 'partially_paid']),
            lte(supplierInvoices.dueDate, in14Days),
          ),
        )
        .limit(30),
      purchasesOpsRepository.listBudgets().catch(() => []),
    ]);

    for (const pr of pendingPrs) {
      if (await logPurReminder(`pur_pr:${pr.id}:${todayStr}`, 'purchase_request', pr.id)) {
        pushForUsers(purchaseUsers, {
          category: 'purchases',
          severity: 'info',
          title: `Purchase Request Approval Pending: ${pr.requestNumber}`,
          message: `Requisition ${pr.requestNumber} awaits manager approval.`,
          actionPath: '/purchases/approvals',
        });
      }
    }

    for (const po of pendingPos) {
      if (await logPurReminder(`pur_po_app:${po.id}:${todayStr}`, 'purchase_order', po.id)) {
        pushForUsers(purchaseUsers, {
          category: 'purchases',
          severity: 'warning',
          title: `Purchase Order Approval Pending: ${po.poNumber}`,
          message: `PO ${po.poNumber} requires authorization before issuing to supplier.`,
          actionPath: '/purchases/approvals',
        });
      }
    }

    for (const po of overduePos) {
      if (await logPurReminder(`pur_po_late:${po.id}:${todayStr}`, 'purchase_order', po.id)) {
        pushForUsers(purchaseUsers, {
          category: 'purchases',
          severity: 'warning',
          title: `Overdue PO Delivery: ${po.poNumber}`,
          message: `PO ${po.poNumber} expected delivery (${po.expectedDate}) is overdue.`,
          actionPath: '/purchases/orders',
        });
      }
    }

    for (const bill of dueSupInvoices) {
      const isOverdue = bill.dueDate < todayStr;
      if (await logPurReminder(`pur_bill:${bill.id}:${isOverdue ? 'ov' : 'due'}:${todayStr}`, 'supplier_invoice', bill.id)) {
        pushForUsers(purchaseUsers, {
          category: 'purchases',
          severity: isOverdue ? 'critical' : 'warning',
          title: `${isOverdue ? 'Overdue' : 'Due Soon'} Supplier Bill: ${bill.invoiceNumber}`,
          message: `Supplier bill ${bill.invoiceNumber} is due on ${bill.dueDate}.`,
          actionPath: '/purchases/invoices',
        });
      }
    }

    for (const b of budgets) {
      if (b.alertLevel !== 'ok') {
        if (await logPurReminder(`pur_bud:${b.id}:${b.alertLevel}:${todayStr}`, 'purchase_budget', b.id)) {
          pushForUsers(purchaseUsers, {
            category: 'purchases',
            severity: b.alertLevel === 'exceeded_100' ? 'critical' : 'warning',
            title: `Purchase Budget Threshold (${b.utilizationPercent}%): ${b.budgetNumber}`,
            message: `${b.budgetCategory} (${b.departmentName || b.projectName || 'General'}) reached ${b.utilizationPercent}% utilization.`,
            actionPath: '/purchases/budgets',
          });
        }
      }
    }

    if (toInsert.length > 0) {
      await db.insert(notifications).values(toInsert);
    }

    const dmsSync = await dmsOpsRepository.syncDmsExpiryReminders();

    return { createdCount: toInsert.length + dmsSync.createdReminders };
  },

  async emitForUsers(params: {
    userIds: string[];
    category: 'amc' | 'customer' | 'documents' | 'task' | 'inventory' | 'purchases' | 'finance' | 'hr' | 'system';
    severity: 'info' | 'warning' | 'critical';
    title: string;
    message: string;
    actionPath: string;
  }): Promise<void> {
    const uniqueUserIds = Array.from(new Set(params.userIds.filter(Boolean)));
    if (uniqueUserIds.length === 0) return;

    const db = getDb();
    await db.insert(notifications).values(
      uniqueUserIds.map((recipientUserId) => ({
        recipientUserId,
        category: params.category,
        severity: params.severity,
        title: params.title.slice(0, 180),
        message: params.message,
        actionPath: params.actionPath.slice(0, 180),
      })),
    );
  },
};
