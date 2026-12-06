import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '../../../db/index.js';
import {
  attendanceRecords,
  departments,
  designations,
  employeeExits,
  employees,
  leaveBalances,
  leaveRequests,
  leaveTypes,
  payrollItems,
  payrollRuns,
  salaryStructures,
  shifts,
} from '../../../db/schema/index.js';
import { getScopedEmployeeIds, type HrAccessScope } from '../../hr/hr.scope.js';
import type { AdapterRow } from '../report-filter.utils.js';

export interface AdapterOutput {
  rows: AdapterRow[];
  summary: Array<{ label: string; value: string }>;
}

function empFilter(scope: HrAccessScope) {
  const allowedIds = getScopedEmployeeIds(scope);
  return allowedIds && allowedIds.length > 0
    ? inArray(employees.id, allowedIds)
    : allowedIds && allowedIds.length === 0
      ? eq(employees.id, '00000000-0000-0000-0000-000000000000')
      : undefined;
}

export async function runHrWorkforceAdapter(
  dataSourceKey: string,
  scope: HrAccessScope,
): Promise<AdapterOutput | null> {
  const db = getDb();
  const empCond = empFilter(scope);

  // 1. HR Management Reports
  if (dataSourceKey === 'hr.employee_master' || dataSourceKey === 'hr.employee_joining') {
    const rows = await db
      .select({
        emp: employees,
        deptName: departments.name,
        desigName: designations.name,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(designations, eq(employees.designationId, designations.id))
      .where(and(isNull(employees.deletedAt), empCond))
      .orderBy(desc(employees.joiningDate));

    return {
      rows: rows.map((r) => ({
        id: r.emp.id,
        employeeCode: r.emp.employeeCode,
        fullName: r.emp.fullName,
        departmentName: r.deptName ?? 'Unassigned',
        designationName: r.desigName ?? 'Unassigned',
        employmentType: r.emp.employmentType,
        employmentStatus: r.emp.status,
        joiningDate: r.emp.joiningDate,
        probationEndDate: r.emp.probationEndDate ?? '—',
        workLocation: r.emp.workLocation ?? '—',
        _meta: {
          recordDate: r.emp.joiningDate,
          departmentId: r.emp.departmentId,
          employeeId: r.emp.id,
          status: r.emp.status,
        },
      })),
      summary: [
        { label: 'Total Employees', value: String(rows.length) },
        {
          label: 'Active',
          value: String(rows.filter((r) => r.emp.status === 'active').length),
        },
      ],
    };
  }

  if (dataSourceKey === 'hr.employee_exit') {
    const rows = await db
      .select({
        exit: employeeExits,
        emp: employees,
        deptName: departments.name,
      })
      .from(employeeExits)
      .innerJoin(employees, eq(employeeExits.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(empCond)
      .orderBy(desc(employeeExits.resignationDate));

    return {
      rows: rows.map((r) => ({
        id: r.exit.id,
        employeeCode: r.emp.employeeCode,
        employeeName: r.emp.fullName,
        departmentName: r.deptName ?? '—',
        resignationDate: r.exit.resignationDate,
        lastWorkingDay: r.exit.lastWorkingDay,
        status: r.exit.status,
        finalSettlementStatus: r.exit.settlementStatus,
        finalSettlementAmount: scope.canViewMaskedSalaryBank
          ? Number(r.exit.finalSettlementAmount ?? 0)
          : 0,
        _meta: {
          recordDate: r.exit.resignationDate,
          departmentId: r.emp.departmentId,
          employeeId: r.emp.id,
          status: r.exit.status,
          amountValue: Number(r.exit.finalSettlementAmount ?? 0),
        },
      })),
      summary: [
        { label: 'Exit Requests', value: String(rows.length) },
        { label: 'Completed', value: String(rows.filter((r) => r.exit.status === 'completed').length) },
      ],
    };
  }

  if (dataSourceKey === 'hr.department_summary') {
    const deptRows = await db.select().from(departments).orderBy(departments.name);
    const empRows = await db
      .select({
        departmentId: employees.departmentId,
        status: employees.status,
        employmentType: employees.employmentType,
      })
      .from(employees)
      .where(and(isNull(employees.deletedAt), empCond));

    const dataRows: AdapterRow[] = deptRows.map((d) => {
      const list = empRows.filter((e) => e.departmentId === d.id);
      return {
        id: d.id,
        departmentCode: d.code,
        departmentName: d.name,
        totalEmployees: list.length,
        activeCount: list.filter((e) => e.status === 'active').length,
        probationCount: list.filter((e) => e.employmentType === 'probation').length,
        inactiveCount: list.filter((e) => e.status !== 'active').length,
        _meta: { departmentId: d.id, status: d.isActive ? 'active' : 'inactive' },
      };
    });

    return {
      rows: dataRows,
      summary: [{ label: 'Departments', value: String(dataRows.length) }],
    };
  }

  if (dataSourceKey === 'hr.designation_summary') {
    const desigRows = await db
      .select({
        desig: designations,
        deptName: departments.name,
      })
      .from(designations)
      .leftJoin(departments, eq(designations.departmentId, departments.id))
      .orderBy(designations.level);
    const empRows = await db
      .select({ designationId: employees.designationId })
      .from(employees)
      .where(and(isNull(employees.deletedAt), empCond));

    const counts = new Map<string, number>();
    for (const e of empRows) {
      if (e.designationId) counts.set(e.designationId, (counts.get(e.designationId) ?? 0) + 1);
    }

    return {
      rows: desigRows.map((r) => ({
        id: r.desig.id,
        designationCode: r.desig.code,
        designationName: r.desig.name,
        departmentName: r.deptName ?? 'All',
        level: r.desig.level,
        employeeCount: counts.get(r.desig.id) ?? 0,
        _meta: { departmentId: r.desig.departmentId, status: r.desig.isActive ? 'active' : 'inactive' },
      })),
      summary: [{ label: 'Designations', value: String(desigRows.length) }],
    };
  }

  if (dataSourceKey === 'hr.employee_status') {
    const empRows = await db
      .select({
        status: employees.status,
        employmentType: employees.employmentType,
        departmentId: employees.departmentId,
      })
      .from(employees)
      .where(and(isNull(employees.deletedAt), empCond));

    const total = Math.max(1, empRows.length);
    const buckets = new Map<string, { status: string; type: string; count: number }>();
    for (const e of empRows) {
      const key = `${e.status}|${e.employmentType}`;
      const existing = buckets.get(key) ?? {
        status: e.status,
        type: e.employmentType,
        count: 0,
      };
      existing.count += 1;
      buckets.set(key, existing);
    }

    return {
      rows: Array.from(buckets.entries()).map(([k, v]) => ({
        id: k,
        employmentStatus: v.status,
        employmentType: v.type,
        employeeCount: v.count,
        sharePercent: Math.round((v.count / total) * 1000) / 10,
        _meta: { status: v.status },
      })),
      summary: [{ label: 'Total Workforce', value: String(empRows.length) }],
    };
  }

  // 2. Attendance Reports
  if (dataSourceKey.startsWith('attendance.')) {
    const rows = await db
      .select({
        att: attendanceRecords,
        emp: employees,
        deptName: departments.name,
        shiftName: shifts.name,
      })
      .from(attendanceRecords)
      .innerJoin(employees, eq(attendanceRecords.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(shifts, eq(attendanceRecords.shiftId, shifts.id))
      .where(empCond)
      .orderBy(desc(attendanceRecords.attendanceDate));

    if (
      dataSourceKey === 'attendance.daily' ||
      dataSourceKey === 'attendance.late' ||
      dataSourceKey === 'attendance.early_exit' ||
      dataSourceKey === 'attendance.absenteeism' ||
      dataSourceKey === 'attendance.overtime'
    ) {
      const filtered = rows.filter((r) => {
        if (dataSourceKey === 'attendance.late') return r.att.lateMinutes > 0 || r.att.status === 'late';
        if (dataSourceKey === 'attendance.early_exit') return r.att.earlyDepartureMinutes > 0;
        if (dataSourceKey === 'attendance.absenteeism') return r.att.status === 'absent';
        if (dataSourceKey === 'attendance.overtime') return r.att.overtimeMinutes > 0;
        return true;
      });

      return {
        rows: filtered.map((r) => ({
          id: r.att.id,
          attendanceDate: r.att.attendanceDate,
          employeeCode: r.emp.employeeCode,
          employeeName: r.emp.fullName,
          departmentName: r.deptName ?? '—',
          shiftName: r.shiftName ?? 'General',
          status: r.att.status,
          workMinutes: r.att.workMinutes ?? 0,
          lateMinutes: r.att.lateMinutes,
          earlyExitMinutes: r.att.earlyDepartureMinutes,
          overtimeMinutes: r.att.overtimeMinutes,
          overtimeApproved: r.att.overtimeApproved,
          checkInAt: r.att.checkInAt ? r.att.checkInAt.toISOString() : '—',
          checkOutAt: r.att.checkOutAt ? r.att.checkOutAt.toISOString() : '—',
          notes: r.att.notes ?? '—',
          _meta: {
            recordDate: r.att.attendanceDate,
            departmentId: r.emp.departmentId,
            employeeId: r.emp.id,
            status: r.att.status,
          },
        })),
        summary: [{ label: 'Matching Records', value: String(filtered.length) }],
      };
    }

    // Monthly / Employee Summary aggregation
    const byEmp = new Map<
      string,
      {
        empId: string;
        code: string;
        name: string;
        deptId: string | null;
        deptName: string;
        present: number;
        absent: number;
        half: number;
        late: number;
        leave: number;
        otMins: number;
        total: number;
      }
    >();
    for (const r of rows) {
      const cur = byEmp.get(r.emp.id) ?? {
        empId: r.emp.id,
        code: r.emp.employeeCode,
        name: r.emp.fullName,
        deptId: r.emp.departmentId,
        deptName: r.deptName ?? '—',
        present: 0,
        absent: 0,
        half: 0,
        late: 0,
        leave: 0,
        otMins: 0,
        total: 0,
      };
      cur.total += 1;
      cur.otMins += r.att.overtimeMinutes;
      if (r.att.status === 'present' || r.att.status === 'wfh') cur.present += 1;
      else if (r.att.status === 'absent') cur.absent += 1;
      else if (r.att.status === 'half_day') cur.half += 1;
      else if (r.att.status === 'late') cur.late += 1;
      else if (r.att.status === 'on_leave') cur.leave += 1;
      byEmp.set(r.emp.id, cur);
    }

    const summaryRows: AdapterRow[] = Array.from(byEmp.values()).map((c) => ({
      id: c.empId,
      employeeCode: c.code,
      employeeName: c.name,
      departmentName: c.deptName,
      presentDays: c.present,
      absentDays: c.absent,
      halfDays: c.half,
      lateDays: c.late,
      leaveDays: c.leave,
      totalLogs: c.total,
      attendanceRate:
        c.total > 0
          ? Math.round(((c.present + c.late + c.half * 0.5) / c.total) * 1000) / 10
          : 0,
      totalOvertimeMinutes: c.otMins,
      _meta: { departmentId: c.deptId, employeeId: c.empId },
    }));

    return {
      rows: summaryRows,
      summary: [{ label: 'Employees Tracked', value: String(summaryRows.length) }],
    };
  }

  // 3. Leave Management Reports
  if (dataSourceKey === 'leave.balance') {
    const rows = await db
      .select({
        bal: leaveBalances,
        emp: employees,
        deptName: departments.name,
        ltName: leaveTypes.name,
      })
      .from(leaveBalances)
      .innerJoin(employees, eq(leaveBalances.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(leaveTypes, eq(leaveBalances.leaveTypeId, leaveTypes.id))
      .where(empCond);

    return {
      rows: rows.map((r) => ({
        id: r.bal.id,
        employeeCode: r.emp.employeeCode,
        employeeName: r.emp.fullName,
        departmentName: r.deptName ?? '—',
        leaveTypeName: r.ltName,
        allocatedDays: Number(r.bal.allocatedDays),
        usedDays: Number(r.bal.usedDays),
        remainingDays: Math.max(0, Number(r.bal.allocatedDays) - Number(r.bal.usedDays)),
        _meta: { departmentId: r.emp.departmentId, employeeId: r.emp.id },
      })),
      summary: [{ label: 'Leave Balance Entries', value: String(rows.length) }],
    };
  }

  if (dataSourceKey.startsWith('leave.')) {
    const rows = await db
      .select({
        req: leaveRequests,
        emp: employees,
        deptName: departments.name,
        ltName: leaveTypes.name,
      })
      .from(leaveRequests)
      .innerJoin(employees, eq(leaveRequests.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
      .where(empCond)
      .orderBy(desc(leaveRequests.startDate));

    if (dataSourceKey === 'leave.pending') {
      const pending = rows.filter((r) => r.req.status === 'pending');
      return {
        rows: pending.map((r) => ({
          id: r.req.id,
          employeeCode: r.emp.employeeCode,
          employeeName: r.emp.fullName,
          departmentName: r.deptName ?? '—',
          leaveTypeName: r.ltName,
          startDate: r.req.startDate,
          daysCount: Number(r.req.totalDays),
          reason: r.req.reason,
          _meta: {
            recordDate: r.req.startDate,
            departmentId: r.emp.departmentId,
            employeeId: r.emp.id,
            status: r.req.status,
          },
        })),
        summary: [{ label: 'Pending Approvals', value: String(pending.length) }],
      };
    }

    if (dataSourceKey === 'leave.department') {
      const byDept = new Map<
        string,
        { deptName: string; requests: number; approvedDays: number; pending: number }
      >();
      for (const r of rows) {
        const key = r.emp.departmentId ?? 'unassigned';
        const cur = byDept.get(key) ?? {
          deptName: r.deptName ?? 'Unassigned',
          requests: 0,
          approvedDays: 0,
          pending: 0,
        };
        cur.requests += 1;
        if (r.req.status === 'approved') cur.approvedDays += Number(r.req.totalDays);
        if (r.req.status === 'pending') cur.pending += 1;
        byDept.set(key, cur);
      }
      return {
        rows: Array.from(byDept.entries()).map(([id, v]) => ({
          id,
          departmentName: v.deptName,
          totalRequests: v.requests,
          approvedDays: v.approvedDays,
          pendingRequests: v.pending,
          _meta: { departmentId: id === 'unassigned' ? null : id },
        })),
        summary: [{ label: 'Departments', value: String(byDept.size) }],
      };
    }

    if (dataSourceKey === 'leave.monthly') {
      const byMonth = new Map<string, { total: number; days: number; approved: number }>();
      for (const r of rows) {
        const m = r.req.startDate.slice(0, 7);
        const cur = byMonth.get(m) ?? { total: 0, days: 0, approved: 0 };
        cur.total += 1;
        cur.days += Number(r.req.totalDays);
        if (r.req.status === 'approved') cur.approved += 1;
        byMonth.set(m, cur);
      }
      return {
        rows: Array.from(byMonth.entries()).map(([month, v]) => ({
          id: month,
          month,
          totalRequests: v.total,
          totalDays: v.days,
          approvedRequests: v.approved,
          _meta: { recordDate: `${month}-01` },
        })),
        summary: [{ label: 'Months', value: String(byMonth.size) }],
      };
    }

    return {
      rows: rows.map((r) => ({
        id: r.req.id,
        employeeCode: r.emp.employeeCode,
        employeeName: r.emp.fullName,
        leaveTypeName: r.ltName,
        startDate: r.req.startDate,
        endDate: r.req.endDate,
        daysCount: Number(r.req.totalDays),
        status: r.req.status,
        _meta: {
          recordDate: r.req.startDate,
          departmentId: r.emp.departmentId,
          employeeId: r.emp.id,
          status: r.req.status,
        },
      })),
      summary: [{ label: 'Total Leave Applications', value: String(rows.length) }],
    };
  }

  // 4. Payroll Reports
  if (dataSourceKey === 'payroll.structures') {
    const rows = await db
      .select({
        ss: salaryStructures,
        emp: employees,
        deptName: departments.name,
      })
      .from(salaryStructures)
      .innerJoin(employees, eq(salaryStructures.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(and(eq(salaryStructures.isActive, true), empCond));

    return {
      rows: rows.map((r) => {
        const gross = Number(r.ss.basicPay) + Number(r.ss.hra) + Number(r.ss.allowances);
        const net =
          gross -
          Number(r.ss.pfDeduction) -
          Number(r.ss.esiDeduction) -
          Number(r.ss.professionalTax);
        return {
          id: r.ss.id,
          employeeCode: r.emp.employeeCode,
          employeeName: r.emp.fullName,
          departmentName: r.deptName ?? '—',
          basicPay: scope.canViewMaskedSalaryBank ? Number(r.ss.basicPay) : 0,
          hra: scope.canViewMaskedSalaryBank ? Number(r.ss.hra) : 0,
          grossPay: scope.canViewMaskedSalaryBank ? gross : 0,
          netPay: scope.canViewMaskedSalaryBank ? net : 0,
          _meta: {
            recordDate: r.ss.effectiveFrom,
            departmentId: r.emp.departmentId,
            employeeId: r.emp.id,
            amountValue: net,
          },
        };
      }),
      summary: [{ label: 'Active Salary Structures', value: String(rows.length) }],
    };
  }

  if (dataSourceKey === 'payroll.payments') {
    const runs = await db.select().from(payrollRuns).orderBy(desc(payrollRuns.payrollMonth));
    return {
      rows: runs.map((r) => ({
        id: r.id,
        runNumber: r.runNumber,
        payrollMonth: r.payrollMonth,
        status: r.status,
        employeeCount: r.totalEmployees,
        totalNetPay: scope.canViewMaskedSalaryBank ? Number(r.totalNetPay) : 0,
        paidAt: r.approvedAt ? r.approvedAt.toISOString() : '—',
        _meta: {
          recordDate: `${r.payrollMonth}-01`,
          status: r.status,
          amountValue: Number(r.totalNetPay),
        },
      })),
      summary: [{ label: 'Payroll Runs', value: String(runs.length) }],
    };
  }

  if (dataSourceKey.startsWith('payroll.')) {
    const runAlias = alias(payrollRuns, 'prun');
    const items = await db
      .select({
        item: payrollItems,
        run: runAlias,
        emp: employees,
        deptName: departments.name,
      })
      .from(payrollItems)
      .innerJoin(runAlias, eq(payrollItems.payrollRunId, runAlias.id))
      .innerJoin(employees, eq(payrollItems.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(empCond)
      .orderBy(desc(runAlias.payrollMonth));

    const visibleItems = scope.isPayrollAdmin
      ? items
      : items.filter((r) => r.run.status !== 'draft');

    if (dataSourceKey === 'payroll.department_summary') {
      const byDept = new Map<
        string,
        { deptName: string; count: number; gross: number; ded: number; net: number }
      >();
      for (const r of visibleItems) {
        const k = r.emp.departmentId ?? 'unassigned';
        const cur = byDept.get(k) ?? {
          deptName: r.deptName ?? 'Unassigned',
          count: 0,
          gross: 0,
          ded: 0,
          net: 0,
        };
        const itemDed =
          Number(r.item.statutoryDeductions) +
          Number(r.item.tdsDeduction) +
          Number(r.item.advanceDeduction) +
          Number(r.item.loanEmiDeduction);
        cur.count += 1;
        cur.gross += Number(r.item.grossPay);
        cur.ded += itemDed;
        cur.net += Number(r.item.netPay);
        byDept.set(k, cur);
      }
      return {
        rows: Array.from(byDept.entries()).map(([id, v]) => ({
          id,
          departmentName: v.deptName,
          employeeCount: v.count,
          totalGross: Math.round(v.gross * 100) / 100,
          totalDeductions: Math.round(v.ded * 100) / 100,
          totalNet: Math.round(v.net * 100) / 100,
          _meta: { departmentId: id === 'unassigned' ? null : id, amountValue: v.net },
        })),
        summary: [{ label: 'Departments', value: String(byDept.size) }],
      };
    }

    return {
      rows: visibleItems.map((r) => {
        const bd = (r.item.calculationBreakdown ?? {}) as Record<string, unknown>;
        const pfAmt = Number(bd.pfEmployee ?? bd.pfDeduction ?? 0);
        const esiAmt = Number(bd.esiEmployee ?? bd.esiDeduction ?? 0);
        const ptAmt = Number(bd.professionalTax ?? 0);
        const itemDed =
          Number(r.item.statutoryDeductions) +
          Number(r.item.tdsDeduction) +
          Number(r.item.advanceDeduction) +
          Number(r.item.loanEmiDeduction);
        return {
          id: r.item.id,
          payslipNumber: r.item.payslipNumber,
          payrollMonth: r.run.payrollMonth,
          runStatus: r.run.status,
          employeeCode: r.emp.employeeCode,
          employeeName: r.emp.fullName,
          departmentName: r.deptName ?? '—',
          payableDays: Number(r.item.payableDays),
          earnedGrossPay: Number(r.item.grossPay),
          totalDeductions: itemDed,
          netPayable: Number(r.item.netPay),
          pfAmount: Number.isFinite(pfAmt) ? pfAmt : 0,
          esiAmount: Number.isFinite(esiAmt) ? esiAmt : 0,
          ptAmount: Number.isFinite(ptAmt) ? ptAmt : 0,
          advanceRecovery: Number(r.item.advanceDeduction) + Number(r.item.loanEmiDeduction),
          _meta: {
            recordDate: `${r.run.payrollMonth}-01`,
            departmentId: r.emp.departmentId,
            employeeId: r.emp.id,
            status: r.run.status,
            amountValue: Number(r.item.netPay),
          },
        };
      }),
      summary: [{ label: 'Payslip Records', value: String(visibleItems.length) }],
    };
  }

  return null;
}
