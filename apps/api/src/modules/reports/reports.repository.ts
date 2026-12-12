import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { ReportDataset, ReportDomain } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  attendanceRecords,
  commercialDocuments,
  crmAmcOpportunities,
  crmEnquiries,
  crmOpportunities,
  customers,
  departments,
  dmsCategories,
  dmsDocuments,
  employeeAssetAllocations,
  employeeDocuments,
  employeeExits,
  employeeOnboardings,
  employees,
  leadFollowUps,
  leadSources,
  leaveBalances,
  itemCategories,
  items,
  leads,
  leaveTypes,
  payrollRuns,
  purchaseOrders,
  recruitmentCandidates,
  recruitmentJobs,
  stockBalances,
  suppliers,
  tasks,
  trainingPrograms,
  warehouses,
} from '../../db/schema/index.js';
import { financeRepository } from '../finance/finance.repository.js';

export interface LegacyReportScope {
  /** Employees whose rows may be shown in HR and attendance reports; null means everyone. */
  employeeIds?: string[] | null;
  includeConfidentialDocuments?: boolean;
}

export const reportsRepository = {
  async generate(
    domain: ReportDomain,
    subType?: string,
    scope: LegacyReportScope = {},
  ): Promise<ReportDataset> {
    const db = getDb();
    const inEmployeeScope = scope.employeeIds ? inArray(employees.id, scope.employeeIds) : undefined;

    switch (domain) {
      case 'hr': {
        if (subType === 'leave_balances') {
          const rows = await db
            .select({
              employeeCode: employees.employeeCode,
              employeeName: employees.fullName,
              leaveType: leaveTypes.name,
              year: leaveBalances.year,
              allocatedDays: leaveBalances.allocatedDays,
              usedDays: leaveBalances.usedDays,
            })
            .from(leaveBalances)
            .innerJoin(employees, eq(leaveBalances.employeeId, employees.id))
            .innerJoin(leaveTypes, eq(leaveBalances.leaveTypeId, leaveTypes.id))
            .where(and(isNull(employees.deletedAt), inEmployeeScope))
            .orderBy(employees.employeeCode);

          const mapped = rows.map((r) => ({
            ...r,
            remainingDays: Math.max(0, Number(r.allocatedDays) - Number(r.usedDays)).toFixed(1),
          }));

          return {
            domain,
            title: 'HR Leave Balance Ledger Report',
            description: 'Employee leave quotas, utilized days, and remaining annual balances.',
            columns: [
              { key: 'employeeCode', header: 'Emp Code' },
              { key: 'employeeName', header: 'Employee' },
              { key: 'leaveType', header: 'Leave Type' },
              { key: 'year', header: 'Year' },
              { key: 'allocatedDays', header: 'Allocated' },
              { key: 'usedDays', header: 'Used' },
              { key: 'remainingDays', header: 'Remaining' },
            ],
            rows: mapped,
            summary: [{ label: 'Ledger Rows', value: String(mapped.length) }],
          };
        }

        if (subType === 'document_expiry') {
          const rows = await db
            .select({
              employeeCode: employees.employeeCode,
              employeeName: employees.fullName,
              documentType: employeeDocuments.documentType,
              title: employeeDocuments.title,
              expiryDate: employeeDocuments.expiryDate,
              verificationStatus: employeeDocuments.verificationStatus,
            })
            .from(employeeDocuments)
            .innerJoin(employees, eq(employeeDocuments.employeeId, employees.id))
            .where(
              and(isNull(employees.deletedAt), isNull(employeeDocuments.deletedAt), inEmployeeScope),
            )
            .orderBy(employeeDocuments.expiryDate);

          return {
            domain,
            title: 'Employee Document Compliance & Expiry Report',
            description: 'Verification status and upcoming expiry schedule for employee documents.',
            columns: [
              { key: 'employeeCode', header: 'Emp Code' },
              { key: 'employeeName', header: 'Employee' },
              { key: 'documentType', header: 'Type' },
              { key: 'title', header: 'Title' },
              { key: 'expiryDate', header: 'Expiry Date' },
              { key: 'verificationStatus', header: 'Verification' },
            ],
            rows: rows.map((r) => ({ ...r, expiryDate: r.expiryDate ?? 'N/A' })),
            summary: [{ label: 'Documents', value: String(rows.length) }],
          };
        }

        if (subType === 'recruitment') {
          const rows = await db
            .select({
              jobCode: recruitmentJobs.jobCode,
              jobTitle: recruitmentJobs.title,
              candidateName: recruitmentCandidates.candidateName,
              appliedDate: recruitmentCandidates.appliedDate,
              stage: recruitmentCandidates.stage,
            })
            .from(recruitmentCandidates)
            .innerJoin(recruitmentJobs, eq(recruitmentCandidates.jobId, recruitmentJobs.id))
            .orderBy(desc(recruitmentCandidates.appliedDate));

          return {
            domain,
            title: 'Recruitment Hiring Pipeline Report',
            description: 'Job openings and candidate stage conversion tracking.',
            columns: [
              { key: 'jobCode', header: 'Job #' },
              { key: 'jobTitle', header: 'Role' },
              { key: 'candidateName', header: 'Candidate' },
              { key: 'appliedDate', header: 'Applied' },
              { key: 'stage', header: 'Stage' },
            ],
            rows,
            summary: [{ label: 'Candidates', value: String(rows.length) }],
          };
        }

        if (subType === 'exits') {
          const rows = await db
            .select({
              employeeCode: employees.employeeCode,
              employeeName: employees.fullName,
              resignationDate: employeeExits.resignationDate,
              lastWorkingDay: employeeExits.lastWorkingDay,
              status: employeeExits.status,
              settlementStatus: employeeExits.settlementStatus,
              finalSettlementAmount: employeeExits.finalSettlementAmount,
            })
            .from(employeeExits)
            .innerJoin(employees, eq(employeeExits.employeeId, employees.id))
            .where(inEmployeeScope)
            .orderBy(desc(employeeExits.resignationDate));

          return {
            domain,
            title: 'Employee Attrition & Exit Settlement Report',
            description: 'Resignations, notice periods, clearance, and F&F settlement totals.',
            columns: [
              { key: 'employeeCode', header: 'Emp Code' },
              { key: 'employeeName', header: 'Employee' },
              { key: 'resignationDate', header: 'Resigned' },
              { key: 'lastWorkingDay', header: 'LWD' },
              { key: 'status', header: 'Status' },
              { key: 'settlementStatus', header: 'F&F Status' },
              { key: 'finalSettlementAmount', header: 'F&F Amount' },
            ],
            rows,
            summary: [{ label: 'Exit Cases', value: String(rows.length) }],
          };
        }

        if (subType === 'training') {
          const rows = await db
            .select({
              code: trainingPrograms.code,
              title: trainingPrograms.title,
              trainerName: trainingPrograms.trainerName,
              scheduledDate: trainingPrograms.scheduledDate,
              durationHours: trainingPrograms.durationHours,
              status: trainingPrograms.status,
            })
            .from(trainingPrograms)
            .orderBy(desc(trainingPrograms.scheduledDate));

          return {
            domain,
            title: 'Training Programs & Certifications Report',
            description: 'Safety, technical, and compliance training calendar and completion status.',
            columns: [
              { key: 'code', header: 'Code' },
              { key: 'title', header: 'Program' },
              { key: 'trainerName', header: 'Trainer' },
              { key: 'scheduledDate', header: 'Scheduled' },
              { key: 'durationHours', header: 'Hours' },
              { key: 'status', header: 'Status' },
            ],
            rows,
            summary: [{ label: 'Programs', value: String(rows.length) }],
          };
        }

        if (subType === 'assets') {
          const rows = await db
            .select({
              allocationNumber: employeeAssetAllocations.allocationNumber,
              employeeCode: employees.employeeCode,
              employeeName: employees.fullName,
              itemName: items.name,
              warehouseName: warehouses.name,
              category: employeeAssetAllocations.category,
              allocatedDate: employeeAssetAllocations.allocatedDate,
              status: employeeAssetAllocations.status,
            })
            .from(employeeAssetAllocations)
            .innerJoin(employees, eq(employeeAssetAllocations.employeeId, employees.id))
            .innerJoin(items, eq(employeeAssetAllocations.itemId, items.id))
            .innerJoin(warehouses, eq(employeeAssetAllocations.warehouseId, warehouses.id))
            .where(inEmployeeScope)
            .orderBy(desc(employeeAssetAllocations.allocatedDate));

          return {
            domain,
            title: 'Employee Asset & Tool Allocation Report',
            description: 'Issued company tools, safety kits, and uniforms tracked from warehouse stock.',
            columns: [
              { key: 'allocationNumber', header: 'Alloc #' },
              { key: 'employeeCode', header: 'Emp Code' },
              { key: 'employeeName', header: 'Employee' },
              { key: 'itemName', header: 'Asset' },
              { key: 'category', header: 'Category' },
              { key: 'allocatedDate', header: 'Issued' },
              { key: 'status', header: 'Status' },
            ],
            rows,
            summary: [{ label: 'Allocations', value: String(rows.length) }],
          };
        }

        if (subType === 'onboarding') {
          const rows = await db
            .select({
              employeeCode: employees.employeeCode,
              employeeName: employees.fullName,
              joiningDate: employees.joiningDate,
              status: employeeOnboardings.status,
            })
            .from(employeeOnboardings)
            .innerJoin(employees, eq(employeeOnboardings.employeeId, employees.id))
            .where(inEmployeeScope)
            .orderBy(desc(employeeOnboardings.startedAt));

          return {
            domain,
            title: 'Employee Onboarding Progress Report',
            description: 'New joiner onboarding workflow completion tracking.',
            columns: [
              { key: 'employeeCode', header: 'Emp Code' },
              { key: 'employeeName', header: 'Employee' },
              { key: 'joiningDate', header: 'Joining Date' },
              { key: 'status', header: 'Onboarding Status' },
            ],
            rows,
            summary: [{ label: 'Onboardings', value: String(rows.length) }],
          };
        }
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
          .where(and(isNull(employees.deletedAt), inEmployeeScope))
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
          .where(inEmployeeScope)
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
        if (subType === 'enquiries') {
          const rows = await db
            .select({
              enquiryNumber: crmEnquiries.enquiryNumber,
              enquiryDate: crmEnquiries.enquiryDate,
              contactPerson: crmEnquiries.contactPerson,
              enquiryType: crmEnquiries.enquiryType,
              stage: crmEnquiries.stage,
              budget: crmEnquiries.budget,
              assignedTo: sql<string>`COALESCE(${employees.fullName}, 'Unassigned')`,
            })
            .from(crmEnquiries)
            .leftJoin(employees, eq(crmEnquiries.assignedEmployeeId, employees.id))
            .where(isNull(crmEnquiries.deletedAt))
            .orderBy(desc(crmEnquiries.enquiryDate))
            .limit(200);

          const totalBudget = rows.reduce((acc, r) => acc + Number(r.budget), 0);
          return {
            domain,
            title: 'CRM Enquiries Report',
            description: 'Enquiry intake, technical categorization, stage distribution, and estimated budgets.',
            columns: [
              { key: 'enquiryNumber', header: 'Enquiry #' },
              { key: 'enquiryDate', header: 'Date' },
              { key: 'contactPerson', header: 'Contact' },
              { key: 'enquiryType', header: 'Category' },
              { key: 'stage', header: 'Stage' },
              { key: 'assignedTo', header: 'Sales Rep' },
              { key: 'budget', header: 'Budget (INR)' },
            ],
            rows,
            summary: [
              { label: 'Total Enquiries', value: String(rows.length) },
              { label: 'Total Budget', value: `INR ${totalBudget.toLocaleString('en-IN')}` },
            ],
          };
        }

        if (subType === 'amc_renewals') {
          const rows = await db
            .select({
              opportunityNumber: crmAmcOpportunities.opportunityNumber,
              customerName: customers.companyName,
              proposedAmcType: crmAmcOpportunities.proposedAmcType,
              currentExpiryDate: sql<string>`COALESCE(${crmAmcOpportunities.currentExpiryDate}::text, '-')`,
              expectedAmount: crmAmcOpportunities.expectedAmount,
              status: crmAmcOpportunities.status,
            })
            .from(crmAmcOpportunities)
            .innerJoin(customers, eq(crmAmcOpportunities.customerId, customers.id))
            .orderBy(crmAmcOpportunities.currentExpiryDate)
            .limit(200);

          return {
            domain,
            title: 'CRM AMC Renewal Opportunities Report',
            description: 'Expiring contracts, renewal pipeline, and expected AMC recurring revenue.',
            columns: [
              { key: 'opportunityNumber', header: 'AMC Opp #' },
              { key: 'customerName', header: 'Customer' },
              { key: 'proposedAmcType', header: 'Proposed Plan' },
              { key: 'currentExpiryDate', header: 'Expiry Date' },
              { key: 'expectedAmount', header: 'Expected Value (INR)' },
              { key: 'status', header: 'Status' },
            ],
            rows,
            summary: [
              { label: 'AMC Opportunities', value: String(rows.length) },
              {
                label: 'Expected Renewal Value',
                value: `INR ${rows.reduce((s, r) => s + Number(r.expectedAmount), 0).toLocaleString('en-IN')}`,
              },
            ],
          };
        }

        if (subType === 'follow_ups') {
          const rows = await db
            .select({
              leadNumber: sql<string>`COALESCE(${leads.leadNumber}, '-')`,
              contactName: sql<string>`COALESCE(${leads.contactName}, '-')`,
              followUpType: leadFollowUps.followUpType,
              scheduledDate: sql<string>`to_char(${leadFollowUps.scheduledAt}, 'YYYY-MM-DD HH24:MI')`,
              status: leadFollowUps.status,
              assignedTo: sql<string>`COALESCE(${employees.fullName}, 'Unassigned')`,
            })
            .from(leadFollowUps)
            .leftJoin(leads, eq(leadFollowUps.leadId, leads.id))
            .leftJoin(employees, eq(leadFollowUps.assignedEmployeeId, employees.id))
            .orderBy(desc(leadFollowUps.scheduledAt))
            .limit(200);

          return {
            domain,
            title: 'CRM Follow-Up Activity Report',
            description: 'Scheduled, completed, and overdue follow-up execution log.',
            columns: [
              { key: 'leadNumber', header: 'Lead #' },
              { key: 'contactName', header: 'Contact' },
              { key: 'followUpType', header: 'Type' },
              { key: 'scheduledDate', header: 'Scheduled' },
              { key: 'status', header: 'Status' },
              { key: 'assignedTo', header: 'Owner' },
            ],
            rows,
            summary: [{ label: 'Follow-Ups Listed', value: String(rows.length) }],
          };
        }

        const rows = await db
          .select({
            leadNumber: leads.leadNumber,
            contactName: leads.contactName,
            companyName: sql<string>`COALESCE(${leads.companyName}, '-')`,
            sourceName: sql<string>`COALESCE(${leadSources.name}, 'Direct')`,
            assignedTo: sql<string>`COALESCE(${employees.fullName}, 'Unassigned')`,
            stage: leads.stage,
            estimatedValue: leads.estimatedValue,
            lostReason: sql<string>`COALESCE(${leads.lostReason}, '-')`,
          })
          .from(leads)
          .leftJoin(leadSources, eq(leads.sourceId, leadSources.id))
          .leftJoin(employees, eq(leads.assignedEmployeeId, employees.id))
          .where(isNull(leads.deletedAt))
          .orderBy(desc(leads.createdAt))
          .limit(250);

        const pipelineValue = rows.reduce((acc, r) => acc + Number(r.estimatedValue), 0);
        const wonCount = rows.filter((r) => r.stage === 'won').length;
        const conversionRate = rows.length > 0 ? Math.round((wonCount / rows.length) * 100) : 0;
        return {
          domain,
          title: 'CRM Lead & Pipeline Conversion Report',
          description: 'Lead acquisition sources, sales executive ownership, conversion ratio, and pipeline value.',
          columns: [
            { key: 'leadNumber', header: 'Lead #' },
            { key: 'contactName', header: 'Contact' },
            { key: 'companyName', header: 'Company' },
            { key: 'sourceName', header: 'Source' },
            { key: 'assignedTo', header: 'Assigned To' },
            { key: 'stage', header: 'Stage' },
            { key: 'estimatedValue', header: 'Estimated Value (INR)' },
            { key: 'lostReason', header: 'Lost Reason' },
          ],
          rows,
          summary: [
            { label: 'Leads', value: String(rows.length) },
            { label: 'Won / Conversion', value: `${wonCount} (${conversionRate}%)` },
            { label: 'Pipeline Value', value: `INR ${pipelineValue.toLocaleString('en-IN')}` },
          ],
        };
      }

      case 'customers': {
        const rows = await db
          .select({
            customerCode: customers.customerCode,
            companyName: customers.companyName,
            customerType: customers.customerType,
            customerStatus: customers.customerStatus,
            primaryPhone: customers.primaryPhone,
            city: sql<string>`COALESCE(${customers.city}, '-')`,
            state: sql<string>`COALESCE(${customers.state}, '-')`,
            accountManager: sql<string>`COALESCE(${employees.fullName}, 'Unassigned')`,
          })
          .from(customers)
          .leftJoin(employees, eq(customers.accountManagerEmployeeId, employees.id))
          .where(isNull(customers.deletedAt))
          .orderBy(desc(customers.createdAt))
          .limit(300);

        return {
          domain,
          title: 'Customer 360 Master Report',
          description: 'Registered customer accounts, operational status, segment distribution, and account managers.',
          columns: [
            { key: 'customerCode', header: 'Code' },
            { key: 'companyName', header: 'Customer' },
            { key: 'customerType', header: 'Segment' },
            { key: 'customerStatus', header: 'Status' },
            { key: 'primaryPhone', header: 'Phone' },
            { key: 'city', header: 'City' },
            { key: 'state', header: 'State' },
            { key: 'accountManager', header: 'Account Manager' },
          ],
          rows,
          summary: [
            { label: 'Total Customers', value: String(rows.length) },
            {
              label: 'Active',
              value: String(rows.filter((r) => r.customerStatus === 'active').length),
            },
          ],
        };
      }

      case 'documents': {
        const rows = await db
          .select({
            documentNumber: dmsDocuments.documentNumber,
            title: dmsDocuments.title,
            category: dmsCategories.name,
            relatedModule: dmsDocuments.relatedModule,
            fileExtension: sql<string>`UPPER(${dmsDocuments.fileExtension})`,
            status: dmsDocuments.status,
            expiryDate: sql<string>`COALESCE(${dmsDocuments.expiryDate}::text, '-')`,
          })
          .from(dmsDocuments)
          .innerJoin(dmsCategories, eq(dmsDocuments.categoryId, dmsCategories.id))
          .where(
            and(
              isNull(dmsDocuments.deletedAt),
              scope.includeConfidentialDocuments ? undefined : eq(dmsDocuments.isConfidential, false),
            ),
          )
          .orderBy(desc(dmsDocuments.createdAt))
          .limit(300);

        return {
          domain,
          title: 'Enterprise Document Register Report',
          description: 'Master inventory of controlled documents, categories, approvals, and expirations.',
          columns: [
            { key: 'documentNumber', header: 'Doc #' },
            { key: 'title', header: 'Title' },
            { key: 'category', header: 'Category' },
            { key: 'relatedModule', header: 'Module' },
            { key: 'fileExtension', header: 'Format' },
            { key: 'status', header: 'Status' },
            { key: 'expiryDate', header: 'Expiry' },
          ],
          rows,
          summary: [
            { label: 'Documents', value: String(rows.length) },
            { label: 'Approved', value: String(rows.filter((r) => r.status === 'approved').length) },
          ],
        };
      }

      case 'sales': {
        const [rows, oppSummary] = await Promise.all([
          db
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
            .limit(250),
          db
            .select({
              wonValue: sql<string>`COALESCE(SUM(${crmOpportunities.estimatedValue}) FILTER (WHERE ${crmOpportunities.stage} = 'won'), 0)::text`,
            })
            .from(crmOpportunities)
            .where(isNull(crmOpportunities.deletedAt)),
        ]);

        const totalQuoteValue = rows
          .filter((r) => r.documentType === 'estimate')
          .reduce((acc, r) => acc + Number(r.totalAmount), 0);

        return {
          domain,
          title: 'Sales & Commercial Documents Report',
          description: 'Quotations, contracts, invoices, won opportunity values, and realization summary.',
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
          summary: [
            { label: 'Documents', value: String(rows.length) },
            { label: 'Quotation Total', value: `INR ${totalQuoteValue.toLocaleString('en-IN')}` },
            {
              label: 'Won Pipeline Deals',
              value: `INR ${Number(oppSummary[0]?.wonValue ?? 0).toLocaleString('en-IN')}`,
            },
          ],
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
