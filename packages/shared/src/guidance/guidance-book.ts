export type GuidanceConnectionDirection = 'inbound' | 'outbound' | 'bidirectional';

export interface GuidanceWorkflowStep {
  stepNumber: number;
  title: string;
  actorRole: string;
  description: string;
  output: string;
}

export interface GuidanceModuleConnection {
  targetModuleId: string;
  targetModuleTitle: string;
  direction: GuidanceConnectionDirection;
  relationLabel: string;
  details: string;
}

export interface GuidanceModuleScreen {
  label: string;
  path: string;
  purpose: string;
  permission?: string;
}

export interface GuidanceRoleSummary {
  role: string;
  responsibilities: string;
}

export interface GuidanceModuleChapter {
  id: string;
  chapterNumber: string;
  title: string;
  shortLabel: string;
  tagline: string;
  overview: string;
  howItWorks: string[];
  workflowSteps: GuidanceWorkflowStep[];
  connections: GuidanceModuleConnection[];
  screens: GuidanceModuleScreen[];
  roles: GuidanceRoleSummary[];
  bestPractices: string[];
}

export const GUIDANCE_BOOK_META = {
  bookTitle: 'Revotek Elevators ERP — System Reference Book',
  bookSubtitle:
    'Module-by-module operational manual covering workflows, cross-module connections, screens, and access rules.',
  version: 'Edition 1.0',
} as const;

