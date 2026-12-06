import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { getDb } from '../../../db/index.js';
import {
  commercialDocuments,
  customerPayments,
  customers,
  customerStatusHistory,
  departments,
  elevators,
  elevatorServiceHistory,
  employees,
  leadFollowUps,
  leads,
  leadSources,
  performanceReviews,
  serviceComplaints,
  sites,
  taskAssignments,
  tasks,
  taskSiteVisits,
} from '../../../db/schema/index.js';
import type { HrAccessScope } from '../../hr/hr.scope.js';
import type { AdapterOutput } from './hr-workforce.adapter.js';

export async function runOperationsCrmAdapter(
  dataSourceKey: string,
  _scope: HrAccessScope,
): Promise<AdapterOutput | null> {
  const db = getDb();

  // 5. Task Management Reports
  if (dataSourceKey.startsWith('tasks.')) {
    const today = new Date().toISOString().slice(0, 10);
    const taskRows = await db
      .select({
        task: tasks,
        deptName: departments.name,
      })
      .from(tasks)
      .leftJoin(departments, eq(tasks.departmentId, departments.id))
      .where(isNull(tasks.deletedAt))
      .orderBy(desc(tasks.dueDate));

    if (dataSourceKey === 'tasks.all' || dataSourceKey === 'tasks.pending' || dataSourceKey === 'tasks.completed' || dataSourceKey === 'tasks.overdue') {
      const visits = await db
        .select({ taskId: taskSiteVisits.taskId, mins: taskSiteVisits.siteDurationMinutes })
        .from(taskSiteVisits);
      const minsByTask = new Map<string, number>();
      for (const v of visits) {
        minsByTask.set(v.taskId, (minsByTask.get(v.taskId) ?? 0) + Number(v.mins ?? 0));
      }

      const filtered = taskRows.filter((r) => {
        const st = r.task.status;
        if (dataSourceKey === 'tasks.pending') return !['completed', 'verified', 'cancelled'].includes(st);
        if (dataSourceKey === 'tasks.completed') return ['completed', 'verified', 'approved'].includes(st);
        if (dataSourceKey === 'tasks.overdue') {
          return !['completed', 'verified', 'cancelled'].includes(st) && r.task.dueDate < today;
        }
        return true;
      });

      return {
        rows: filtered.map((r) => {
          const dueMs = new Date(`${r.task.dueDate}T00:00:00Z`).getTime();
          const todayMs = new Date(`${today}T00:00:00Z`).getTime();
          const daysOverdue = Math.max(0, Math.floor((todayMs - dueMs) / 86_400_000));
          return {
            id: r.task.id,
            taskNumber: r.task.taskNumber,
            title: r.task.title,
            taskCategory: r.task.taskCategory,
            taskType: r.task.taskType,
            priority: r.task.priority,
            status: r.task.status,
            dueDate: r.task.dueDate,
            daysOverdue,
            completedAt: r.task.completedAt ? r.task.completedAt.toISOString() : '—',
            actualMinutes: minsByTask.get(r.task.id) ?? 0,
            siteName: r.task.siteName ?? '—',
            _meta: {
              recordDate: r.task.dueDate,
              departmentId: r.task.departmentId,
              customerId: r.task.customerId,
              siteId: r.task.siteId,
              elevatorId: r.task.elevatorId,
              createdByUserId: r.task.createdBy,
              status: r.task.status,
              priority: r.task.priority,
            },
          };
        }),
        summary: [{ label: 'Matching Tasks', value: String(filtered.length) }],
      };
    }

    if (dataSourceKey === 'tasks.employee_summary') {
      const assigns = await db
        .select({
          taskId: taskAssignments.taskId,
          employeeId: taskAssignments.employeeId,
          empCode: employees.employeeCode,
          empName: employees.fullName,
          deptId: employees.departmentId,
        })
        .from(taskAssignments)
        .innerJoin(employees, eq(taskAssignments.employeeId, employees.id));

      const taskMap = new Map(taskRows.map((r) => [r.task.id, r.task]));
      const byEmp = new Map<
        string,
        { code: string; name: string; deptId: string | null; total: number; done: number; overdue: number }
      >();

      for (const a of assigns) {
        const t = taskMap.get(a.taskId);
        if (!t) continue;
        const cur = byEmp.get(a.employeeId) ?? {
          code: a.empCode,
          name: a.empName,
          deptId: a.deptId,
          total: 0,
          done: 0,
          overdue: 0,
        };
        cur.total += 1;
        if (['completed', 'verified', 'approved'].includes(t.status)) cur.done += 1;
        else if (t.status !== 'cancelled' && t.dueDate < today) cur.overdue += 1;
        byEmp.set(a.employeeId, cur);
      }

      return {
        rows: Array.from(byEmp.entries()).map(([id, v]) => ({
          id,
          employeeCode: v.code,
          employeeName: v.name,
          totalTasks: v.total,
          completedTasks: v.done,
          overdueTasks: v.overdue,
          completionRate: v.total > 0 ? Math.round((v.done / v.total) * 1000) / 10 : 0,
          _meta: { employeeId: id, departmentId: v.deptId },
        })),
        summary: [{ label: 'Employees Assigned', value: String(byEmp.size) }],
      };
    }

    if (dataSourceKey === 'tasks.department_summary') {
      const byDept = new Map<string, { name: string; total: number; done: number }>();
      for (const r of taskRows) {
        const key = r.task.departmentId ?? 'unassigned';
        const cur = byDept.get(key) ?? { name: r.deptName ?? 'Unassigned', total: 0, done: 0 };
        cur.total += 1;
        if (['completed', 'verified', 'approved'].includes(r.task.status)) cur.done += 1;
        byDept.set(key, cur);
      }
      return {
        rows: Array.from(byDept.entries()).map(([id, v]) => ({
          id,
          departmentName: v.name,
          totalTasks: v.total,
          completedTasks: v.done,
          completionRate: v.total > 0 ? Math.round((v.done / v.total) * 1000) / 10 : 0,
          _meta: { departmentId: id === 'unassigned' ? null : id },
        })),
        summary: [{ label: 'Departments', value: String(byDept.size) }],
      };
    }

    if (dataSourceKey === 'tasks.completion_analysis') {
      const visits = await db
        .select({ taskId: taskSiteVisits.taskId, mins: taskSiteVisits.siteDurationMinutes })
        .from(taskSiteVisits);
      const minsByTask = new Map<string, number>();
      for (const v of visits) {
        minsByTask.set(v.taskId, (minsByTask.get(v.taskId) ?? 0) + Number(v.mins ?? 0));
      }

      const byCat = new Map<
        string,
        { total: number; done: number; estSum: number; estCnt: number; actSum: number; actCnt: number }
      >();
      for (const r of taskRows) {
        const cur = byCat.get(r.task.taskCategory) ?? {
          total: 0,
          done: 0,
          estSum: 0,
          estCnt: 0,
          actSum: 0,
          actCnt: 0,
        };
        cur.total += 1;
        if (['completed', 'verified', 'approved'].includes(r.task.status)) cur.done += 1;
        if (r.task.estimatedMinutes) {
          cur.estSum += r.task.estimatedMinutes;
          cur.estCnt += 1;
        }
        const act = minsByTask.get(r.task.id);
        if (act && act > 0) {
          cur.actSum += act;
          cur.actCnt += 1;
        }
        byCat.set(r.task.taskCategory, cur);
      }
      return {
        rows: Array.from(byCat.entries()).map(([cat, v]) => ({
          id: cat,
          taskCategory: cat,
          totalTasks: v.total,
          completedTasks: v.done,
          avgEstimatedMinutes: v.estCnt > 0 ? Math.round(v.estSum / v.estCnt) : 0,
          avgActualMinutes: v.actCnt > 0 ? Math.round(v.actSum / v.actCnt) : 0,
        })),
        summary: [{ label: 'Categories', value: String(byCat.size) }],
      };
    }
  }

  // 6. CRM Reports
  if (dataSourceKey.startsWith('crm.')) {
    if (dataSourceKey === 'crm.follow_ups') {
      const fups = await db
        .select({
          fup: leadFollowUps,
          leadNumber: leads.leadNumber,
          contactName: leads.contactName,
        })
        .from(leadFollowUps)
        .leftJoin(leads, eq(leadFollowUps.leadId, leads.id))
        .orderBy(desc(leadFollowUps.scheduledAt));

      return {
        rows: fups.map((r) => ({
          id: r.fup.id,
          leadNumber: r.leadNumber ?? '—',
          contactName: r.contactName ?? '—',
          followUpType: r.fup.followUpType,
          scheduledAt: r.fup.scheduledAt.toISOString(),
          status: r.fup.status,
          _meta: {
            recordDate: r.fup.scheduledAt.toISOString().slice(0, 10),
            employeeId: r.fup.assignedEmployeeId,
            customerId: r.fup.customerId,
            status: r.fup.status,
          },
        })),
        summary: [{ label: 'Total Follow-ups', value: String(fups.length) }],
      };
    }

    const leadRows = await db
      .select({
        lead: leads,
        sourceName: leadSources.name,
        ownerName: employees.fullName,
      })
      .from(leads)
      .leftJoin(leadSources, eq(leads.sourceId, leadSources.id))
      .leftJoin(employees, eq(leads.assignedEmployeeId, employees.id))
      .where(isNull(leads.deletedAt))
      .orderBy(desc(leads.createdAt));

    if (dataSourceKey === 'crm.leads' || dataSourceKey === 'crm.lost_leads') {
      const list =
        dataSourceKey === 'crm.lost_leads'
          ? leadRows.filter((r) => r.lead.stage === 'lost' || r.lead.stage === 'not_interested')
          : leadRows;
      return {
        rows: list.map((r) => ({
          id: r.lead.id,
          leadNumber: r.lead.leadNumber,
          contactName: r.lead.contactName,
          companyName: r.lead.companyName ?? '—',
          stage: r.lead.stage,
          estimatedValue: Number(r.lead.estimatedValue),
          ownerName: r.ownerName ?? 'Unassigned',
          lostReason: r.lead.lostReason ?? r.lead.lostReasonCategory ?? '—',
          _meta: {
            recordDate: r.lead.leadDate ?? r.lead.createdAt.toISOString().slice(0, 10),
            employeeId: r.lead.assignedEmployeeId,
            departmentId: r.lead.departmentId,
            status: r.lead.stage,
            priority: r.lead.priority,
            amountValue: Number(r.lead.estimatedValue),
          },
        })),
        summary: [{ label: 'Leads', value: String(list.length) }],
      };
    }

    if (dataSourceKey === 'crm.conversion') {
      const bySource = new Map<string, { total: number; won: number; wonVal: number }>();
      for (const r of leadRows) {
        const src = r.sourceName ?? 'Direct';
        const cur = bySource.get(src) ?? { total: 0, won: 0, wonVal: 0 };
        cur.total += 1;
        if (r.lead.stage === 'won') {
          cur.won += 1;
          cur.wonVal += Number(r.lead.estimatedValue);
        }
        bySource.set(src, cur);
      }
      return {
        rows: Array.from(bySource.entries()).map(([sourceName, v]) => ({
          id: sourceName,
          sourceName,
          totalLeads: v.total,
          wonLeads: v.won,
          conversionRate: v.total > 0 ? Math.round((v.won / v.total) * 1000) / 10 : 0,
          wonValue: Math.round(v.wonVal * 100) / 100,
        })),
        summary: [{ label: 'Lead Sources', value: String(bySource.size) }],
      };
    }

    if (dataSourceKey === 'crm.pipeline') {
      const byStage = new Map<string, { count: number; value: number }>();
      for (const r of leadRows) {
        const cur = byStage.get(r.lead.stage) ?? { count: 0, value: 0 };
        cur.count += 1;
        cur.value += Number(r.lead.estimatedValue);
        byStage.set(r.lead.stage, cur);
      }
      return {
        rows: Array.from(byStage.entries()).map(([stage, v]) => ({
          id: stage,
          stage,
          leadCount: v.count,
          totalValue: Math.round(v.value * 100) / 100,
          _meta: { status: stage, amountValue: v.value },
        })),
        summary: [{ label: 'Pipeline Stages', value: String(byStage.size) }],
      };
    }

    if (dataSourceKey === 'crm.salesperson_performance') {
      const byOwner = new Map<string, { name: string; total: number; won: number; wonVal: number }>();
      for (const r of leadRows) {
        const id = r.lead.assignedEmployeeId ?? 'unassigned';
        const cur = byOwner.get(id) ?? {
          name: r.ownerName ?? 'Unassigned',
          total: 0,
          won: 0,
          wonVal: 0,
        };
        cur.total += 1;
        if (r.lead.stage === 'won') {
          cur.won += 1;
          cur.wonVal += Number(r.lead.estimatedValue);
        }
        byOwner.set(id, cur);
      }
      return {
        rows: Array.from(byOwner.entries()).map(([id, v]) => ({
          id,
          ownerName: v.name,
          totalLeads: v.total,
          wonLeads: v.won,
          conversionRate: v.total > 0 ? Math.round((v.won / v.total) * 1000) / 10 : 0,
          wonValue: Math.round(v.wonVal * 100) / 100,
          _meta: { employeeId: id === 'unassigned' ? null : id, amountValue: v.wonVal },
        })),
        summary: [{ label: 'Sales Owners', value: String(byOwner.size) }],
      };
    }

    if (dataSourceKey === 'crm.monthly_leads') {
      const byMonth = new Map<string, { newLeads: number; won: number; val: number }>();
      for (const r of leadRows) {
        const m = (r.lead.leadDate ?? r.lead.createdAt.toISOString().slice(0, 10)).slice(0, 7);
        const cur = byMonth.get(m) ?? { newLeads: 0, won: 0, val: 0 };
        cur.newLeads += 1;
        if (r.lead.stage === 'won') cur.won += 1;
        cur.val += Number(r.lead.estimatedValue);
        byMonth.set(m, cur);
      }
      return {
        rows: Array.from(byMonth.entries()).map(([month, v]) => ({
          id: month,
          month,
          newLeads: v.newLeads,
          wonLeads: v.won,
          pipelineValue: Math.round(v.val * 100) / 100,
          _meta: { recordDate: `${month}-01`, amountValue: v.val },
        })),
        summary: [{ label: 'Months', value: String(byMonth.size) }],
      };
    }
  }

  // 7. Customer Management Reports
  if (dataSourceKey.startsWith('customers.')) {
    const custRows = await db
      .select()
      .from(customers)
      .where(isNull(customers.deletedAt))
      .orderBy(desc(customers.createdAt));

    if (dataSourceKey === 'customers.master' || dataSourceKey === 'customers.new') {
      return {
        rows: custRows.map((c) => ({
          id: c.id,
          customerCode: c.customerCode,
          name: c.companyName,
          customerType: c.customerType,
          city: c.city ?? '—',
          status: c.customerStatus,
          createdAt: c.createdAt.toISOString().slice(0, 10),
          _meta: {
            recordDate: c.createdAt.toISOString().slice(0, 10),
            customerId: c.id,
            status: c.customerStatus,
          },
        })),
        summary: [{ label: 'Total Customers', value: String(custRows.length) }],
      };
    }

    if (dataSourceKey === 'customers.history') {
      const hist = await db
        .select({
          h: customerStatusHistory,
          code: customers.customerCode,
          name: customers.companyName,
        })
        .from(customerStatusHistory)
        .innerJoin(customers, eq(customerStatusHistory.customerId, customers.id))
        .orderBy(desc(customerStatusHistory.changedAt));

      return {
        rows: hist.map((r) => ({
          id: r.h.id,
          customerCode: r.code,
          customerName: r.name,
          action: `${r.h.previousStatus ?? 'new'} → ${r.h.newStatus}`,
          createdAt: r.h.changedAt.toISOString(),
          _meta: {
            recordDate: r.h.changedAt.toISOString().slice(0, 10),
            customerId: r.h.customerId,
            status: r.h.newStatus,
          },
        })),
        summary: [{ label: 'History Events', value: String(hist.length) }],
      };
    }

    if (dataSourceKey === 'customers.status') {
      const buckets = new Map<string, { status: string; type: string; count: number }>();
      for (const c of custRows) {
        const key = `${c.customerStatus}|${c.customerType}`;
        const cur = buckets.get(key) ?? { status: c.customerStatus, type: c.customerType, count: 0 };
        cur.count += 1;
        buckets.set(key, cur);
      }
      return {
        rows: Array.from(buckets.entries()).map(([id, v]) => ({
          id,
          status: v.status,
          customerType: v.type,
          customerCount: v.count,
          _meta: { status: v.status },
        })),
        summary: [{ label: 'Total Customers', value: String(custRows.length) }],
      };
    }

    // customers.business | customers.outstanding
    const invRows = await db
      .select({
        customerId: commercialDocuments.customerId,
        totalAmount: commercialDocuments.totalAmount,
      })
      .from(commercialDocuments)
      .where(
        and(
          isNull(commercialDocuments.deletedAt),
          eq(commercialDocuments.documentType, 'invoice'),
        ),
      );
    const payRows = await db
      .select({
        customerId: customerPayments.customerId,
        amount: customerPayments.amount,
        status: customerPayments.status,
      })
      .from(customerPayments);

    const invMap = new Map<string, number>();
    for (const i of invRows) {
      invMap.set(i.customerId, (invMap.get(i.customerId) ?? 0) + Number(i.totalAmount));
    }
    const payMap = new Map<string, number>();
    for (const p of payRows) {
      if (p.status !== 'reversed') {
        payMap.set(p.customerId, (payMap.get(p.customerId) ?? 0) + Number(p.amount));
      }
    }

    return {
      rows: custRows.map((c) => {
        const inv = Math.round((invMap.get(c.id) ?? 0) * 100) / 100;
        const paid = Math.round((payMap.get(c.id) ?? 0) * 100) / 100;
        const outstanding = Math.max(0, Math.round((inv - paid) * 100) / 100);
        return {
          id: c.id,
          customerCode: c.customerCode,
          customerName: c.companyName,
          invoicedAmount: inv,
          amcContractValue: 0,
          paidAmount: paid,
          outstandingAmount: outstanding,
          _meta: { customerId: c.id, amountValue: outstanding || inv },
        };
      }),
      summary: [{ label: 'Customers Analyzed', value: String(custRows.length) }],
    };
  }

  // 8. Sites, Buildings & Elevators Reports
  if (dataSourceKey.startsWith('elevators.')) {
    if (dataSourceKey === 'elevators.service_history') {
      const hist = await db
        .select({
          h: elevatorServiceHistory,
          elevatorCode: elevators.elevatorCode,
          siteId: elevators.siteId,
          siteName: sites.siteName,
          customerId: sites.customerId,
          techName: employees.fullName,
        })
        .from(elevatorServiceHistory)
        .innerJoin(elevators, eq(elevatorServiceHistory.elevatorId, elevators.id))
        .innerJoin(sites, eq(elevators.siteId, sites.id))
        .leftJoin(employees, eq(elevatorServiceHistory.technicianEmployeeId, employees.id))
        .orderBy(desc(elevatorServiceHistory.serviceDate));

      return {
        rows: hist.map((r) => ({
          id: r.h.id,
          serviceDate: r.h.serviceDate,
          elevatorCode: r.elevatorCode,
          siteName: r.siteName,
          serviceType: r.h.serviceType,
          technicianName: r.techName ?? '—',
          summary: r.h.summary,
          _meta: {
            recordDate: r.h.serviceDate,
            elevatorId: r.h.elevatorId,
            siteId: r.siteId,
            customerId: r.customerId,
            employeeId: r.h.technicianEmployeeId,
          },
        })),
        summary: [{ label: 'Service Records', value: String(hist.length) }],
      };
    }

    const siteRows = await db
      .select({
        site: sites,
        customerName: customers.companyName,
      })
      .from(sites)
      .innerJoin(customers, eq(sites.customerId, customers.id))
      .where(isNull(sites.deletedAt));

    const elvRows = await db
      .select()
      .from(elevators)
      .where(isNull(elevators.deletedAt));

    const siteMap = new Map(siteRows.map((s) => [s.site.id, s]));

    if (dataSourceKey === 'elevators.sites' || dataSourceKey === 'elevators.buildings' || dataSourceKey === 'elevators.site_summary') {
      return {
        rows: siteRows.map((s) => {
          const siteElevs = elvRows.filter((e) => e.siteId === s.site.id);
          return {
            id: s.site.id,
            siteCode: s.site.siteCode,
            siteName: s.site.siteName,
            buildingWing: s.site.buildingName ?? `${s.site.buildingsCount} Building(s)`,
            customerName: s.customerName,
            city: s.site.city,
            elevatorCount: siteElevs.length,
            totalElevators: siteElevs.length,
            activeElevators: siteElevs.filter((e) => e.status === 'operational').length,
            _meta: {
              customerId: s.site.customerId,
              siteId: s.site.id,
              building: s.site.buildingName ?? s.site.siteName,
            },
          };
        }),
        summary: [{ label: 'Sites / Buildings', value: String(siteRows.length) }],
      };
    }

    if (dataSourceKey === 'elevators.installation_status') {
      const buckets = new Map<string, { status: string; type: string; count: number }>();
      for (const e of elvRows) {
        const key = `${e.status}|${e.elevatorType}`;
        const cur = buckets.get(key) ?? { status: e.status, type: e.elevatorType, count: 0 };
        cur.count += 1;
        buckets.set(key, cur);
      }
      return {
        rows: Array.from(buckets.entries()).map(([id, v]) => ({
          id,
          status: v.status,
          elevatorType: v.type,
          count: v.count,
          _meta: { status: v.status },
        })),
        summary: [{ label: 'Total Elevators', value: String(elvRows.length) }],
      };
    }

    return {
      rows: elvRows.map((e) => {
        const s = siteMap.get(e.siteId);
        return {
          id: e.id,
          elevatorCode: e.elevatorCode,
          serialNumber: e.serialNumber ?? '—',
          siteName: s?.site.siteName ?? '—',
          customerName: s?.customerName ?? '—',
          elevatorType: e.elevatorType,
          floors: e.stopsCount,
          status: e.status,
          _meta: {
            recordDate: e.installationDate ?? e.createdAt.toISOString().slice(0, 10),
            elevatorId: e.id,
            siteId: e.siteId,
            customerId: s?.site.customerId ?? null,
            status: e.status,
          },
        };
      }),
      summary: [{ label: 'Total Elevators', value: String(elvRows.length) }],
    };
  }

  // 10. Complaint Management Reports
  if (dataSourceKey.startsWith('complaints.')) {
    const compRows = await db
      .select({
        c: serviceComplaints,
        customerName: customers.companyName,
      })
      .from(serviceComplaints)
      .innerJoin(customers, eq(serviceComplaints.customerId, customers.id))
      .orderBy(desc(serviceComplaints.reportedAt));

    if (dataSourceKey === 'complaints.priority_summary') {
      const buckets = new Map<string, { total: number; open: number; resolved: number }>();
      for (const r of compRows) {
        const cur = buckets.get(r.c.severity) ?? { total: 0, open: 0, resolved: 0 };
        cur.total += 1;
        if (['resolved', 'closed'].includes(r.c.status)) cur.resolved += 1;
        else cur.open += 1;
        buckets.set(r.c.severity, cur);
      }
      return {
        rows: Array.from(buckets.entries()).map(([severity, v]) => ({
          id: severity,
          severity,
          totalCount: v.total,
          openCount: v.open,
          resolvedCount: v.resolved,
          _meta: { priority: severity },
        })),
        summary: [{ label: 'Total Complaints', value: String(compRows.length) }],
      };
    }

    if (dataSourceKey === 'complaints.customer_summary') {
      const byCust = new Map<string, { name: string; total: number; pending: number; resolved: number }>();
      for (const r of compRows) {
        const cur = byCust.get(r.c.customerId) ?? {
          name: r.customerName,
          total: 0,
          pending: 0,
          resolved: 0,
        };
        cur.total += 1;
        if (['resolved', 'closed'].includes(r.c.status)) cur.resolved += 1;
        else cur.pending += 1;
        byCust.set(r.c.customerId, cur);
      }
      return {
        rows: Array.from(byCust.entries()).map(([id, v]) => ({
          id,
          customerName: v.name,
          totalComplaints: v.total,
          pendingComplaints: v.pending,
          resolvedComplaints: v.resolved,
          _meta: { customerId: id },
        })),
        summary: [{ label: 'Customers', value: String(byCust.size) }],
      };
    }

    if (dataSourceKey === 'complaints.technician_summary') {
      const taskIds = compRows.map((r) => r.c.linkedTaskId).filter((x): x is string => Boolean(x));
      const assigns =
        taskIds.length > 0
          ? await db
              .select({
                taskId: taskAssignments.taskId,
                empId: taskAssignments.employeeId,
                empName: employees.fullName,
              })
              .from(taskAssignments)
              .innerJoin(employees, eq(taskAssignments.employeeId, employees.id))
              .where(inArray(taskAssignments.taskId, taskIds))
          : [];
      const empByTask = new Map(assigns.map((a) => [a.taskId, { id: a.empId, name: a.empName }]));
      const byTech = new Map<string, { name: string; assigned: number; resolved: number }>();
      for (const r of compRows) {
        const tech = r.c.linkedTaskId ? empByTask.get(r.c.linkedTaskId) : undefined;
        const id = tech?.id ?? 'unassigned';
        const cur = byTech.get(id) ?? {
          name: tech?.name ?? 'Unassigned',
          assigned: 0,
          resolved: 0,
        };
        cur.assigned += 1;
        if (['resolved', 'closed'].includes(r.c.status)) cur.resolved += 1;
        byTech.set(id, cur);
      }
      return {
        rows: Array.from(byTech.entries()).map(([id, v]) => ({
          id,
          technicianName: v.name,
          assignedComplaints: v.assigned,
          resolvedComplaints: v.resolved,
          resolutionRate: v.assigned > 0 ? Math.round((v.resolved / v.assigned) * 1000) / 10 : 0,
          _meta: { employeeId: id === 'unassigned' ? null : id },
        })),
        summary: [{ label: 'Technicians', value: String(byTech.size) }],
      };
    }

    const filtered = compRows.filter((r) => {
      if (dataSourceKey === 'complaints.pending') return !['resolved', 'closed'].includes(r.c.status);
      if (dataSourceKey === 'complaints.resolved' || dataSourceKey === 'complaints.resolution_time') {
        return ['resolved', 'closed'].includes(r.c.status);
      }
      return true;
    });

    return {
      rows: filtered.map((r) => {
        const hours =
          r.c.resolvedAt && r.c.reportedAt
            ? Math.round(((r.c.resolvedAt.getTime() - r.c.reportedAt.getTime()) / 3_600_000) * 10) / 10
            : 0;
        return {
          id: r.c.id,
          complaintNumber: r.c.complaintNumber,
          title: r.c.complaintTitle,
          customerName: r.customerName,
          severity: r.c.severity,
          status: r.c.status,
          reportedAt: r.c.reportedAt.toISOString(),
          resolvedAt: r.c.resolvedAt ? r.c.resolvedAt.toISOString() : '—',
          resolutionHours: hours,
          _meta: {
            recordDate: r.c.reportedAt.toISOString().slice(0, 10),
            customerId: r.c.customerId,
            siteId: r.c.siteId,
            elevatorId: r.c.elevatorId,
            status: r.c.status,
            priority: r.c.severity,
          },
        };
      }),
      summary: [{ label: 'Complaints', value: String(filtered.length) }],
    };
  }

  // 11. Service Management Reports
  if (dataSourceKey.startsWith('service.')) {
    if (dataSourceKey === 'service.technician_visits' || dataSourceKey === 'service.technician_performance') {
      const visits = await db
        .select({
          v: taskSiteVisits,
          empName: employees.fullName,
          taskTitle: tasks.title,
          siteName: tasks.siteName,
          customerId: tasks.customerId,
          siteId: tasks.siteId,
        })
        .from(taskSiteVisits)
        .innerJoin(employees, eq(taskSiteVisits.employeeId, employees.id))
        .innerJoin(tasks, eq(taskSiteVisits.taskId, tasks.id))
        .orderBy(desc(taskSiteVisits.checkInAt));

      if (dataSourceKey === 'service.technician_performance') {
        await db.select({ id: performanceReviews.id }).from(performanceReviews).limit(1);
        const byTech = new Map<string, { name: string; visits: number; mins: number }>();
        for (const r of visits) {
          const cur = byTech.get(r.v.employeeId) ?? { name: r.empName, visits: 0, mins: 0 };
          cur.visits += 1;
          cur.mins += Number(r.v.siteDurationMinutes ?? 0);
          byTech.set(r.v.employeeId, cur);
        }
        return {
          rows: Array.from(byTech.entries()).map(([id, v]) => ({
            id,
            technicianName: v.name,
            completedTasks: v.visits,
            completedVisits: v.visits,
            avgDurationMins: v.visits > 0 ? Math.round(v.mins / v.visits) : 0,
            _meta: { employeeId: id },
          })),
          summary: [{ label: 'Active Field Technicians', value: String(byTech.size) }],
        };
      }

      return {
        rows: visits.map((r) => ({
          id: r.v.id,
          visitDate: r.v.checkInAt.toISOString().slice(0, 10),
          technicianName: r.empName,
          siteName: r.siteName ?? '—',
          taskTitle: r.taskTitle,
          visitStatus: r.v.checkOutAt ? 'checked_out' : 'on_site',
          durationMinutes: r.v.siteDurationMinutes ?? 0,
          _meta: {
            recordDate: r.v.checkInAt.toISOString().slice(0, 10),
            employeeId: r.v.employeeId,
            customerId: r.customerId,
            siteId: r.siteId,
          },
        })),
        summary: [{ label: 'Site Visits', value: String(visits.length) }],
      };
    }

    if (dataSourceKey === 'service.history') {
      const hist = await db
        .select({
          h: elevatorServiceHistory,
          elevatorCode: elevators.elevatorCode,
          techName: employees.fullName,
        })
        .from(elevatorServiceHistory)
        .innerJoin(elevators, eq(elevatorServiceHistory.elevatorId, elevators.id))
        .leftJoin(employees, eq(elevatorServiceHistory.technicianEmployeeId, employees.id))
        .orderBy(desc(elevatorServiceHistory.serviceDate));

      return {
        rows: hist.map((r) => ({
          id: r.h.id,
          serviceDate: r.h.serviceDate,
          elevatorCode: r.elevatorCode,
          serviceType: r.h.serviceType,
          technicianName: r.techName ?? '—',
          remarks: r.h.summary,
          _meta: { recordDate: r.h.serviceDate, elevatorId: r.h.elevatorId },
        })),
        summary: [{ label: 'Service History Logs', value: String(hist.length) }],
      };
    }

    const taskList = await db
      .select()
      .from(tasks)
      .where(isNull(tasks.deletedAt))
      .orderBy(desc(tasks.dueDate));

    const filtered = taskList.filter((t) => {
      if (dataSourceKey === 'service.preventive_maintenance') {
        return ['amc_service', 'preventive_maintenance', 'routine_inspection'].includes(t.taskType);
      }
      if (dataSourceKey === 'service.breakdown') {
        return ['breakdown', 'emergency_breakdown', 'elevator_repair'].includes(t.taskType) || t.isEmergency;
      }
      return t.taskCategory === 'field_service';
    });

    return {
      rows: filtered.map((t) => ({
        id: t.id,
        serviceDate: t.scheduledVisitDate ?? t.dueDate,
        scheduledDate: t.scheduledVisitDate ?? t.dueDate,
        contractNumber: t.amcContractId ?? '—',
        taskNumber: t.taskNumber,
        title: t.title,
        taskType: t.taskType,
        priority: t.priority,
        siteName: t.siteName ?? '—',
        status: t.status,
        completedAt: t.completedAt ? t.completedAt.toISOString() : '—',
        dueDate: t.dueDate,
        _meta: {
          recordDate: t.scheduledVisitDate ?? t.dueDate,
          customerId: t.customerId,
          siteId: t.siteId,
          status: t.status,
          priority: t.priority,
        },
      })),
      summary: [{ label: 'Service Jobs', value: String(filtered.length) }],
    };
  }

  return null;
}
