import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { ReportDataset, ReportDomain } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  attendanceRecords,
  commercialDocuments,
  customers,
  departments,
  employees,
  itemCategories,
  items,
  leads,
  payrollRuns,
  purchaseOrders,
  stockBalances,
  suppliers,
  tasks,
} from '../../db/schema/index.js';
import { financeRepository } from '../finance/finance.repository.js';

export const reportsRepository = {
  async generate(domain: ReportDomain): Promise<ReportDataset> {
    const db = getDb();

    switch (domain) {
      case 'hr': {
        const rows = await db
          .select({
            employeeCode: employees.employeeCode,
            fullName: employees.fullName,
            department: departments.name,
            employmentType: employees.employmentType,
            status: employees.status,
            joiningDate: employees.joiningDate,
          })
          .from(employees)
          .innerJoin(departments, eq(employees.departmentId, departments.id))
          .where(isNull(employees.deletedAt))
          .orderBy(employees.employeeCode);

        return {
          domain,
          title: 'HR Directory Report',
          description: 'Active and historical workforce headcount by department and employment type.',
          columns: [
            { key: 'employeeCode', header: 'Code' },
            { key: 'fullName', header: 'Employee Name' },
            { key: 'department', header: 'Department' },
            { key: 'employmentType', header: 'Type' },
            { key: 'status', header: 'Status' },
            { key: 'joiningDate', header: 'Joined' },
          ],
          rows,
          summary: [{ label: 'Total Employees', value: String(rows.length) }],
        };
      }

      case 'attendance': {
        const rows = await db
          .select({
            attendanceDate: attendanceRecords.attendanceDate,
            employeeCode: employees.employeeCode,
            fullName: employees.fullName,
            status: attendanceRecords.status,
            workMinutes: sql<number>`COALESCE(${attendanceRecords.workMinutes}, 0)::int`,
          })
          .from(attendanceRecords)
          .innerJoin(employees, eq(attendanceRecords.employeeId, employees.id))
          .orderBy(desc(attendanceRecords.attendanceDate))
          .limit(200);

        return {
          domain,
          title: 'Attendance Report',
          description: 'Daily shift attendance logs and recorded work minutes.',
          columns: [
            { key: 'attendanceDate', header: 'Date' },
            { key: 'employeeCode', header: 'Code' },
            { key: 'fullName', header: 'Employee' },
            { key: 'status', header: 'Status' },
            { key: 'workMinutes', header: 'Work Minutes' },
          ],
          rows,
          summary: [{ label: 'Attendance Entries', value: String(rows.length) }],
        };
      }

      case 'payroll': {
        const rows = await db
          .select({
            runNumber: payrollRuns.runNumber,
            payrollMonth: payrollRuns.payrollMonth,
            totalEmployees: payrollRuns.totalEmployees,
            totalGross: payrollRuns.totalGross,
            totalDeductions: payrollRuns.totalDeductions,
            totalNetPay: payrollRuns.totalNetPay,
            status: payrollRuns.status,
          })
          .from(payrollRuns)
          .orderBy(desc(payrollRuns.payrollMonth));

        const totalDisbursed = rows.reduce((acc, r) => acc + Number(r.totalNetPay), 0);
        return {
          domain,
          title: 'Payroll Report',
          description: 'Monthly salary run totals including gross earnings, statutory/loan deductions, and net disbursals.',
          columns: [
            { key: 'runNumber', header: 'Run #' },
            { key: 'payrollMonth', header: 'Month' },
            { key: 'totalEmployees', header: 'Employees' },
            { key: 'totalGross', header: 'Gross (INR)' },
            { key: 'totalDeductions', header: 'Deductions (INR)' },
            { key: 'totalNetPay', header: 'Net Pay (INR)' },
            { key: 'status', header: 'Status' },
          ],
          rows,
          summary: [
            { label: 'Payroll Runs', value: String(rows.length) },
            { label: 'Total Net Disbursed', value: `INR ${totalDisbursed.toLocaleString('en-IN')}` },
          ],
        };
      }

      case 'tasks': {
        const rows = await db
          .select({
            taskNumber: tasks.taskNumber,
            title: tasks.title,
            priority: tasks.priority,
            status: tasks.status,
            dueDate: sql<string>`COALESCE(${tasks.dueDate}::text, '-')`,
          })
          .from(tasks)
          .where(isNull(tasks.deletedAt))
          .orderBy(desc(tasks.createdAt))
          .limit(200);

        return {
          domain,
          title: 'Task Operations Report',
          description: 'Elevator installation, preventive visit, and breakdown repair task status report.',
          columns: [
            { key: 'taskNumber', header: 'Task #' },
            { key: 'title', header: 'Title' },
            { key: 'priority', header: 'Priority' },
            { key: 'status', header: 'Status' },
            { key: 'dueDate', header: 'Due Date' },
          ],
          rows,
          summary: [{ label: 'Total Tasks', value: String(rows.length) }],
        };
      }

      case 'crm': {
        const rows = await db
          .select({
            leadNumber: leads.leadNumber,
            contactName: leads.contactName,
            companyName: sql<string>`COALESCE(${leads.companyName}, '-')`,
            stage: leads.stage,
            estimatedValue: leads.estimatedValue,
          })
          .from(leads)
          .where(isNull(leads.deletedAt))
          .orderBy(desc(leads.createdAt))
          .limit(200);

        const pipelineValue = rows.reduce((acc, r) => acc + Number(r.estimatedValue), 0);
        return {
          domain,
          title: 'CRM Pipeline Report',
          description: 'Lead acquisition stages and estimated contract pipeline value.',
          columns: [
            { key: 'leadNumber', header: 'Lead #' },
            { key: 'contactName', header: 'Contact' },
            { key: 'companyName', header: 'Company' },
            { key: 'stage', header: 'Stage' },
            { key: 'estimatedValue', header: 'Estimated Value (INR)' },
          ],
          rows,
          summary: [
            { label: 'Leads', value: String(rows.length) },
            { label: 'Pipeline Value', value: `INR ${pipelineValue.toLocaleString('en-IN')}` },
          ],
        };
      }

      case 'sales': {
        const rows = await db
          .select({
            documentNumber: commercialDocuments.documentNumber,
            documentType: commercialDocuments.documentType,
            customerName: customers.companyName,
            issueDate: commercialDocuments.issueDate,
            totalAmount: commercialDocuments.totalAmount,
            paidAmount: commercialDocuments.paidAmount,
            status: commercialDocuments.status,
          })
          .from(commercialDocuments)
          .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
          .where(isNull(commercialDocuments.deletedAt))
          .orderBy(desc(commercialDocuments.issueDate))
          .limit(200);

        return {
          domain,
          title: 'Sales & Commercial Documents Report',
          description: 'Estimates, contracts, invoices, and payment realization summary.',
          columns: [
            { key: 'documentNumber', header: 'Document #' },
            { key: 'documentType', header: 'Type' },
            { key: 'customerName', header: 'Customer' },
            { key: 'issueDate', header: 'Issue Date' },
            { key: 'totalAmount', header: 'Total (INR)' },
            { key: 'paidAmount', header: 'Paid (INR)' },
            { key: 'status', header: 'Status' },
          ],
          rows,
          summary: [{ label: 'Documents', value: String(rows.length) }],
        };
      }

      case 'amc': {
        const rows = await db
          .select({
            contractNumber: amcContracts.contractNumber,
            customerName: customers.companyName,
            startDate: amcContracts.startDate,
            endDate: amcContracts.endDate,
            contractValue: amcContracts.contractValue,
            status: amcContracts.status,
          })
          .from(amcContracts)
          .innerJoin(customers, eq(amcContracts.customerId, customers.id))
          .where(isNull(amcContracts.deletedAt))
          .orderBy(desc(amcContracts.endDate));

        return {
          domain,
          title: 'AMC Contracts Report',
          description: 'Active, expiring, and expired Annual Maintenance Contract portfolio.',
          columns: [
            { key: 'contractNumber', header: 'AMC #' },
            { key: 'customerName', header: 'Customer' },
            { key: 'startDate', header: 'Start' },
            { key: 'endDate', header: 'End' },
            { key: 'contractValue', header: 'Contract Value' },
            { key: 'status', header: 'Status' },
          ],
          rows,
          summary: [{ label: 'AMC Contracts', value: String(rows.length) }],
        };
      }

      case 'inventory': {
        const itemRows = await db
          .select({
            id: items.id,
            sku: items.sku,
            name: items.name,
            category: itemCategories.name,
            reorderLevel: items.reorderLevel,
            unitCost: items.unitCost,
          })
          .from(items)
          .innerJoin(itemCategories, eq(items.categoryId, itemCategories.id))
          .where(and(isNull(items.deletedAt), eq(items.isActive, true)));

        const balRows = await db
          .select({
            itemId: stockBalances.itemId,
            qty: sql<string>`COALESCE(SUM(${stockBalances.quantityOnHand}), 0)::text`,
          })
          .from(stockBalances)
          .groupBy(stockBalances.itemId);
        const balMap = new Map(balRows.map((b) => [b.itemId, Number(b.qty)]));

        const rows = itemRows.map((i) => {
          const onHand = balMap.get(i.id) ?? 0;
          return {
            sku: i.sku,
            name: i.name,
            category: i.category,
            onHand,
            reorderLevel: i.reorderLevel,
            valuation: (onHand * Number(i.unitCost)).toFixed(2),
          };
        });

        return {
          domain,
          title: 'Inventory Valuation & Stock Report',
          description: 'Current on-hand quantities, reorder thresholds, and stock valuation across warehouses.',
          columns: [
            { key: 'sku', header: 'SKU' },
            { key: 'name', header: 'Item Name' },
            { key: 'category', header: 'Category' },
            { key: 'onHand', header: 'On Hand' },
            { key: 'reorderLevel', header: 'Reorder Level' },
            { key: 'valuation', header: 'Valuation (INR)' },
          ],
          rows,
          summary: [{ label: 'Active SKUs', value: String(rows.length) }],
        };
      }

      case 'purchases': {
        const rows = await db
          .select({
            poNumber: purchaseOrders.poNumber,
            supplierName: suppliers.name,
            orderDate: purchaseOrders.orderDate,
            totalAmount: purchaseOrders.totalAmount,
            status: purchaseOrders.status,
          })
          .from(purchaseOrders)
          .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
          .where(isNull(purchaseOrders.deletedAt))
          .orderBy(desc(purchaseOrders.orderDate));

        return {
          domain,
          title: 'Procurement & Purchase Orders Report',
          description: 'Supplier procurement history, fulfillment status, and spend totals.',
          columns: [
            { key: 'poNumber', header: 'PO #' },
            { key: 'supplierName', header: 'Supplier' },
            { key: 'orderDate', header: 'Order Date' },
            { key: 'totalAmount', header: 'Total (INR)' },
            { key: 'status', header: 'Status' },
          ],
          rows,
          summary: [{ label: 'Purchase Orders', value: String(rows.length) }],
        };
      }

      case 'finance': {
        const outstanding = await financeRepository.listOutstanding();
        const rows = outstanding.map((o) => ({
          kind: o.kind.toUpperCase(),
          documentNumber: o.documentNumber,
          partyName: o.partyName,
          dueDate: o.dueDate,
          totalAmount: o.totalAmount,
          balanceDue: o.balanceDue,
          status: o.status,
        }));

        const rec = outstanding
          .filter((o) => o.kind === 'receivable')
          .reduce((a, b) => a + b.balanceDue, 0);
        const pay = outstanding
          .filter((o) => o.kind === 'payable')
          .reduce((a, b) => a + b.balanceDue, 0);

        return {
          domain,
          title: 'Finance Receivables & Payables Report',
          description: 'Outstanding customer receivables and supplier payables exposure.',
          columns: [
            { key: 'kind', header: 'Kind' },
            { key: 'documentNumber', header: 'Invoice #' },
            { key: 'partyName', header: 'Party' },
            { key: 'dueDate', header: 'Due Date' },
            { key: 'totalAmount', header: 'Total (INR)' },
            { key: 'balanceDue', header: 'Balance Due (INR)' },
            { key: 'status', header: 'Status' },
          ],
          rows,
          summary: [
            { label: 'Total Receivables', value: `INR ${rec.toLocaleString('en-IN')}` },
            { label: 'Total Payables', value: `INR ${pay.toLocaleString('en-IN')}` },
          ],
        };
      }
    }
  },
};