export const GUIDANCE_BOOK_CHAPTERS: GuidanceModuleChapter[] = [
  {
    id: 'dashboard',
    chapterNumber: '01',
    title: 'Dashboard & Executive Analytics',
    shortLabel: 'Dashboard',
    tagline: 'Real-time CEO overview, operational KPIs, and business trend analytics.',
    overview:
      'The Dashboard module gives leadership and department heads a single real-time command view of Revotek Elevators operations. Every KPI card, chart, and platform status tile is backed directly by PostgreSQL data and filtered dynamically by Role-Based Access Control (RBAC).',
    howItWorks: [
      'When you open the CEO Dashboard Overview, the date range filter (Today, This Week, This Month, This Year, or Custom Range) queries summarized operational totals across HR, Tasks, CRM, Customers, AMC, Inventory, and Finance.',
      'KPI cards automatically adapt to your permissions: authorized metrics display live counts or INR totals with drill-down navigation into the underlying module, while unauthorized financial metrics stay cleanly masked as Restricted.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Select Reporting Date Window',
        actorRole: 'CEO / Manager',
        description: 'Choose Today, Week, Month, Year, or a custom date range in the filter bar.',
        output: 'All date-sensitive KPIs and executive charts refresh consistently.',
      },
      {
        stepNumber: 2,
        title: 'Inspect Operational Health & Ratios',
        actorRole: 'CEO / Manager',
        description:
          'Review attendance percentage, pending task ratio, expiring AMC counts, low stock alerts, and revenue vs. expenses.',
        output: 'Immediate visibility into bottlenecks requiring action.',
      },
      {
        stepNumber: 3,
        title: 'Drill Down to Action Screens',
        actorRole: 'Authorized User',
        description:
          'Click any authorized KPI card (such as Low Stock Items or Expiring AMC) to jump directly to the working list.',
        output: 'Seamless transition from executive insight to operational resolution.',
      },
    ],
    connections: [
      {
        targetModuleId: 'hr',
        targetModuleTitle: 'HR Management',
        direction: 'inbound',
        relationLabel: 'Headcount & Attendance KPIs',
        details: 'Reads active employee count, today present count, and absent count.',
      },
      {
        targetModuleId: 'tasks',
        targetModuleTitle: 'Task Management',
        direction: 'inbound',
        relationLabel: 'Workload & SLA Metrics',
        details: 'Aggregates active, pending, overdue tasks, and completion trend charts.',
      },
      {
        targetModuleId: 'crm',
        targetModuleTitle: 'CRM Management',
        direction: 'inbound',
        relationLabel: 'Pipeline Metrics',
        details: 'Tracks total leads and new inbound enquiries for the selected range.',
      },
      {
        targetModuleId: 'amc',
        targetModuleTitle: 'AMC Management',
        direction: 'inbound',
        relationLabel: 'Contract Coverage',
        details: 'Displays active AMC contracts and upcoming renewal alerts.',
      },
      {
        targetModuleId: 'inventory',
        targetModuleTitle: 'Inventory Management',
        direction: 'inbound',
        relationLabel: 'Reorder Alerts',
        details: 'Surfaces items whose warehouse stock has fallen below reorder thresholds.',
      },
      {
        targetModuleId: 'finance',
        targetModuleTitle: 'Finance Management',
        direction: 'inbound',
        relationLabel: 'Revenue, Expenses & Receivables',
        details: 'Pulls monthly revenue, expenses, and outstanding customer receivables.',
      },
    ],
    screens: [
      {
        label: 'Overview',
        path: '/',
        purpose: 'Executive KPI summary, system health status, and core visual charts.',
        permission: 'dashboard.read',
      },
      {
        label: 'Business Analytics',
        path: '/analytics',
        purpose: 'Deeper multi-domain analytics charts across sales, departments, and inventory.',
        permission: 'dashboard.read',
      },
    ],
    roles: [
      {
        role: 'CEO / Super Admin & Department Managers',
        responsibilities: 'Monitor cross-department KPIs, financial performance, and operational bottlenecks.',
      },
    ],
    bestPractices: [
      'Always verify the active date filter preset before comparing revenue or enquiry totals.',
      'Use Business Analytics when reviewing department-level breakdowns beyond the overview KPIs.',
    ],
  },
  {
    id: 'hr',
    chapterNumber: '02',
    title: 'HR Management',
    shortLabel: 'HR',
    tagline: 'End-to-end employee lifecycle from recruitment and attendance to exit clearance.',
    overview:
      'HR Management is the central people directory and workforce operations hub of Revotek ERP. It handles organizational structure (departments and designations), recruitment, onboarding, daily attendance, leave approvals, shifts, holidays, employee documents, training, company asset custody, performance reviews, and exit offboarding.',
    howItWorks: [
      'Organization setup begins by defining Departments, Designations, Work Shifts, Holidays, and HR Policies. Every employee record binds to a department, designation, reporting manager, and optional ERP login user.',
      'During hiring, candidates move through Recruitment stages and transition into Onboarding checklists once hired. Active employees log daily attendance against assigned shifts and apply for leaves routed to managers for approval.',
      'Throughout tenure, HR tracks verified identity/qualification documents, skill certifications, allocated tools/assets, and performance appraisals. On resignation, Exit & Offboarding enforces clearance checks before finalizing separation.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Configure Organization & Shifts',
        actorRole: 'HR Manager',
        description: 'Define Departments, Designations, Shift schedules, Holiday calendar, and HR settings.',
        output: 'Structured hierarchy and attendance rules ready for staff assignment.',
      },
      {
        stepNumber: 2,
        title: 'Recruit & Onboard Staff',
        actorRole: 'HR Executive / HR Manager',
        description: 'Track job openings and applicants, then convert selected candidates into Employee profiles with onboarding tasks.',
        output: 'Active Employee ID with assigned department, shift, and document checklist.',
      },
      {
        stepNumber: 3,
        title: 'Track Attendance, Leaves & Documents',
        actorRole: 'Employees / Managers / HR',
        description: 'Record check-in/out logs, regularize exceptions, approve leave requests, and verify uploaded employee documents.',
        output: 'Verified monthly attendance summary and compliant digital employee files.',
      },
      {
        stepNumber: 4,
        title: 'Manage Training, Assets & Performance',
        actorRole: 'HR / Department Manager',
        description: 'Assign safety/technical trainings, track allocated laptops/tools, and conduct appraisal cycles.',
        output: 'Updated employee capability records and clear asset custody logs.',
      },
      {
        stepNumber: 5,
        title: 'Execute Exit Clearance',
        actorRole: 'HR Manager / Department Head',
        description: 'Submit exit requests, verify asset/finance/IT clearance items, and complete offboarding.',
        output: 'Clean separation record preventing unreturned company assets.',
      },
    ],
    connections: [
      {
        targetModuleId: 'administration',
        targetModuleTitle: 'Administration',
        direction: 'bidirectional',
        relationLabel: 'Users & Reporting Hierarchy',
        details: 'Links employees to ERP user accounts, RBAC roles, and department reporting trees.',
      },
      {
        targetModuleId: 'payroll',
        targetModuleTitle: 'Payroll Management',
        direction: 'outbound',
        relationLabel: 'Attendance, LOP & Overtime Feed',
        details: 'Supplies present days, paid/unpaid leave counts, and approved overtime hours for monthly salary calculation.',
      },
      {
        targetModuleId: 'tasks',
        targetModuleTitle: 'Task Management',
        direction: 'outbound',
        relationLabel: 'Technician & Staff Assignment',
        details: 'Provides active technician/employee rosters for field job dispatch and team tasks.',
      },
      {
        targetModuleId: 'inventory',
        targetModuleTitle: 'Inventory Management',
        direction: 'bidirectional',
        relationLabel: 'Tools & Asset Custody',
        details: 'Coordinates employee tool/equipment allocation and exit clearance verification.',
      },
      {
        targetModuleId: 'notifications',
        targetModuleTitle: 'Notification Management',
        direction: 'outbound',
        relationLabel: 'Lifecycle & Leave Alerts',
        details: 'Dispatches alerts for leave submissions, approvals, probation reminders, and document expiry.',
      },
      {
        targetModuleId: 'reports',
        targetModuleTitle: 'Reports',
        direction: 'outbound',
        relationLabel: 'HR, Attendance & Leave Reports',
        details: 'Powers workforce headcount, attendance registers, leave balances, and attrition exports.',
      },
    ],
    screens: [
      { label: 'HR Dashboard', path: '/hr/dashboard', purpose: 'Headcount, department mix, and attendance snapshot.', permission: 'employees.read' },
      { label: 'Employees', path: '/hr/employees', purpose: 'Master workforce directory and 360° profile modal.', permission: 'employees.read' },
      { label: 'Departments & Designations', path: '/hr/departments', purpose: 'Organization units and job role catalog.', permission: 'departments.read' },
      { label: 'Attendance & Shifts', path: '/hr/attendance', purpose: 'Daily check-ins, regularizations, shifts, and holidays.', permission: 'attendance.read' },
      { label: 'Leave Management', path: '/hr/leave', purpose: 'Leave requests, balances, and manager approvals.', permission: 'leave.read' },
      { label: 'Recruitment & Onboarding', path: '/hr/recruitment', purpose: 'Hiring pipeline and new-hire onboarding tasks.', permission: 'recruitment.read' },
      { label: 'Documents, Training, Assets & Exit', path: '/hr/documents', purpose: 'Compliance documents, skill certificates, asset logs, and offboarding.', permission: 'employee_documents.read' },
    ],
    roles: [
      { role: 'HR Manager / HR Executive', responsibilities: 'Manage employee records, onboarding, leave approvals, compliance documents, and exits.' },
      { role: 'Department Manager', responsibilities: 'Review team attendance corrections, approve team leaves, and conduct performance reviews.' },
      { role: 'Employee / Technician', responsibilities: 'Mark attendance, apply for leave, upload personal docs, and view training/assets.' },
    ],
    bestPractices: [
      'Assign a Shift and Reporting Manager to every new employee immediately during onboarding so attendance and leave routing work accurately.',
      'Ensure anti-self-approval rules are respected: managers cannot approve their own leave requests.',
    ],
  },
  {
    id: 'payroll',
    chapterNumber: '03',
    title: 'Payroll Management',
    shortLabel: 'Payroll',
    tagline: 'Salary structures, attendance-linked payroll runs, advances, loans, and payslips.',
    overview:
      'Payroll Management automates monthly salary processing for Revotek Elevators staff. It calculates earnings, statutory deductions (PF, ESI, PT), overtime pay, loan EMIs, and salary advance recoveries directly from verified HR and attendance records.',
    howItWorks: [
      'Each employee is assigned a Salary Structure defining basic pay, HRA, allowances, and applicable statutory deductions.',
      'During a monthly payroll run, the engine pulls attendance days, approved leaves, Loss-of-Pay (LOP) days, and overtime from HR Attendance, applies any active advance/loan EMI deductions, and moves the run through Draft -> Reviewed -> Approved -> Paid statuses.',
      'Once approved and finalized, downloadable payslips become available for employees and salary expense totals post cleanly into Finance.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Assign Salary Structures',
        actorRole: 'HR Manager / Accountant',
        description: 'Define fixed allowances, CTC breakdown, and statutory rules per employee.',
        output: 'Active compensation template attached to each employee.',
      },
      {
        stepNumber: 2,
        title: 'Manage Advances & Loans',
        actorRole: 'Accountant / Finance Manager',
        description: 'Record employee salary advances or installment loans with monthly recovery schedules.',
        output: 'Automated installment deduction amounts queued for upcoming runs.',
      },
      {
        stepNumber: 3,
        title: 'Generate & Verify Monthly Payroll Run',
        actorRole: 'HR / Accountant',
        description: 'Preview attendance-synced gross pay, LOP deductions, PF/ESI/PT, and net payable amounts.',
        output: 'Validated payroll batch ready for approval.',
      },
      {
        stepNumber: 4,
        title: 'Approve Payroll & Issue Payslips',
        actorRole: 'Finance Manager / CEO',
        description: 'Approve the payroll run to lock figures, disburse salaries, and publish employee payslips.',
        output: 'Official payslips accessible to employees and salary ledger posted.',
      },
    ],
    connections: [
      {
        targetModuleId: 'hr',
        targetModuleTitle: 'HR Management',
        direction: 'inbound',
        relationLabel: 'Employee & Attendance Sync',
        details: 'Consumes active employee master data, working days, LOP days, and approved overtime.',
      },
      {
        targetModuleId: 'finance',
        targetModuleTitle: 'Finance Management',
        direction: 'outbound',
        relationLabel: 'Salary Expense & Payouts',
        details: 'Records payroll expense obligations and cash/bank disbursement entries.',
      },
      {
        targetModuleId: 'notifications',
        targetModuleTitle: 'Notification Management',
        direction: 'outbound',
        relationLabel: 'Payslip & Approval Alerts',
        details: 'Notifies approvers of pending payroll runs and employees when payslips are published.',
      },
      {
        targetModuleId: 'reports',
        targetModuleTitle: 'Reports',
        direction: 'outbound',
        relationLabel: 'Statutory & Salary Registers',
        details: 'Generates monthly payroll summaries and statutory PF/ESI/PT export sheets.',
      },
    ],
    screens: [
      { label: 'Salary Structure', path: '/payroll/salary-structures', purpose: 'Configure employee earnings and deduction templates.', permission: 'payroll.read' },
      { label: 'Monthly Payroll', path: '/payroll/monthly', purpose: 'Run, preview, approve, and finalize monthly salary cycles.', permission: 'payroll.read' },
      { label: 'Salary Advances & Loans', path: '/payroll/advances', purpose: 'Track staff advances, loan balances, and monthly EMI deductions.', permission: 'payroll.read' },
      { label: 'Payslips', path: '/payroll/payslips', purpose: 'View and download individual monthly payslip statements.', permission: 'payslips.read' },
      { label: 'Payroll Reports', path: '/payroll/reports', purpose: 'Export salary register and statutory summaries.', permission: 'payroll.export' },
    ],
    roles: [
      { role: 'HR Manager & Accountant', responsibilities: 'Maintain salary structures, prepare monthly payroll runs, and reconcile attendance.' },
      { role: 'Finance Manager / CEO', responsibilities: 'Review payroll batches, approve disbursement, and lock monthly payslips.' },
      { role: 'Employee / Technician', responsibilities: 'View and download personal issued payslips.' },
    ],
    bestPractices: [
      'Close attendance regularizations and leave approvals for the month before generating the Monthly Payroll run.',
      'Draft payslips remain locked from employee self-service until the payroll batch is officially approved.',
    ],
  },
  {
    id: 'tasks',
    chapterNumber: '04',
    title: 'Task Management & Field Service',
    shortLabel: 'Tasks',
    tagline: 'Office tasks, elevator field dispatch, checklists, material requests, and approvals.',
    overview:
      'Task Management coordinates both internal office work and elevator field service execution. It tracks task priorities, due dates, technician dispatch, step-by-step inspection checklists, site material requests, photo proof, customer signatures, and supervisor sign-off.',
    howItWorks: [
      'Tasks can be created manually, spawned from customer complaints, or auto-scheduled by AMC preventive maintenance cycles. Each task binds to an assignee, priority, SLA due date, and optionally a Customer, Site, and Elevator.',
      'Field technicians execute work from Field Work / My Tasks: checking off checklist items, requesting spare parts from Inventory if needed, uploading site photos, capturing client sign-off, and submitting for supervisor verification.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Create or Auto-Schedule Task',
        actorRole: 'Service Coordinator / Manager',
        description: 'Log a task manually or receive auto-generated visit tasks from AMC schedules and complaints.',
        output: 'Task queued with Customer/Elevator context and checklist template.',
      },
      {
        stepNumber: 2,
        title: 'Assign & Dispatch Technician',
        actorRole: 'Service Manager / Coordinator',
        description: 'Allocate technician(s) via Task Assignments or Calendar view.',
        output: 'Assignee notified and task appears in My Tasks / Field Work.',
      },
      {
        stepNumber: 3,
        title: 'Execute Checklist & Request Materials',
        actorRole: 'Field Technician',
        description: 'Complete field checklist steps, request spare parts from Inventory, and attach site photos.',
        output: 'Work evidence logged and submitted for verification.',
      },
      {
        stepNumber: 4,
        title: 'Supervisor Review & Closure',
        actorRole: 'Service Manager',
        description: 'Inspect completed checklist, approve or return for rework, and close the task.',
        output: 'Verified completion updating elevator service history and AMC visit status.',
      },
    ],
    connections: [
      {
        targetModuleId: 'customers',
        targetModuleTitle: 'Customer Management',
        direction: 'bidirectional',
        relationLabel: 'Site & Elevator Service History',
        details: 'Links tasks to buildings and elevators and records completed service history.',
      },
      {
        targetModuleId: 'amc',
        targetModuleTitle: 'AMC Management',
        direction: 'bidirectional',
        relationLabel: 'Preventive Visit Execution',
        details: 'Executes scheduled AMC service visits and updates contract visit completion.',
      },
      {
        targetModuleId: 'inventory',
        targetModuleTitle: 'Inventory Management',
        direction: 'bidirectional',
        relationLabel: 'Field Material Requests',
        details: 'Allows technicians to request spare parts and link warehouse material issues/returns to tasks.',
      },
      {
        targetModuleId: 'hr',
        targetModuleTitle: 'HR Management',
        direction: 'inbound',
        relationLabel: 'Technician Roster',
        details: 'Assigns tasks to active technicians and team members maintained in HR.',
      },
      {
        targetModuleId: 'documents',
        targetModuleTitle: 'Document Management',
        direction: 'outbound',
        relationLabel: 'Service Reports & Field Media',
        details: 'Stores signed service reports, work orders, and field inspection photographs.',
      },
      {
        targetModuleId: 'notifications',
        targetModuleTitle: 'Notification Management',
        direction: 'outbound',
        relationLabel: 'Dispatch & Overdue Alerts',
        details: 'Triggers assignment notices and overdue SLA escalation reminders.',
      },
    ],
    screens: [
      { label: 'Task Dashboard & All Tasks', path: '/tasks/dashboard', purpose: 'Task throughput, SLA health, and master grid.', permission: 'tasks.read' },
      { label: 'My Tasks & Field Work', path: '/tasks/my', purpose: 'Technician execution view with checklists and evidence upload.', permission: 'tasks.read' },
      { label: 'Assignments & Approvals', path: '/tasks/assignments', purpose: 'Dispatch workload and supervisor quality verification.', permission: 'tasks.assign' },
      { label: 'Recurring & Checklists', path: '/tasks/recurring', purpose: 'Repeatable schedules and standard inspection templates.', permission: 'tasks.read' },
    ],
    roles: [
      { role: 'Service Manager / Coordinator', responsibilities: 'Dispatch tasks, approve material requests, and verify completed service work.' },
      { role: 'Technician / Employee', responsibilities: 'Execute assigned tasks, complete checklists, upload photos, and submit for review.' },
    ],
    bestPractices: [
      'Enforce valid state transitions: completed tasks should go through review before final verification.',
      'Always link field tasks to the exact Elevator ID so lifelong maintenance history stays accurate.',
    ],
  },
  {
    id: 'crm',
    chapterNumber: '05',
    title: 'CRM Management',
    shortLabel: 'CRM',
    tagline: 'Lead capture, sales pipeline, site visits, follow-ups, and customer conversion.',
    overview:
      'CRM Management governs the Revotek Elevators pre-sales funnel—from initial enquiries and lead source attribution to site surveys, follow-up reminders, quotation proposals, AMC renewal opportunities, and won/lost analysis.',
    howItWorks: [
      'Incoming enquiries from web, referrals, or cold outreach enter as Leads tagged by Lead Source and assigned to Sales Executives.',
      'Sales reps log calls/emails in the Communication Log, schedule Site Visits and Follow-ups, and move qualified deals across Sales Pipeline stages.',
      'When a deal is won, the lead converts cleanly into a Customer record (with Sites and Elevators), avoiding duplicate manual data entry.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Capture Enquiry & Assign Lead',
        actorRole: 'Customer Care / Sales Manager',
        description: 'Record new enquiry with contact info, elevator requirement, and lead source.',
        output: 'Tracked lead assigned to a Sales Executive.',
      },
      {
        stepNumber: 2,
        title: 'Qualify, Follow Up & Visit Site',
        actorRole: 'Sales Executive',
        description: 'Schedule follow-up reminders, log communications, and conduct site feasibility visits.',
        output: 'Qualified opportunity with documented technical requirements.',
      },
      {
        stepNumber: 3,
        title: 'Share Proposal & Negotiate',
        actorRole: 'Sales Executive / Sales Manager',
        description: 'Prepare commercial estimates and track deal progress through pipeline stages.',
        output: 'Won deal or Lost Lead reason captured for analytics.',
      },
      {
        stepNumber: 4,
        title: 'Convert to Customer Master',
        actorRole: 'Sales Manager',
        description: 'Convert won lead into an active Customer account with site/elevator onboarding.',
        output: 'Seamless handoff to Customer Management, Commercial Docs, and Operations.',
      },
    ],
    connections: [
      {
        targetModuleId: 'customers',
        targetModuleTitle: 'Customer Management',
        direction: 'outbound',
        relationLabel: 'Lead-to-Customer Conversion',
        details: 'Converts won opportunities directly into Customers, Sites, and initial Elevator specs.',
      },
      {
        targetModuleId: 'documents',
        targetModuleTitle: 'Document Management',
        direction: 'outbound',
        relationLabel: 'Commercial Estimates & Proposals',
        details: 'Associates commercial estimates and signed proposal documents with leads.',
      },
      {
        targetModuleId: 'amc',
        targetModuleTitle: 'AMC Management',
        direction: 'bidirectional',
        relationLabel: 'AMC Renewal Opportunities',
        details: 'Surfaces expiring maintenance contracts inside CRM AMC Opportunities for sales follow-up.',
      },
      {
        targetModuleId: 'notifications',
        targetModuleTitle: 'Notification Management',
        direction: 'outbound',
        relationLabel: 'Follow-up & Assignment Alerts',
        details: 'Reminds sales executives about upcoming follow-ups and newly assigned leads.',
      },
      {
        targetModuleId: 'reports',
        targetModuleTitle: 'Reports',
        direction: 'outbound',
        relationLabel: 'Conversion & Source Analytics',
        details: 'Supplies funnel conversion, lost-reason, and lead-source ROI reports.',
      },
    ],
    screens: [
      { label: 'CRM Dashboard & Pipeline', path: '/crm/dashboard', purpose: 'Funnel stage counts, conversion rates, and pipeline board.', permission: 'leads.read' },
      { label: 'Leads & Enquiries', path: '/crm/leads', purpose: 'Capture, filter, assign, and qualify prospective deals.', permission: 'leads.read' },
      { label: 'Follow-ups & Site Visits', path: '/crm/follow-ups', purpose: 'Daily sales activity queue and site inspection log.', permission: 'leads.read' },
      { label: 'AMC Opportunities & Lost Leads', path: '/crm/amc-renewals', purpose: 'Renewal sales tracking and lost-deal diagnostics.', permission: 'amc.read' },
    ],
    roles: [
      { role: 'Sales Manager', responsibilities: 'Assign leads, oversee pipeline velocity, approve conversions, and review CRM reports.' },
      { role: 'Sales Executive / Customer Care', responsibilities: 'Log enquiries, execute follow-ups, record site visits, and update deal stages.' },
    ],
    bestPractices: [
      'Always log a Lost Reason when closing a dead lead so Sales Reports reveal pricing or competitor gaps.',
      'Use Lead Conversion instead of manually creating a duplicate Customer record.',
    ],
  },
  {
    id: 'customers',
    chapterNumber: '06',
    title: 'Customer Management (360°)',
    shortLabel: 'Customers',
    tagline: 'Customer master, contacts, building sites, elevator asset registry, and service history.',
    overview:
      'Customer Management provides a 360-degree view of every client organization, its authorized contacts, physical building sites, and individual installed elevators—along with lifetime service history, attached contracts, and activity logs.',
    howItWorks: [
      'A Customer record serves as the parent hub for multiple Contacts, Sites/Buildings, and Elevators (each identified by serial/unit specs, capacity, floors, and installation status).',
      'Every maintenance task, AMC contract, commercial invoice, and document links back to the Customer/Site/Elevator hierarchy, letting teams inspect full equipment history from a single screen.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Create or Convert Customer Account',
        actorRole: 'Sales / Admin',
        description: 'Onboard a new customer directly or convert from a won CRM lead.',
        output: 'Active Customer profile with GST/billing metadata.',
      },
      {
        stepNumber: 2,
        title: 'Register Contacts, Sites & Elevators',
        actorRole: 'Sales / Service Coordinator',
        description: 'Add site contacts, building addresses, and technical specifications for each elevator unit.',
        output: 'Complete asset hierarchy ready for AMC and service dispatch.',
      },
      {
        stepNumber: 3,
        title: 'Track Lifetime Service & Documents',
        actorRole: 'Service / Finance Teams',
        description: 'Inspect maintenance visits, breakdown logs, contracts, and billing activity in one 360° timeline.',
        output: 'Audit-ready equipment lifecycle history.',
      },
    ],
    connections: [
      {
        targetModuleId: 'crm',
        targetModuleTitle: 'CRM Management',
        direction: 'inbound',
        relationLabel: 'Converted Deals',
        details: 'Receives newly won customers and site contacts from CRM conversion.',
      },
      {
        targetModuleId: 'amc',
        targetModuleTitle: 'AMC Management',
        direction: 'outbound',
        relationLabel: 'Covered Sites & Elevators',
        details: 'Supplies the exact building sites and elevator units covered under AMC agreements.',
      },
      {
        targetModuleId: 'tasks',
        targetModuleTitle: 'Task Management',
        direction: 'bidirectional',
        relationLabel: 'Service & Breakdown Logs',
        details: 'Populates elevator service history from completed field service tasks.',
      },
      {
        targetModuleId: 'finance',
        targetModuleTitle: 'Finance Management',
        direction: 'bidirectional',
        relationLabel: 'Billing & Receivables',
        details: 'Links customer GST details and displays outstanding invoices and payments.',
      },
      {
        targetModuleId: 'documents',
        targetModuleTitle: 'Document Management',
        direction: 'bidirectional',
        relationLabel: 'Client Contracts & Handover Docs',
        details: 'Stores handover certificates, drawings, and customer agreements.',
      },
    ],
    screens: [
      { label: 'Customer Dashboard & Directory', path: '/customers/dashboard', purpose: 'Client portfolio overview and active/inactive directory.', permission: 'customers.read' },
      { label: 'Sites / Buildings', path: '/customers/sites', purpose: 'Manage installation buildings and site locations.', permission: 'sites.read' },
      { label: 'Elevators & Service History', path: '/customers/elevators', purpose: 'Elevator unit registry and complete maintenance timeline.', permission: 'elevators.read' },
      { label: 'Contacts & Customer Docs', path: '/customers/contacts', purpose: 'Key stakeholder contacts and client document vault.', permission: 'customers.read' },
    ],
    roles: [
      { role: 'Sales & Customer Care', responsibilities: 'Maintain accurate client profiles, contacts, and new site details.' },
      { role: 'Service Coordinator / Manager', responsibilities: 'Keep elevator unit specs and service logs updated.' },
    ],
    bestPractices: [
      'Archive inactive customers instead of hard-deleting them so historical invoices and elevator logs remain intact.',
    ],
  },
  {
    id: 'documents',
    chapterNumber: '07',
    title: 'Document Management (DMS & Commercial)',
    shortLabel: 'Documents',
    tagline: 'Central Cloudinary-backed document vault, approvals, expiry tracking, and commercial docs.',
    overview:
      'Document Management unifies Revotek’s enterprise Document Management System (DMS)—featuring folders, versioned Cloudinary uploads, sharing, approval queues, and expiry alerts—with commercial records such as Estimates, Contracts, Invoices, Receipts, Work Orders, and Service Reports.',
    howItWorks: [
      'Files uploaded across the ERP use signed Cloudinary media storage with strict extension and size checks. Inside DMS, documents are categorized into folders, tagged with expiry dates, shared securely with authorized users, or routed for approval.',
      'Commercial documents track formal customer quotes, signed agreements, work orders, and field service PDFs.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Upload & Categorize Document',
        actorRole: 'Any Authorized User',
        description: 'Upload via signed Cloudinary flow into a folder/category with optional expiry date.',
        output: 'Stored DMS record with checksum/metadata.',
      },
      {
        stepNumber: 2,
        title: 'Route for Approval (If Required)',
        actorRole: 'Department Manager / Admin',
        description: 'Documents requiring sign-off appear in Pending Approvals for review.',
        output: 'Approved or rejected document status logged.',
      },
      {
        stepNumber: 3,
        title: 'Share & Monitor Expiry',
        actorRole: 'DMS Owner / Manager',
        description: 'Share read/edit access internally and track Expiring/Expired compliance files.',
        output: 'Timely renewals without missed statutory or contract expirations.',
      },
    ],
    connections: [
      {
        targetModuleId: 'customers',
        targetModuleTitle: 'Customer Management',
        direction: 'bidirectional',
        relationLabel: 'Client & Handover Vault',
        details: 'Stores signed contracts, client KYC, and site commissioning certificates.',
      },
      {
        targetModuleId: 'hr',
        targetModuleTitle: 'HR Management',
        direction: 'bidirectional',
        relationLabel: 'Employee & Policy Docs',
        details: 'Secures employee IDs, certificates, and HR policy manuals.',
      },
      {
        targetModuleId: 'finance',
        targetModuleTitle: 'Finance Management',
        direction: 'bidirectional',
        relationLabel: 'Invoices & Receipts',
        details: 'Connects commercial invoices and payment receipts with Finance billing.',
      },
      {
        targetModuleId: 'notifications',
        targetModuleTitle: 'Notification Management',
        direction: 'outbound',
        relationLabel: 'Approval & Expiry Alerts',
        details: 'Alerts owners before documents expire or when approval decisions occur.',
      },
    ],
    screens: [
      { label: 'DMS Dashboard & All Vault', path: '/documents/dashboard', purpose: 'Vault overview, storage summary, and master file search.', permission: 'dms.read' },
      { label: 'Approvals, Expiring & Folders', path: '/documents/approvals', purpose: 'Approval inbox, expiry tracker, and folder taxonomy.', permission: 'dms.read' },
      { label: 'Commercial Documents', path: '/documents/estimates', purpose: 'Estimates, Contracts, Invoices, Receipts, Work Orders, and Service Reports.', permission: 'estimates.read' },
    ],
    roles: [
      { role: 'DMS Managers & Department Heads', responsibilities: 'Organize folder rules, approve documents, and oversee retention.' },
      { role: 'Operational Staff', responsibilities: 'Upload project, customer, and service documentation.' },
    ],
    bestPractices: [
      'Always set expiry dates on safety certificates, licenses, and vendor agreements so automated alerts fire on time.',
    ],
  },
  {
    id: 'amc',
    chapterNumber: '08',
    title: 'AMC Management',
    shortLabel: 'AMC',
    tagline: 'Annual Maintenance Contracts, periodic visit schedules, renewals pipeline, and milestone billing.',
    overview:
      'AMC Management powers recurring elevator maintenance revenue. It handles AMC package templates, active/expiring/expired contract tracking, automatic preventive maintenance visit schedules, technician dispatch, contract renewals, and milestone billing.',
    howItWorks: [
      'When an AMC contract is created for a Customer’s Site/Elevators using an AMC Package (Comprehensive, Non-Comprehensive, etc.), the system validates contract dates and auto-generates periodic visit schedules (monthly, quarterly, etc.) and billing milestones.',
      'As visit dates approach, visits appear in the Service Calendar and trigger Field Service tasks for technicians. Contracts nearing expiration automatically surface in Expiring AMC and Renewals Pipeline.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Create AMC Contract',
        actorRole: 'Service Manager / Sales',
        description: 'Select Customer, Elevators, AMC Package, start/end dates, visit frequency, and contract value.',
        output: 'Contract activated with generated visit schedule and billing milestones.',
      },
      {
        stepNumber: 2,
        title: 'Dispatch Scheduled Visits',
        actorRole: 'Service Coordinator',
        description: 'Assign technicians to upcoming preventive visits from AMC Visit Schedule or Service Calendar.',
        output: 'Field task dispatched to assigned technician.',
      },
      {
        stepNumber: 3,
        title: 'Bill AMC Milestones',
        actorRole: 'Finance / Service Manager',
        description: 'Track due billing milestones and generate sales invoices in Finance.',
        output: 'Recurring AMC revenue recognized and receivables tracked.',
      },
      {
        stepNumber: 4,
        title: 'Renew Expiring Contracts',
        actorRole: 'Service / Sales Team',
        description: 'Monitor Expiring AMC alerts and execute contract renewal without double-renewing.',
        output: 'Successor AMC contract seamlessly linked to previous contract.',
      },
    ],
    connections: [
      {
        targetModuleId: 'customers',
        targetModuleTitle: 'Customer Management',
        direction: 'inbound',
        relationLabel: 'Sites & Elevators Covered',
        details: 'Binds each maintenance agreement to real building sites and elevator serials.',
      },
      {
        targetModuleId: 'tasks',
        targetModuleTitle: 'Task Management',
        direction: 'outbound',
        relationLabel: 'Visit Task Dispatch',
        details: 'Creates and tracks field service visits required under the contract frequency.',
      },
      {
        targetModuleId: 'crm',
        targetModuleTitle: 'CRM Management',
        direction: 'outbound',
        relationLabel: 'Renewal Leads',
        details: 'Feeds upcoming AMC renewals into CRM AMC Opportunities.',
      },
      {
        targetModuleId: 'finance',
        targetModuleTitle: 'Finance Management',
        direction: 'outbound',
        relationLabel: 'Milestone Invoicing',
        details: 'Converts contract billing milestones into customer sales invoices.',
      },
      {
        targetModuleId: 'notifications',
        targetModuleTitle: 'Notification Management',
        direction: 'outbound',
        relationLabel: 'Expiry & Visit Reminders',
        details: 'Triggers automated renewal warnings before contract end dates.',
      },
    ],
    screens: [
      { label: 'AMC Dashboard & Contracts', path: '/amc/dashboard', purpose: 'Portfolio KPIs, active/expiring/expired contract lists.', permission: 'amc.read' },
      { label: 'Visit Schedule & Calendar', path: '/amc/visits', purpose: 'Preventive visit queue and calendar planning.', permission: 'amc.read' },
      { label: 'Renewals & Billing Milestones', path: '/amc/renewals', purpose: 'Contract renewal pipeline and scheduled milestone billing.', permission: 'amc.read' },
      { label: 'AMC Packages & Settings', path: '/amc/packages', purpose: 'Standardized SLA packages and reminder thresholds.', permission: 'amc.read' },
    ],
    roles: [
      { role: 'Service Manager / Coordinator', responsibilities: 'Create contracts, assign preventive visits, and oversee renewals.' },
      { role: 'Finance / Accountant', responsibilities: 'Process AMC billing milestones and reconcile customer receipts.' },
    ],
    bestPractices: [
      'Ensure Contract End Date is strictly after Start Date and avoid duplicate renewals on already-renewed contracts.',
    ],
  },
  {
    id: 'inventory',
    chapterNumber: '09',
    title: 'Inventory Management',
    shortLabel: 'Inventory',
    tagline: 'Multi-warehouse spare parts, GRN stock-inward, material issues, returns, tools, and stock ledger.',
    overview:
      'Inventory Management gives complete control over elevator spare parts, consumables, serial/batch items, and technician tools across multiple warehouses. Every quantity change is audited in an immutable Stock Ledger.',
    howItWorks: [
      'Items Master defines SKUs, categories, units, minimum reorder levels, and serial tracking rules across configured Warehouses.',
      'Stock enters through Opening Stock or Goods Receipt Notes (GRN) linked to Purchase Orders, moves between warehouses via Warehouse Transfers, and leaves via Material Issues (against field tasks or projects). Unused items return via Material Return & Inspection.',
      'Whenever on-hand stock drops below minimum thresholds, Low Stock Alerts trigger notifications and guide Purchase Requests.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Define Items & Warehouses',
        actorRole: 'Inventory Manager',
        description: 'Set up categories, warehouses, SKU reorder thresholds, and tools catalog.',
        output: 'Ready inventory master structure.',
      },
      {
        stepNumber: 2,
        title: 'Receive Stock via GRN',
        actorRole: 'Store Manager / Inventory Manager',
        description: 'Inspect incoming supplier deliveries and post GRN / Store Receipts.',
        output: 'Warehouse balances increase and Stock Ledger records inward entry.',
      },
      {
        stepNumber: 3,
        title: 'Reserve, Issue & Inspect Returns',
        actorRole: 'Store Manager',
        description: 'Fulfill task material requests via Material Issue and inspect unused field returns.',
        output: 'Accurate net job consumption and zero phantom stock.',
      },
      {
        stepNumber: 4,
        title: 'Monitor Low Stock & Reorder',
        actorRole: 'Inventory / Purchase Team',
        description: 'Review Low Stock Alerts and initiate replenishment via Purchase Requests.',
        output: 'Uninterrupted availability of critical elevator spares.',
      },
    ],
    connections: [
      {
        targetModuleId: 'purchases',
        targetModuleTitle: 'Purchase Management',
        direction: 'bidirectional',
        relationLabel: 'Procurement & GRN Sync',
        details: 'Low stock drives Purchase Requests; verified Goods Receipts update warehouse stock balances.',
      },
      {
        targetModuleId: 'tasks',
        targetModuleTitle: 'Task Management',
        direction: 'bidirectional',
        relationLabel: 'Field Spare Consumption',
        details: 'Issues parts against field tasks and accepts inspected material returns back into stock.',
      },
      {
        targetModuleId: 'hr',
        targetModuleTitle: 'HR Management',
        direction: 'bidirectional',
        relationLabel: 'Technician Tools & Custody',
        details: 'Tracks equipment/tool assignments to field technicians.',
      },
      {
        targetModuleId: 'finance',
        targetModuleTitle: 'Finance Management',
        direction: 'outbound',
        relationLabel: 'Stock Valuation',
        details: 'Provides inventory valuation and movement reports for financial accounting.',
      },
      {
        targetModuleId: 'notifications',
        targetModuleTitle: 'Notification Management',
        direction: 'outbound',
        relationLabel: 'Low Stock Alerts',
        details: 'Sends automated alerts when critical SKUs hit minimum reorder quantity.',
      },
    ],
    screens: [
      { label: 'Inventory Dashboard & Stock Overview', path: '/inventory/dashboard', purpose: 'Warehouse stock balances, valuation, and movement overview.', permission: 'inventory.read' },
      { label: 'Items, Categories & Warehouses', path: '/inventory/items', purpose: 'SKU master definitions and storage locations.', permission: 'inventory.read' },
      { label: 'GRN, Issues, Returns & Transfers', path: '/inventory/grn', purpose: 'All inward, outward, inspection, and inter-warehouse movements.', permission: 'inventory.read' },
      { label: 'Low Stock, Tools & Stock Ledger', path: '/inventory/low-stock', purpose: 'Reorder alerts, tool tracking, serial numbers, and full audit ledger.', permission: 'inventory.read' },
    ],
    roles: [
      { role: 'Inventory Manager / Store Manager', responsibilities: 'Verify GRNs, issue/return materials, run stock adjustments, and manage tools.' },
      { role: 'Technician / Service Manager', responsibilities: 'Request spares for field jobs and return unused parts.' },
    ],
    bestPractices: [
      'Always post stock adjustments with clear reason codes rather than bypassing the Stock Ledger.',
      'Inspect returned field parts in Material Return & Inspection before marking them restockable.',
    ],
  },
  {
    id: 'purchases',
    chapterNumber: '10',
    title: 'Purchase Management',
    shortLabel: 'Purchases',
    tagline: 'PR approvals, RFQs, supplier quotations, comparison, POs, GRN, and vendor invoices.',
    overview:
      'Purchase Management handles the entire procurement lifecycle for Revotek Elevators: Purchase Request -> Approval -> RFQ -> Supplier Quotations -> Quotation Comparison -> Purchase Order -> Goods Receipt (GRN) -> Supplier Invoice Verification -> Returns -> Closure.',
    howItWorks: [
      'Teams raise a Purchase Request (PR) for required spares or expenses, which routes through budget-checked Approvals.',
      'Approved PRs convert into RFQs sent to Suppliers; received Supplier Quotations are evaluated side-by-side in Quotation Comparison to select the optimal vendor and generate a Purchase Order (PO).',
      'Upon delivery, Store teams record Goods Receipts (GRN), Finance verifies Supplier Invoices against PO/GRN quantities, and supplier payments/returns close the cycle.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Raise & Approve Purchase Request',
        actorRole: 'Requester / Department & Purchase Manager',
        description: 'Submit PR items with justification and route for approval against purchase budgets.',
        output: 'Approved PR ready for sourcing.',
      },
      {
        stepNumber: 2,
        title: 'Issue RFQ & Compare Quotations',
        actorRole: 'Purchase Executive / Manager',
        description: 'Send RFQs to approved suppliers, record quotes, and compare price/delivery terms.',
        output: 'Selected winning supplier quote.',
      },
      {
        stepNumber: 3,
        title: 'Issue & Approve Purchase Order',
        actorRole: 'Purchase Manager',
        description: 'Convert selected quote into an official PO with tax/GST terms and approve.',
        output: 'Confirmed PO issued to supplier.',
      },
      {
        stepNumber: 4,
        title: 'Receive Goods (GRN) & Verify Invoice',
        actorRole: 'Store Manager / Accountant',
        description: 'Record Goods Receipt quantities in store, verify Supplier Invoice, and handle Purchase Returns if defective.',
        output: 'Stock updated in Inventory and payable queued in Finance.',
      },
    ],
    connections: [
      {
        targetModuleId: 'inventory',
        targetModuleTitle: 'Inventory Management',
        direction: 'bidirectional',
        relationLabel: 'Replenishment & GRN Stock Update',
        details: 'Low stock triggers PRs; accepted Goods Receipts immediately credit Inventory stock.',
      },
      {
        targetModuleId: 'finance',
        targetModuleTitle: 'Finance Management',
        direction: 'outbound',
        relationLabel: 'Vendor Payables & Budgets',
        details: 'Feeds verified supplier invoices, debit notes/returns, and payment tracking into Finance AP.',
      },
      {
        targetModuleId: 'administration',
        targetModuleTitle: 'Administration',
        direction: 'inbound',
        relationLabel: 'Approval Workflows',
        details: 'Follows configured multi-tier approval thresholds.',
      },
      {
        targetModuleId: 'notifications',
        targetModuleTitle: 'Notification Management',
        direction: 'outbound',
        relationLabel: 'PR/PO & Invoice Alerts',
        details: 'Notifies approvers of pending PRs/POs and Finance of due vendor bills.',
      },
    ],
    screens: [
      { label: 'Purchase Dashboard & Suppliers', path: '/purchases/dashboard', purpose: 'Procurement KPIs, vendor directory, and supplier performance.', permission: 'purchases.read' },
      { label: 'Requests, Approvals & RFQs', path: '/purchases/requests', purpose: 'PR creation, manager approvals, and supplier RFQ dispatch.', permission: 'purchases.read' },
      { label: 'Quotations, Comparison & Orders', path: '/purchases/quotations', purpose: 'Quote entry, side-by-side matrix, and PO management.', permission: 'purchases.read' },
      { label: 'GRN, Invoices, Returns & Budgets', path: '/purchases/receipts', purpose: 'Three-way verification, purchase returns, and department budgets.', permission: 'purchases.read' },
    ],
    roles: [
      { role: 'Purchase Manager / Executive', responsibilities: 'Manage suppliers, RFQs, quotation comparisons, PO creation, and budgets.' },
      { role: 'Store Manager / Finance', responsibilities: 'Verify Goods Receipts and reconcile supplier invoices.' },
    ],
    bestPractices: [
      'Use Quotation Comparison before issuing high-value POs to maintain an audit trail of vendor selection.',
      'Reconcile PO, GRN, and Supplier Invoice quantities before releasing vendor payment.',
    ],
  },
  {
    id: 'finance',
    chapterNumber: '11',
    title: 'Finance Management',
    shortLabel: 'Finance',
    tagline: 'Income, expenses, invoicing, AR/AP, cash & bank, ledgers, GST, budgets, and profitability.',
    overview:
      'Finance Management provides centralized control over Revotek Elevators accounting and cash flow—covering Sales Invoices, Income & Expense tracking, Customer & Supplier Payments, Accounts Receivable & Payable, Cash & Bank accounts, Double-Entry Ledgers, Credit/Debit Notes, GST compliance, Budgets, and Recurring transactions.',
    howItWorks: [
      'Customer billing from Sales, AMC milestones, and Direct Income generates Sales Invoices and increases Accounts Receivable; recording Customer Payments settles invoices and credits the selected Cash/Bank account.',
      'Verified Purchase Supplier Invoices and operational Expenses enter Accounts Payable; recording Supplier Payments debits Cash/Bank. Journal/Ledger entries, Credit/Debit Notes, and GST reports keep books compliant and feed executive profitability metrics.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Configure Accounts, GST & Budgets',
        actorRole: 'Finance Manager / Accountant',
        description: 'Set up bank/cash accounts, chart of accounts, tax/GST rates, and department budgets.',
        output: 'Accounting foundation ready for transactions.',
      },
      {
        stepNumber: 2,
        title: 'Manage Sales Invoices & Receivables',
        actorRole: 'Accountant',
        description: 'Issue sales/AMC invoices, track aging receivables, and record customer payment receipts.',
        output: 'Settled AR balances and updated bank/cash liquidity.',
      },
      {
        stepNumber: 3,
        title: 'Verify Expenses, Supplier Bills & Payables',
        actorRole: 'Accountant / Finance Manager',
        description: 'Approve operational expenses, reconcile vendor invoices, and disburse supplier payments.',
        output: 'Controlled payables and accurate project cost tracking.',
      },
      {
        stepNumber: 4,
        title: 'Reconcile Ledgers, GST & Financial Reports',
        actorRole: 'Finance Manager',
        description: 'Review general ledger entries, credit/debit notes, GST summaries, and P&L profitability.',
        output: 'Audit-ready financial statements feeding the CEO Dashboard.',
      },
    ],
    connections: [
      {
        targetModuleId: 'customers',
        targetModuleTitle: 'Customer Management',
        direction: 'bidirectional',
        relationLabel: 'Sales Invoicing & AR',
        details: 'Bills customers for elevator projects/AMC and tracks customer outstanding balances.',
      },
      {
        targetModuleId: 'amc',
        targetModuleTitle: 'AMC Management',
        direction: 'inbound',
        relationLabel: 'AMC Milestone Billing',
        details: 'Converts recurring AMC billing milestones into sales invoices.',
      },
      {
        targetModuleId: 'purchases',
        targetModuleTitle: 'Purchase Management',
        direction: 'inbound',
        relationLabel: 'Vendor Bills & AP',
        details: 'Tracks approved supplier invoices, purchase returns, and vendor payments.',
      },
      {
        targetModuleId: 'payroll',
        targetModuleTitle: 'Payroll Management',
        direction: 'inbound',
        relationLabel: 'Salary Disbursements',
        details: 'Captures monthly payroll expense and bank payout totals.',
      },
      {
        targetModuleId: 'dashboard',
        targetModuleTitle: 'Dashboard & Executive Analytics',
        direction: 'outbound',
        relationLabel: 'CEO Financial KPIs',
        details: 'Powers Monthly Revenue, Monthly Expenses, and Outstanding Payments KPIs.',
      },
    ],
    screens: [
      { label: 'Finance Dashboard & Accounting', path: '/finance/dashboard', purpose: 'Cash flow summary, P&L snapshot, and double-entry ledgers.', permission: 'finance.read' },
      { label: 'Sales Invoices, Income & Receivables', path: '/finance/sales-invoices', purpose: 'Customer billing, collections, and AR aging.', permission: 'invoices.read' },
      { label: 'Expenses, Supplier Payments & Payables', path: '/finance/expenses', purpose: 'Expense approvals, vendor settlements, and AP tracking.', permission: 'expenses.read' },
      { label: 'Cash/Bank, GST, Notes & Budgets', path: '/finance/cash-bank', purpose: 'Treasury accounts, GST returns, credit/debit notes, and budgets.', permission: 'finance.read' },
    ],
    roles: [
      { role: 'Finance Manager', responsibilities: 'Oversee ledgers, bank details, approvals, GST compliance, budgets, and settings.' },
      { role: 'Accountant', responsibilities: 'Post invoices, record customer/supplier payments, process expenses, and reconcile accounts.' },
    ],
    bestPractices: [
      'Protect sensitive bank account details with `finance.account.bank_details` permission.',
      'Use Credit Notes and Debit Notes for post-invoice adjustments rather than editing finalized invoices.',
    ],
  },
  {
    id: 'notifications',
    chapterNumber: '12',
    title: 'Notification Management',
    shortLabel: 'Notifications',
    tagline: 'Real-time SSE in-app bell, Email/SMS/WhatsApp templates, rules, scheduling, and delivery logs.',
    overview:
      'Notification Management is the centralized messaging hub for the entire ERP. It streams live in-app alerts via Server-Sent Events (SSE) to the header notification bell and orchestrates email, scheduled reminders, customizable templates, automated rules, and retry/delivery tracking.',
    howItWorks: [
      'When key business events occur (leave submitted, task overdue, AMC expiring, low stock, PR approval, invoice overdue, report scheduled), ERP modules emit notifications into the centralized notification service.',
      'Rules & Templates determine recipients, channel, priority, and deduplication windows, while users manage personal read states, archives, and channel preferences cleanly.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Configure Templates & Trigger Rules',
        actorRole: 'System Admin / Notification Manager',
        description: 'Define message templates, alert priorities, and automated module reminder rules.',
        output: 'Standardized notification rules active across ERP modules.',
      },
      {
        stepNumber: 2,
        title: 'Deliver Real-Time & Scheduled Alerts',
        actorRole: 'Notification Engine',
        description: 'Stream live alerts to user Header Bell via SSE and send emails/scheduled dispatches.',
        output: 'Timely delivery recorded in Delivery Logs.',
      },
      {
        stepNumber: 3,
        title: 'Monitor Failed Deliveries & User Preferences',
        actorRole: 'Users / Admin',
        description: 'Users mark read/archive and customize preferences; admins inspect or retry failed jobs.',
        output: 'High delivery reliability and zero alert fatigue.',
      },
    ],
    connections: [
      {
        targetModuleId: 'hr',
        targetModuleTitle: 'HR Management',
        direction: 'inbound',
        relationLabel: 'Leave & Lifecycle Alerts',
        details: 'Delivers leave requests, approvals, and onboarding/exit reminders.',
      },
      {
        targetModuleId: 'tasks',
        targetModuleTitle: 'Task Management',
        direction: 'inbound',
        relationLabel: 'Task Assignment & SLA Alerts',
        details: 'Notifies assignees of new tasks and overdue escalations.',
      },
      {
        targetModuleId: 'amc',
        targetModuleTitle: 'AMC Management',
        direction: 'inbound',
        relationLabel: 'Contract Expiry Reminders',
        details: 'Fires upcoming AMC renewal and visit notifications.',
      },
      {
        targetModuleId: 'purchases',
        targetModuleTitle: 'Purchase & Finance',
        direction: 'inbound',
        relationLabel: 'Approval & Payment Alerts',
        details: 'Routes PR/PO approvals and overdue invoice alerts.',
      },
      {
        targetModuleId: 'reports',
        targetModuleTitle: 'Reports',
        direction: 'bidirectional',
        relationLabel: 'Scheduled Report Delivery',
        details: 'Delivers scheduled report exports and monitors delivery status.',
      },
    ],
    screens: [
      { label: 'All & My Notifications', path: '/notifications', purpose: 'Personal inbox, unread filtering, and archive actions.', permission: undefined },
      { label: 'Templates, Rules & Scheduled', path: '/notifications/templates', purpose: 'Configure alert templates, automation rules, and scheduled sends.', permission: 'notifications.manage' },
      { label: 'Delivery Logs, Failed & Settings', path: '/notifications/delivery-logs', purpose: 'Audit delivery health, retry failures, and set preferences.', permission: 'notifications.manage' },
    ],
    roles: [
      { role: 'All ERP Users', responsibilities: 'Read, archive, and configure personal notification preferences.' },
      { role: 'System Admin', responsibilities: 'Manage templates, rules, delivery logs, and retry failed dispatches.' },
    ],
    bestPractices: [
      'Configure personal channel preferences in Notification Settings to receive critical alerts without noise.',
    ],
  },
  {
    id: 'reports',
    chapterNumber: '13',
    title: 'Report Management & BI',
    shortLabel: 'Reports',
    tagline: 'Centralized report library, dynamic viewer, no-code custom builder, scheduling, and PDF/Excel/CSV exports.',
    overview:
      'Report Management provides self-service business intelligence across every Revotek ERP module. Users can browse pre-built operational and CEO reports, run dynamic date/entity filters, build custom reports without code, schedule automated email deliveries, share saved reports, and download branded PDF, Excel, or CSV files.',
    howItWorks: [
      'Every report runs through RBAC-enforced data adapters that restrict rows and columns to what the user is permitted to see.',
      'Users can execute reports live in the Dynamic Report Viewer, export branded multi-sheet Excel/PDF/CSV outputs, save personal filter presets, or create custom reports and recurring email schedules.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Browse Library or Module Hub',
        actorRole: 'Authorized User',
        description: 'Open Report Library, CEO Reports, or any module-specific hub (HR, Finance, AMC, etc.).',
        output: 'Selected report ready for execution.',
      },
      {
        stepNumber: 2,
        title: 'Apply Filters & Execute',
        actorRole: 'Authorized User',
        description: 'Filter by date range, department, status, or customer and inspect live charts/tables.',
        output: 'Filtered live dataset preview.',
      },
      {
        stepNumber: 3,
        title: 'Export, Share or Schedule',
        actorRole: 'Manager / Analyst',
        description: 'Download PDF/Excel/CSV, share with colleagues, or configure recurring Scheduled Reports.',
        output: 'Branded export logged in Export & Execution History.',
      },
    ],
    connections: [
      {
        targetModuleId: 'dashboard',
        targetModuleTitle: 'Dashboard & Executive Analytics',
        direction: 'bidirectional',
        relationLabel: 'Executive BI & Drilldown',
        details: 'Complements dashboard overview charts with deep tabular and exportable reports.',
      },
      {
        targetModuleId: 'notifications',
        targetModuleTitle: 'Notification Management',
        direction: 'outbound',
        relationLabel: 'Scheduled Email Delivery',
        details: 'Sends recurring scheduled report attachments to designated recipients.',
      },
      {
        targetModuleId: 'administration',
        targetModuleTitle: 'Administration',
        direction: 'outbound',
        relationLabel: 'Export Monitoring & Branding',
        details: 'Uses company branding from Company Settings and logs export jobs for admin audit.',
      },
    ],
    screens: [
      { label: 'Report Dashboard & All Reports', path: '/reports/dashboard', purpose: 'Central catalog, favorites, and module report hubs.', permission: 'reports.dashboard.view' },
      { label: 'CEO Business Reports', path: '/reports/ceo', purpose: 'Executive financial and multi-domain scorecards.', permission: 'finance.read' },
      { label: 'Custom Report Builder', path: '/reports/builder', purpose: 'No-code builder for custom columns, filters, and groupings.', permission: 'reports.custom.create' },
      { label: 'Scheduled, Shared & History', path: '/reports/schedules', purpose: 'Automated delivery schedules, sharing governance, and export logs.', permission: 'reports.list.view' },
    ],
    roles: [
      { role: 'Department Managers & Analysts', responsibilities: 'Run module reports, export PDF/Excel/CSV, and build custom views.' },
      { role: 'CEO / Finance Manager', responsibilities: 'Review CEO Business Reports and configure global report settings.' },
    ],
    bestPractices: [
      'Save commonly used date/department filter combinations as Saved Filters to avoid re-selecting them weekly.',
    ],
  },
  {
    id: 'administration',
    chapterNumber: '14',
    title: 'Administration & Security Governance',
    shortLabel: 'Administration',
    tagline: 'Users, RBAC roles & permission matrix, approval workflows, audit logs, security, and company settings.',
    overview:
      'Administration governs platform security, identity management, organizational hierarchy, approval workflows, immutable audit logs, active sessions, backups, system health, feature flags, and corporate branding/company settings across the entire Revotek ERP.',
    howItWorks: [
      'Administrators manage user accounts, map users to granular RBAC Roles (using the Permission Matrix), configure Security Settings (password/lockout policies, session controls), and review Login History & Audit Logs.',
      'Company Settings defines the official logo, legal name, GSTIN/PAN/CIN, currency (INR), and working calendar—which propagate automatically to login screens, headers, invoices, and PDF exports.',
    ],
    workflowSteps: [
      {
        stepNumber: 1,
        title: 'Configure Company & System Settings',
        actorRole: 'CEO / System Admin',
        description: 'Upload brand logo, legal GST/PAN details, timezone, and system feature flags.',
        output: 'Consistent corporate identity and global defaults applied across modules.',
      },
      {
        stepNumber: 2,
        title: 'Manage Users, Roles & Access Requests',
        actorRole: 'System Admin',
        description: 'Create ERP accounts, assign RBAC roles, review Permission Matrix, and approve temporary access requests.',
        output: 'Least-privilege access enforced across frontend and backend APIs.',
      },
      {
        stepNumber: 3,
        title: 'Configure Workflows & Monitor Audit/Health',
        actorRole: 'System Admin',
        description: 'Tune approval workflows, inspect field-level Audit Logs, active sessions, backups, and System Health.',
        output: 'Secure, compliant, and observable enterprise ERP operation.',
      },
    ],
    connections: [
      {
        targetModuleId: 'hr',
        targetModuleTitle: 'HR Management',
        direction: 'bidirectional',
        relationLabel: 'User Accounts & Org Tree',
        details: 'Connects ERP login accounts and reporting hierarchy with HR employee profiles.',
      },
      {
        targetModuleId: 'purchases',
        targetModuleTitle: 'Purchases & Finance',
        direction: 'outbound',
        relationLabel: 'Approval Workflows & GST Identity',
        details: 'Supplies approval routing rules and official GSTIN/legal billing details.',
      },
      {
        targetModuleId: 'reports',
        targetModuleTitle: 'Reports',
        direction: 'outbound',
        relationLabel: 'Branding & Audit Export Monitor',
        details: 'Provides corporate logo/header branding for PDFs and tracks export activity.',
      },
    ],
    screens: [
      { label: 'Admin Dashboard & System Health', path: '/admin/dashboard', purpose: 'Security posture, DB health, backups, and feature flags.', permission: 'admin.read' },
      { label: 'Users, Roles & Permission Matrix', path: '/admin/users', purpose: 'Identity lifecycle, role cloning, and granular permission matrix.', permission: 'users.read' },
      { label: 'Audit Logs, Sessions & Security', path: '/admin/audit-logs', purpose: 'Diff-level audit trail, login alerts, and active session revocation.', permission: 'audit_logs.read' },
      { label: 'Company & System Settings', path: '/admin/company-settings', purpose: 'Revotek branding, GST/PAN/CIN, working days, and global policies.', permission: 'settings.read' },
    ],
    roles: [
      { role: 'CEO / Super Admin & System Admin', responsibilities: 'Full governance over users, roles, security policies, audit logs, backups, and settings.' },
    ],
    bestPractices: [
      'Clone existing system roles when creating custom permissions instead of modifying core system role codes.',
      'Periodically review Login History and Active Sessions to revoke stale or suspicious sessions.',
    ],
  },
];

export function getGuidanceChapterById(moduleId?: string | null): GuidanceModuleChapter {
  const normalized = moduleId?.trim().toLowerCase();
  return (
    GUIDANCE_BOOK_CHAPTERS.find((chapter) => chapter.id === normalized) ??
    GUIDANCE_BOOK_CHAPTERS[0]!
  );
}
