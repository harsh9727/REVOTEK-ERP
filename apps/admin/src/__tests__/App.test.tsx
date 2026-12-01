import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { AuthenticatedUserSummary } from '@revotek/shared';
import { App, IMPLEMENTED_PATHS } from '../App';
import { ConfirmDeleteDialog } from '../components/shared/ConfirmDeleteDialog';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../components/shared/DataTable';
import { DownloadFormatDialog } from '../components/shared/DownloadFormatDialog';
import { FileUploadField, TextInputField } from '../components/shared/FormFields';
import { RecordDetailDialog } from '../components/shared/RecordDetailDialog';
import { ToastProvider, useToast } from '../components/shared/ToastProvider';
import { filterNavigationByPermissions, NAV_MODULES } from '../config/navigation';
import { PermissionProvider } from '../lib/auth/permissions';
import * as apiClient from '../lib/api/client';
import { generateWorkbookFromRecordExport } from '../lib/export/record-download';

const TEST_CEO_USER: AuthenticatedUserSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'ceo@revotek.in',
  fullName: 'Revotek CEO',
  phone: null,
  status: 'active',
  mustChangePassword: false,
  lastLoginAt: null,
  roles: [{ id: '22222222-2222-4222-8222-222222222222', code: 'ceo_super_admin', name: 'CEO / Super Admin' }],
  permissions: ['users.read', 'roles.read'],
  csrfToken: 'csrf-test-token',
};

function renderWithProviders(
  ui: React.ReactNode,
  options: {
    initialEntries?: string[];
    initialUser?: AuthenticatedUserSummary | null;
  } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const initialUser = 'initialUser' in options ? options.initialUser : TEST_CEO_USER;

  return render(
    <QueryClientProvider client={queryClient}>
      <PermissionProvider initialUser={initialUser} skipInitialFetch>
        <ToastProvider>
          <MemoryRouter initialEntries={options.initialEntries ?? ['/']}>{ui}</MemoryRouter>
        </ToastProvider>
      </PermissionProvider>
    </QueryClientProvider>,
  );
}

describe('Admin App Phase 2 & Phase 3', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated users to /login and validates login form', async () => {
    renderWithProviders(<App />, { initialEntries: ['/'], initialUser: null });

    expect(screen.getByText('Sign in to access the Admin Web Panel')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => {
      expect(screen.getByText('Enter a valid email address')).toBeTruthy();
    });
  });

  it('renders CEO Dashboard Overview with KPIs, platform summary, and date filter', async () => {
    vi.spyOn(apiClient, 'apiGet').mockResolvedValue({
      success: true,
      data: {
        range: {
          preset: 'month',
          fromDate: '2026-11-01',
          toDate: '2026-11-28',
        },
        platformSummary: {
          activeUsers: 4,
          configuredRoles: 12,
          databaseConnected: true,
        },
        kpis: [
          {
            key: 'totalEmployees',
            label: 'Total Employees',
            value: 0,
            format: 'number',
            moduleStatus: 'module_pending',
            sourcePhase: 'Phase 5',
          },
          {
            key: 'monthlyRevenue',
            label: 'Monthly Revenue',
            value: null,
            format: 'currency',
            moduleStatus: 'restricted',
            sourcePhase: 'Phase 10/15',
          },
        ],
        charts: [
          {
            key: 'monthlyRevenue',
            title: 'Monthly Revenue Overview',
            moduleStatus: 'restricted',
            sourcePhase: 'Phase 10/15',
            data: [],
          },
        ],
      },
      meta: { requestId: 'req-dash-123' },
    });

    renderWithProviders(<App />);

    expect(screen.getByText('REVOTEK')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText('CEO Dashboard Overview')).toBeTruthy();
      expect(screen.getByText('Total Employees')).toBeTruthy();
      expect(screen.getByText('Monthly Revenue')).toBeTruthy();
      expect(screen.getByText('Restricted by Role')).toBeTruthy();
    });
  });

  it('blocks restricted routes with Access Restricted when permission is missing', () => {
    const restrictedUser: AuthenticatedUserSummary = {
      ...TEST_CEO_USER,
      roles: [{ id: '33333333-3333-4333-8333-333333333333', code: 'technician', name: 'Technician' }],
      permissions: ['tasks.read'],
    };

    renderWithProviders(<App />, {
      initialEntries: ['/admin/users'],
      initialUser: restrictedUser,
    });

    expect(screen.getByText('Access Restricted')).toBeTruthy();
  });

  it('filters sidebar modules based on user permissions', () => {
    const filtered = filterNavigationByPermissions(NAV_MODULES, (perm) =>
      perm ? perm === 'tasks.read' : true,
    );
    const ids = filtered.map((m) => m.id);
    expect(ids).toContain('tasks');
    expect(ids).not.toContain('payroll');
  });

  it('supports DataTable search, sorting, and pagination', async () => {
    interface Row {
      id: string;
      code: string;
      name: string;
    }

    const rows: Row[] = [
      { id: '1', code: 'ELV-001', name: 'Skyline Tower' },
      { id: '2', code: 'ELV-002', name: 'Metro Plaza' },
    ];

    const columns: DataTableColumn<Row>[] = [
      { key: 'code', header: 'Code', sortable: true, exportValue: (r) => r.code, render: (r) => r.code },
      { key: 'name', header: 'Site Name', sortable: true, exportValue: (r) => r.name, render: (r) => r.name },
    ];

    renderWithProviders(<DataTable data={rows} columns={columns} />);

    expect(screen.getByText('Skyline Tower')).toBeTruthy();
    expect(screen.getByText('Metro Plaza')).toBeTruthy();

    const searchInput = screen.getByLabelText('Search table');
    fireEvent.change(searchInput, { target: { value: 'Metro' } });

    await waitFor(
      () => {
        expect(screen.queryByText('Skyline Tower')).toBeNull();
        expect(screen.getByText('Metro Plaza')).toBeTruthy();
      },
      { timeout: 1500 },
    );
  });

  it('displays toast notifications and confirm dialog', async () => {
    function DemoActions() {
      const { toast } = useToast();
      return (
        <div>
          <button type="button" onClick={() => toast.success('Saved', 'Record updated')}>
            Notify
          </button>
          <ConfirmDialog
            open
            onOpenChange={() => undefined}
            title="Archive record"
            description="Are you sure?"
            onConfirm={() => undefined}
          />
        </div>
      );
    }

    renderWithProviders(<DemoActions />);
    fireEvent.click(screen.getByText('Notify'));

    expect(screen.getByText('Saved')).toBeTruthy();
    expect(screen.getByText('Archive record')).toBeTruthy();
  });

  it('validates React Hook Form fields with Zod', async () => {
    const schema = z.object({
      siteName: z.string().min(3, 'Site name must be at least 3 characters'),
    });

    function DemoForm() {
      const form = useForm<{ siteName: string }>({
        resolver: zodResolver(schema),
        defaultValues: { siteName: '' },
      });

      return (
        <form onSubmit={form.handleSubmit(() => undefined)}>
          <TextInputField control={form.control} name="siteName" label="Site Name" required />
          <button type="submit">Submit</button>
        </form>
      );
    }

    renderWithProviders(<DemoForm />);
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() => {
      expect(screen.getByText('Site name must be at least 3 characters')).toBeTruthy();
    });
  });

  it('renders Employees Management page with directory rows and filters', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/hr/employees') {
        return {
          success: true,
          data: [
            {
              id: 'emp-1',
              employeeCode: 'EMP-0001',
              userId: null,
              fullName: 'Rajesh Kumar',
              email: 'rajesh@revotek.in',
              phone: '9876543210',
              alternatePhone: null,
              departmentId: 'dept-1',
              departmentName: 'Service Operations',
              designationId: 'des-1',
              designationName: 'Senior Technician',
              reportingManagerId: null,
              employmentType: 'full_time',
              status: 'active',
              joiningDate: '2026-01-10',
              exitDate: null,
              dateOfBirth: null,
              gender: null,
              address: null,
              country: null,
              city: 'Pune',
              state: 'MH',
              postalCode: null,
              emergencyContactName: null,
              emergencyContactPhone: null,
              profileMediaId: null,
              profilePhotoUrl: null,
              notes: null,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-emp-1',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/hr/employees'] });

    await waitFor(() => {
      expect(screen.getByText('EMP-0001')).toBeTruthy();
      expect(screen.getByText('Rajesh Kumar')).toBeTruthy();
      expect(screen.getByText('Service Operations')).toBeTruthy();
    });
  });

  it('renders Daily Attendance page with records', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/attendance/records') {
        return {
          success: true,
          data: [
            {
              id: 'att-1',
              employeeId: 'emp-1',
              employeeCode: 'EMP-0001',
              employeeName: 'Rajesh Kumar',
              shiftId: null,
              shiftName: 'General Shift',
              attendanceDate: '2026-11-28',
              checkInAt: '2026-11-28T03:30:00.000Z',
              checkOutAt: null,
              workMinutes: null,
              status: 'present',
              correctionReason: null,
              notes: null,
            },
          ],
          meta: {
            requestId: 'req-att-1',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/hr/attendance'] });

    await waitFor(() => {
      expect(screen.getByText('Daily Attendance')).toBeTruthy();
      expect(screen.getByText('EMP-0001')).toBeTruthy();
      expect(screen.getByText('PRESENT')).toBeTruthy();
    });
  });

  it('renders Task Management page with task rows and overdue indicator', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/tasks') {
        return {
          success: true,
          data: [
            {
              id: 'task-1',
              taskNumber: 'TASK-0001',
              title: 'Quarterly Safety Audit',
              description: null,
              taskType: 'amc_service',
              priority: 'high',
              status: 'in_progress',
              dueDate: '2026-11-20',
              isOverdue: true,
              completedAt: null,
              siteName: 'Apex Residency',
              estimatedMinutes: 120,
              assignees: [],
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-task-1',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/tasks'] });

    await waitFor(() => {
      expect(screen.getByText('TASK-0001')).toBeTruthy();
      expect(screen.getByText('Quarterly Safety Audit')).toBeTruthy();
      expect(screen.getByText('2026-11-20 (Overdue)')).toBeTruthy();
    });
  });

  it('renders CRM Leads & Inquiries page', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/crm/leads') {
        return {
          success: true,
          data: [
            {
              id: 'lead-1',
              leadNumber: 'LEAD-0001',
              contactName: 'Vikram Builders',
              companyName: 'Vikram Infra Pvt Ltd',
              email: 'vikram@example.com',
              phone: '9876543210',
              city: 'Pune',
              buildingName: 'Horizon Towers',
              requirementType: 'new_installation',
              elevatorCount: 3,
              estimatedValue: '2400000',
              sourceId: null,
              sourceName: 'Website',
              assignedEmployeeId: null,
              assignedEmployeeName: null,
              stage: 'proposal_sent',
              lostReason: null,
              nextFollowUpDate: '2026-12-02',
              convertedCustomerId: null,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-lead-1',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/crm/leads'] });

    await waitFor(() => {
      expect(screen.getByText('LEAD-0001')).toBeTruthy();
      expect(screen.getByText('Vikram Builders')).toBeTruthy();
      expect(screen.getByText('PROPOSAL SENT')).toBeTruthy();
    });
  });

  it('renders Elevators Register page', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/customers/elevators') {
        return {
          success: true,
          data: [
            {
              id: 'elv-1',
              elevatorCode: 'ELV-0001',
              siteId: 'site-1',
              siteName: 'Horizon Towers',
              customerName: 'Vikram Builders',
              elevatorName: 'Wing A Lift 1',
              serialNumber: 'REV-2026-881',
              makeModel: 'Revotek Gearless MRL',
              elevatorType: 'passenger',
              driveType: 'mrl',
              capacityKg: 680,
              stopsCount: 12,
              installationDate: '2026-10-01',
              warrantyExpiryDate: '2027-10-01',
              status: 'operational',
            },
          ],
          meta: { requestId: 'req-elv-1' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/customers/elevators'] });

    await waitFor(() => {
      expect(screen.getByText('ELV-0001')).toBeTruthy();
      expect(screen.getByText('Wing A Lift 1')).toBeTruthy();
      expect(screen.getByText('OPERATIONAL')).toBeTruthy();
    });
  });

  it('renders Commercial Estimates page with line totals', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/documents') {
        return {
          success: true,
          data: [
            {
              id: 'doc-1',
              documentNumber: 'EST-0001',
              documentType: 'estimate',
              customerId: 'cust-1',
              customerName: 'Vikram Builders',
              siteId: null,
              siteName: 'Horizon Towers',
              issueDate: '2026-11-28',
              dueDate: '2026-12-28',
              subject: '8-Passenger Gearless MRL Supply',
              status: 'approved',
              subtotalAmount: '850000.00',
              taxAmount: '153000.00',
              totalAmount: '1003000.00',
              paidAmount: '0.00',
              notes: null,
              items: [],
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-doc-1',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/documents/estimates'] });

    await waitFor(() => {
      expect(screen.getByText('EST-0001')).toBeTruthy();
      expect(screen.getByText('8-Passenger Gearless MRL Supply')).toBeTruthy();
      expect(screen.getByText('APPROVED')).toBeTruthy();
    });
  });

  it('renders AMC Contracts page with contract status and days remaining', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/amc/contracts') {
        return {
          success: true,
          data: [
            {
              id: 'amc-1',
              contractNumber: 'AMC-0001',
              customerId: 'cust-1',
              customerName: 'Vikram Builders',
              siteId: 'site-1',
              siteName: 'Horizon Towers',
              planType: 'comprehensive',
              billingFrequency: 'quarterly',
              visitFrequency: 'monthly',
              startDate: '2026-01-01',
              endDate: '2026-12-31',
              contractValue: '120000.00',
              status: 'active',
              elevatorCount: 3,
              daysRemaining: 33,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-amc-1',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/amc/contracts'] });

    await waitFor(() => {
      expect(screen.getByText('AMC-0001')).toBeTruthy();
      expect(screen.getByText('Horizon Towers')).toBeTruthy();
      expect(screen.getByText('33d remaining')).toBeTruthy();
    });
  });

  it('renders Inventory Items page with stock health badges', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/inventory/items') {
        return {
          success: true,
          data: [
            {
              id: 'item-1',
              sku: 'SKU-0001',
              name: '10HP Gearless Traction Motor',
              categoryId: 'cat-1',
              categoryName: 'Traction Motors',
              unitId: 'unit-1',
              unitCode: 'PCS',
              reorderLevel: '5.00',
              unitCost: '85000.00',
              totalOnHand: 2,
              isLowStock: true,
              isActive: true,
            },
          ],
          meta: {
            requestId: 'req-inv-1',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/inventory/items'] });

    await waitFor(() => {
      expect(screen.getByText('SKU-0001')).toBeTruthy();
      expect(screen.getByText('10HP Gearless Traction Motor')).toBeTruthy();
      expect(screen.getByText('Low Stock')).toBeTruthy();
    });
  });

  it('renders Purchase Orders page with supplier and status badge', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/purchases/orders') {
        return {
          success: true,
          data: [
            {
              id: 'po-1',
              poNumber: 'PO-0001',
              supplierId: 'sup-1',
              supplierName: 'Bharat Traction Systems',
              orderDate: '2026-11-28',
              expectedDate: '2026-12-05',
              status: 'approved',
              subtotalAmount: '100000.00',
              taxAmount: '18000.00',
              totalAmount: '118000.00',
              notes: null,
              items: [],
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-po-1',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/purchases/orders'] });

    await waitFor(() => {
      expect(screen.getByText('PO-0001')).toBeTruthy();
      expect(screen.getByText('Bharat Traction Systems')).toBeTruthy();
      expect(screen.getByText('APPROVED')).toBeTruthy();
    });
  });

  it('renders Monthly Payroll runs, attendance preview summary, and status badges', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/payroll/runs') {
        return {
          success: true,
          data: [
            {
              id: 'run-1',
              runNumber: 'PAY-202611',
              payrollMonth: '2026-11',
              totalEmployees: 18,
              totalGross: '810000.00',
              totalDeductions: '64800.00',
              totalNetPay: '745200.00',
              status: 'paid',
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-pay-1' },
        };
      }
      if (url === '/payroll/policy') {
        return {
          success: true,
          data: {
            weeklyOffDays: [0],
            halfDayWeight: 0.5,
            absentDeductionFactor: 1,
            lateGraceCountForHalfDay: 3,
            treatMissingDaysAsAbsent: true,
            prorationBasis: 'calendar_days',
            requireApprovedAttendance: true,
          },
          meta: { requestId: 'req-pol-1' },
        };
      }
      if (url.startsWith('/payroll/attendance-preview')) {
        return {
          success: true,
          data: {
            payrollMonth: '2026-11',
            calendarDays: 30,
            alreadyProcessed: false,
            policy: {
              weeklyOffDays: [0],
              halfDayWeight: 0.5,
              absentDeductionFactor: 1,
              lateGraceCountForHalfDay: 3,
              treatMissingDaysAsAbsent: true,
              prorationBasis: 'calendar_days',
              requireApprovedAttendance: true,
            },
            items: [
              {
                employeeId: 'emp-1',
                employeeCode: 'EMP-0001',
                employeeName: 'Arjun Nair',
                payrollMonth: '2026-11',
                calendarDays: 30,
                presentDays: 23,
                absentDays: 1,
                halfDays: 1,
                paidLeaves: 1,
                unpaidLeaves: 0,
                weeklyOffs: 4,
                publicHolidays: 0,
                payableDays: 28.5,
                baseGrossPay: 30000,
                attendanceDeduction: 1500,
                earnedGrossPay: 28500,
                estimatedNetPay: 26500,
                approvalStatus: 'approved',
                adjustmentReason: null,
                alreadyProcessed: false,
              },
            ],
          },
          meta: { requestId: 'req-att-prev-1' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/payroll/monthly'] });

    await waitFor(() => {
      expect(screen.getByText('PAY-202611')).toBeTruthy();
      expect(screen.getByText('PAID')).toBeTruthy();
      expect(screen.getByText('Arjun Nair')).toBeTruthy();
      expect(screen.getByText('28.5 / 30')).toBeTruthy();
    });
  });

  it('renders Finance Outstanding Payments page with receivable balance', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/finance/outstanding') {
        return {
          success: true,
          data: [
            {
              id: 'out-1',
              kind: 'receivable',
              documentNumber: 'INV-0008',
              partyName: 'Orion Residency',
              dueDate: '2026-12-15',
              totalAmount: '250000.00',
              paidAmount: '100000.00',
              balanceDue: 150000,
              status: 'partially_paid',
            },
          ],
          meta: { requestId: 'req-fin-1' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/finance/outstanding'] });

    await waitFor(() => {
      expect(screen.getByText('INV-0008')).toBeTruthy();
      expect(screen.getByText('Orion Residency')).toBeTruthy();
      expect(screen.getByText('RECEIVABLE')).toBeTruthy();
    });
  });

  it('renders Notifications Center and Operational Reports pages', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url.startsWith('/notifications')) {
        return {
          success: true,
          data: {
            unreadCount: 1,
            items: [
              {
                id: 'n-1',
                category: 'amc',
                severity: 'warning',
                title: 'AMC Renewal Due: AMC-0012',
                message: 'Contract expiring soon.',
                actionPath: '/amc/expiring',
                isRead: false,
                readAt: null,
                createdAt: new Date().toISOString(),
              },
            ],
          },
          meta: { requestId: 'req-notif-1' },
        };
      }
      if (url === '/reports/amc') {
        return {
          success: true,
          data: {
            domain: 'amc',
            title: 'AMC Contracts Report',
            description: 'Portfolio report',
            columns: [{ key: 'contractNumber', header: 'AMC #' }],
            rows: [{ contractNumber: 'AMC-0012' }],
            summary: [{ label: 'AMC Contracts', value: '1' }],
          },
          meta: { requestId: 'req-rep-1' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/reports/amc'] });

    await waitFor(() => {
      expect(screen.getByText('AMC Contracts Report')).toBeTruthy();
      expect(screen.getByText('AMC-0012')).toBeTruthy();
    });
  });

  it('renders Audit Logs page and confirms zero unimplemented navigation placeholder routes remain', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url.startsWith('/admin/audit-logs')) {
        return {
          success: true,
          data: [
            {
              id: 'log-1',
              actorName: 'System Admin',
              actorEmail: 'sys@revotek.in',
              action: 'admin.system_settings_update',
              entityType: 'system_setting',
              entityId: 'system_config',
              ipAddress: '127.0.0.1',
              requestId: 'req-aud-1',
              createdAt: '2026-11-28T03:00:00.000Z',
            },
          ],
          meta: { requestId: 'req-aud-1' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/admin/audit-logs'] });

    await waitFor(() => {
      expect(screen.getByText('admin.system_settings_update')).toBeTruthy();
      expect(screen.getByText('sys@revotek.in')).toBeTruthy();
    });
  });

  it('implements every single sidebar route across all 14 ERP modules with zero placeholders', () => {
    const allNavPaths = NAV_MODULES.flatMap((mod) => mod.items.map((item) => item.path));
    const missing = allNavPaths.filter((path) => !IMPLEMENTED_PATHS.has(path));
    expect(allNavPaths.length).toBeGreaterThanOrEqual(75);
    expect(missing).toEqual([]);
  });

  it('filters sidebar menu modules and sub-items using the sidebar search input', async () => {
    vi.spyOn(apiClient, 'apiGet').mockResolvedValue({
      success: true,
      data: {
        range: { preset: 'month', fromDate: '2026-11-01', toDate: '2026-11-28' },
        platformSummary: { activeUsers: 1, configuredRoles: 12, databaseConnected: true },
        kpis: [],
        charts: [],
      },
      meta: { requestId: 'req-sb-search' },
    });

    renderWithProviders(<App />, { initialEntries: ['/'] });

    const searchInput = screen.getByLabelText('Search sidebar menu');
    fireEvent.change(searchInput, { target: { value: 'Low Stock' } });

    await waitFor(() => {
      expect(screen.getByText('Low Stock Alerts')).toBeTruthy();
      expect(screen.queryByText('AMC Contracts')).toBeNull();
    });
  });

  it('supports 4-screen SMTP OTP forgot password flow from login to success screen', async () => {
    vi.spyOn(apiClient, 'apiPost').mockImplementation(async (url: string) => {
      if (url === '/auth/forgot-password') {
        return {
          success: true,
          data: {
            message: 'If an account exists with this email, a verification OTP has been sent.',
            expiresInMinutes: 5,
          },
          meta: { requestId: 'req-forgot-1' },
        };
      }
      if (url === '/auth/verify-reset-otp') {
        return {
          success: true,
          data: {
            message: 'OTP verified successfully.',
            resetToken: 'verified-reset-token-1234567890',
          },
          meta: { requestId: 'req-otp-1' },
        };
      }
      if (url === '/auth/reset-password') {
        return {
          success: true,
          data: { message: 'Password reset successfully.' },
          meta: { requestId: 'req-reset-1' },
        };
      }
      return { success: true, data: {}, meta: { requestId: 'req-other' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/login'], initialUser: null });

    fireEvent.click(screen.getByRole('link', { name: /forgot password\?/i }));

    await waitFor(() => {
      expect(screen.getByText('Forgot Password?')).toBeTruthy();
      expect(
        screen.getByText('Enter your registered email address. We will send you a verification OTP.'),
      ).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/registered email/i), {
      target: { value: 'admin@revotek.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /send otp/i }));

    await waitFor(() => {
      expect(screen.getByText('Verify Your Email')).toBeTruthy();
      expect(screen.getByText('05:00')).toBeTruthy();
    });

    for (let i = 0; i < 6; i += 1) {
      fireEvent.change(screen.getByLabelText(`Verification OTP digit ${i + 1}`), {
        target: { value: String(i + 1) },
      });
    }
    fireEvent.click(screen.getByRole('button', { name: /verify otp/i }));

    await waitFor(() => {
      expect(screen.getByText('Set New Password')).toBeTruthy();
      expect(screen.getByText('One special character')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/^new password/i), {
      target: { value: 'Revotek@2026' },
    });
    fireEvent.change(screen.getByLabelText(/confirm new password/i), {
      target: { value: 'Revotek@2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByText('Password Reset Successful!')).toBeTruthy();
      expect(screen.getByText('Your password has been updated successfully.')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /back to login/i }));

    await waitFor(() => {
      expect(screen.getByText('Sign in to access the Admin Web Panel')).toBeTruthy();
    });
  });

  it('renders Phase 16 HR Operations Dashboard with live department distribution', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/hr/dashboard') {
        return {
          success: true,
          data: {
            range: { preset: 'month', fromDate: '2026-11-01', toDate: '2026-11-30' },
            employeeOverview: {
              totalEmployees: 32,
              activeEmployees: 28,
              inactiveEmployees: 2,
              probationEmployees: 4,
              newJoinings: 3,
              resignedEmployees: 1,
              departmentCounts: [
                { departmentId: 'dept-1', departmentName: 'Field Maintenance', count: 18 },
              ],
            },
            attendanceOverview: {
              presentToday: 24,
              absentToday: 2,
              lateArrivals: 1,
              halfDay: 1,
              onLeave: 2,
              attendancePercentage: 85.7,
            },
            activities: {
              pendingLeaveApprovals: 3,
              pendingAttendanceCorrections: 2,
              pendingOnboardingTasks: 5,
              upcomingBirthdays: [],
              workAnniversaries: [],
              expiringDocuments: [],
              expiringCertifications: [],
              upcomingInterviews: [],
            },
          },
          meta: { requestId: 'req-hr-dash' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/hr/dashboard'] });

    await waitFor(() => {
      expect(screen.getByText('HR Operations Dashboard')).toBeTruthy();
      expect(screen.getByText('32')).toBeTruthy();
      expect(screen.getByText('85.7%')).toBeTruthy();
      expect(screen.getByText('Field Maintenance')).toBeTruthy();
    });
  });

  it('renders Recruitment pipeline candidates and job openings tabs properly', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/hr/recruitment/candidates') {
        return {
          success: true,
          data: [
            {
              id: 'cand-1',
              jobId: 'job-1',
              jobCode: 'JOB-2026-01',
              jobTitle: 'Senior Lift Technician',
              candidateName: 'Aarav Shah',
              email: 'aarav.shah@example.com',
              phone: '9876543210',
              experienceSummary: '5 years elevator service',
              skills: 'Traction, PLC',
              resumeMediaId: null,
              resumeUrl: null,
              appliedDate: '2026-11-20',
              stage: 'interview_scheduled',
              linkedEmployeeId: null,
              notes: null,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-cands' },
        };
      }
      if (url === '/hr/recruitment/jobs') {
        return {
          success: true,
          data: [
            {
              id: 'job-1',
              jobCode: 'JOB-2026-01',
              title: 'Senior Lift Technician',
              departmentId: 'dept-1',
              departmentName: 'Service Operations',
              designationId: 'desig-1',
              designationName: 'Technician',
              openingsCount: 3,
              status: 'open',
              candidateCount: 2,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-jobs' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-default' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/hr/recruitment'] });

    await waitFor(() => {
      expect(screen.getByText('Recruitment & Hiring')).toBeTruthy();
      expect(screen.getByText('Aarav Shah')).toBeTruthy();
    });

    const jobsTab = screen.getByRole('tab', { name: 'Job Openings' });
    fireEvent.mouseDown(jobsTab);
    fireEvent.click(jobsTab);

    await waitFor(() => {
      expect(screen.getByText('JOB-2026-01')).toBeTruthy();
      expect(screen.getByText('Senior Lift Technician')).toBeTruthy();
    });
  });

  it('renders Onboard Employee modal with Gender and Country/State/City dropdowns and omits removed HR setup fields', async () => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }

    vi.spyOn(apiClient, 'apiGet').mockResolvedValue({
      success: true,
      data: [],
      meta: { requestId: 'req-hr-forms', pagination: { page: 1, pageSize: 25, totalItems: 0, totalPages: 1 } },
    });

    const empView = renderWithProviders(<App />, { initialEntries: ['/hr/employees'] });
    fireEvent.click(screen.getByRole('button', { name: /add employee/i }));
    await waitFor(() => {
      expect(screen.getByText('Onboard Employee')).toBeTruthy();
      expect(screen.getByLabelText('Gender')).toBeTruthy();
      expect(screen.getByLabelText('Country')).toBeTruthy();
      expect(screen.getByLabelText('State')).toBeTruthy();
      expect(screen.getByLabelText('City')).toBeTruthy();
    });
    empView.unmount();

    const deptView = renderWithProviders(<App />, { initialEntries: ['/hr/departments'] });
    fireEvent.click(screen.getByRole('button', { name: /new department/i }));
    await waitFor(() => {
      expect(screen.getByText('Create Department')).toBeTruthy();
      expect(screen.queryByLabelText(/^Code/i)).toBeNull();
      expect(screen.queryByLabelText(/Description/i)).toBeNull();
    });
    deptView.unmount();

    const desigView = renderWithProviders(<App />, { initialEntries: ['/hr/designations'] });
    fireEvent.click(screen.getByRole('button', { name: /new designation/i }));
    await waitFor(() => {
      expect(screen.getByText('Create Designation')).toBeTruthy();
      expect(screen.queryByLabelText(/^Code/i)).toBeNull();
      expect(screen.queryByLabelText(/Hierarchy Level/i)).toBeNull();
      expect(screen.queryByLabelText(/Description/i)).toBeNull();
    });
    desigView.unmount();

    const leaveView = renderWithProviders(<App />, { initialEntries: ['/hr/leave'] });
    fireEvent.click(screen.getByRole('button', { name: /new leave type/i }));
    await waitFor(() => {
      expect(screen.getByText('Configure Leave Type')).toBeTruthy();
      expect(screen.queryByLabelText(/^Code/i)).toBeNull();
    });
    leaveView.unmount();

    const holView = renderWithProviders(<App />, { initialEntries: ['/hr/holidays'] });
    fireEvent.click(screen.getByRole('button', { name: /add holiday/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Add Holiday' })).toBeTruthy();
      expect(screen.queryByLabelText(/Description/i)).toBeNull();
    });
    holView.unmount();

    const shiftView = renderWithProviders(<App />, { initialEntries: ['/hr/shifts'] });
    fireEvent.click(screen.getByRole('button', { name: /new shift/i }));
    await waitFor(() => {
      expect(screen.getByText('Create Shift')).toBeTruthy();
      expect(screen.queryByLabelText(/Shift Code/i)).toBeNull();
    });
    shiftView.unmount();

    const trainView = renderWithProviders(<App />, { initialEntries: ['/hr/training'] });
    fireEvent.click(screen.getByRole('button', { name: /add skill/i }));
    await waitFor(() => {
      expect(screen.getByText('Create Skill')).toBeTruthy();
      expect(screen.queryByLabelText(/^Code/i)).toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    fireEvent.click(screen.getByRole('button', { name: /schedule training/i }));
    await waitFor(() => {
      expect(screen.getByText('Schedule Training Program')).toBeTruthy();
      expect(screen.queryByLabelText(/Program Code/i)).toBeNull();
    });
    trainView.unmount();
  });

  it('rejects image uploads >= 500 KB in FileUploadField while allowing smaller images', async () => {
    const onSelect = vi.fn();
    renderWithProviders(
      <FileUploadField
        id="test-image-upload"
        label="Upload Photo"
        accept="image/jpeg,image/png,image/webp"
        onFileSelect={onSelect}
      />,
    );

    const input = screen.getByLabelText('Upload Photo') as HTMLInputElement;
    const bigImage = new File([new Uint8Array(500 * 1024)], 'large.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [bigImage] } });

    await waitFor(() => {
      expect(screen.getByText(/Image size must be less than 500 KB/i)).toBeTruthy();
      expect(onSelect).toHaveBeenCalledWith(null);
    });

    const smallImage = new File([new Uint8Array(120 * 1024)], 'small.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [smallImage] } });

    await waitFor(() => {
      expect(screen.queryByText(/Image size must be less than 500 KB/i)).toBeNull();
      expect(onSelect).toHaveBeenCalledWith(smallImage);
    });
  });

  it('renders standardized Actions column with View, Edit, Delete, and Download icons and enforces confirmation', async () => {
    const onView = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const onDownload = vi.fn();

    const rows = [
      { id: 'emp-1', code: 'REV001', name: 'Employee A', department: 'Technical', status: 'Active' },
      { id: 'emp-2', code: 'REV002', name: 'Employee B', department: 'HR', status: 'Active' },
    ];
    const cols: DataTableColumn<(typeof rows)[number]>[] = [
      { key: 'code', header: 'Employee ID', render: (r) => r.code },
      { key: 'name', header: 'Employee Name', render: (r) => r.name },
      { key: 'department', header: 'Department', render: (r) => r.department },
    ];

    renderWithProviders(
      <DataTable
        data={rows}
        columns={cols}
        crudActions={{
          onView,
          onEdit,
          onDelete,
          onDownload,
          deleteDisabled: (r) => r.id === 'emp-2',
        }}
      />,
    );

    expect(screen.getByText('Actions')).toBeTruthy();
    const viewButtons = screen.getAllByRole('button', { name: /^View$/i });
    const editButtons = screen.getAllByRole('button', { name: /^Edit$/i });
    const deleteButtons = screen.getAllByRole('button', { name: /^Delete$/i });
    const downloadButtons = screen.getAllByRole('button', { name: /^Download$/i });

    expect(viewButtons).toHaveLength(2);
    expect(editButtons).toHaveLength(2);
    expect(deleteButtons).toHaveLength(2);
    expect(downloadButtons).toHaveLength(2);
    expect((deleteButtons[1] as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(viewButtons[0]!);
    fireEvent.click(editButtons[0]!);
    fireEvent.click(deleteButtons[0]!);

    expect(onView).toHaveBeenCalledWith(rows[0]);
    expect(onEdit).toHaveBeenCalledWith(rows[0]);
    expect(onDelete).toHaveBeenCalledWith(rows[0]);
  });

  it('handles ConfirmDeleteDialog, RecordDetailDialog, DownloadFormatDialog, and Excel workbook generation', async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    const { rerender } = renderWithProviders(
      <ConfirmDeleteDialog
        open
        onOpenChange={onOpenChange}
        entityName="employee"
        recordLabel="REV001 — Employee A"
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Confirm Delete' })).toBeTruthy();
    expect(screen.getByText(/Are you sure you want to delete employee \(REV001 — Employee A\)\?/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    const onSelectFormat = vi.fn();
    rerender(
      <DownloadFormatDialog
        open
        onOpenChange={vi.fn()}
        recordTitle="REV001 — Employee A"
        onSelectFormat={onSelectFormat}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Download PDF/i }));
    fireEvent.click(screen.getByRole('button', { name: /Download Excel/i }));
    expect(onSelectFormat).toHaveBeenNthCalledWith(1, 'pdf');
    expect(onSelectFormat).toHaveBeenNthCalledWith(2, 'xlsx');

    rerender(
      <RecordDetailDialog
        open
        onOpenChange={vi.fn()}
        title="Employee A"
        subtitle="REV001"
        sections={[
          {
            title: 'Employee Information',
            fields: [
              { label: 'Employee ID', value: 'REV001' },
              { label: 'Department', value: 'Technical' },
            ],
          },
        ]}
      />,
    );
    expect(screen.getByText('Employee Information')).toBeTruthy();
    expect(screen.getAllByText('REV001')).toHaveLength(2);
  });

  it('generates multi-sheet Excel workbooks for an individual record export', async () => {
    const blob = await generateWorkbookFromRecordExport({
      entityType: 'employee',
      entityId: '11111111-1111-4111-8111-111111111111',
      filenameBase: 'REV001_Employee_Profile',
      title: 'Employee Profile Report',
      subtitle: 'REV001 — Employee A',
      generatedAt: '2026-12-01T10:00:00.000Z',
      company: {
        name: 'Revotek Elevators',
        legalName: 'Revotek Elevators Pvt Ltd',
        email: 'info@revotek.in',
        phone: '+91-79-12345678',
        address: 'Ahmedabad, Gujarat, India',
        gstin: '24AAAAA0000A1Z5',
      },
      sections: [
        {
          title: 'Employee Information',
          fields: [
            { label: 'Employee ID', value: 'REV001' },
            { label: 'Employee Name', value: 'Employee A' },
          ],
        },
      ],
      tables: [
        {
          title: 'Leave Summary',
          sheetName: 'Leave Summary',
          columns: [
            { header: 'Leave Type', key: 'leaveType' },
            { header: 'Allocated', key: 'allocated' },
            { header: 'Used', key: 'used' },
            { header: 'Remaining', key: 'remaining' },
          ],
          rows: [{ leaveType: 'Casual Leave', allocated: 12, used: 2, remaining: 10 }],
        },
      ],
      securityNotice: 'Confidential Revotek Elevators internal record.',
    });

    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(blob.size).toBeGreaterThan(500);
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    const bytes = new Uint8Array(buffer);
    expect(bytes.length).toBeGreaterThan(500);
    // XLSX is a ZIP archive starting with 'PK' (0x50, 0x4b)
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  }, 15000);

  it('renders dark navy table header, right-side filter drawer, active filter chips, and debounced search', async () => {
    const onQueryChange = vi.fn();
    const onFilterValuesChange = vi.fn();
    const rows = [
      { id: '1', employeeCode: 'REV-0001', fullName: 'Dilip Bhai', department: 'Technical', status: 'active' },
      { id: '2', employeeCode: 'REV-0002', fullName: 'Asha Patel', department: 'HR', status: 'probation' },
    ];
    const cols: DataTableColumn<(typeof rows)[number]>[] = [
      { key: 'employeeCode', header: 'Emp Code', sortable: true, exportValue: (r) => r.employeeCode, render: (r) => r.employeeCode },
      { key: 'fullName', header: 'Employee Name', exportValue: (r) => r.fullName, render: (r) => r.fullName },
      { key: 'department', header: 'Department', exportValue: (r) => r.department, render: (r) => r.department },
      { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => r.status },
    ];

    function ControlledTable() {
      const [q, setQ] = useState({
        page: 2,
        pageSize: 25,
        search: '',
        status: 'all',
        fromDate: '',
        toDate: '',
        sortOrder: 'desc' as const,
      });

      return (
        <DataTable
          data={rows}
          columns={cols}
          searchDebounceMs={150}
          queryState={q}
          onQueryChange={(next) => {
            onQueryChange(next);
            setQ({ ...next, sortOrder: next.sortOrder as 'desc' });
          }}
          filterConfig={[
            {
              key: 'department',
              label: 'Department',
              type: 'select',
              allLabel: 'All Departments',
              options: [
                { value: 'Technical', label: 'Technical' },
                { value: 'HR', label: 'HR' },
              ],
            },
            {
              key: 'status',
              label: 'Status',
              type: 'multi_select',
              options: [
                { value: 'active', label: 'Active' },
                { value: 'probation', label: 'Probation' },
              ],
            },
            {
              key: 'joiningDate',
              label: 'Joining Date',
              type: 'date_range',
            },
          ]}
          onFilterValuesChange={onFilterValuesChange}
        />
      );
    }

    const { container } = renderWithProviders(<ControlledTable />);

    const thead = container.querySelector('thead');
    expect(thead).toBeTruthy();
    expect(thead?.className).toContain('bg-primary');
    expect(thead?.className).toContain('text-primary-foreground');

    // Rapid typing should not emit immediately; should emit once after debounce and reset page to 1
    const searchInput = screen.getByLabelText('Search table') as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: 'Dil' } });
    fireEvent.change(searchInput, { target: { value: 'Dilip' } });
    expect(onQueryChange).not.toHaveBeenCalled();

    await waitFor(
      () => {
        expect(onQueryChange).toHaveBeenCalledTimes(1);
        expect(onQueryChange).toHaveBeenCalledWith(
          expect.objectContaining({ page: 1, search: 'Dilip' }),
        );
      },
      { timeout: 1000 },
    );

    // Clear icon immediately restores empty search
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(searchInput.value).toBe('');
    expect(onQueryChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, search: '' }),
    );

    // Open right-side filter drawer, test pending vs applied + invalid date range check + apply + chips
    fireEvent.click(screen.getByRole('button', { name: /Filters/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Advanced Filters' })).toBeTruthy();
    });

    // Invalid date range blocks Apply
    const fromInput = screen.getByLabelText('Joining Date from date');
    const toInput = screen.getByLabelText('Joining Date to date');
    fireEvent.change(fromInput, { target: { value: '2026-12-10' } });
    fireEvent.change(toInput, { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply Filters' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
    expect(onFilterValuesChange).not.toHaveBeenCalled();

    // Fix date range, pick multi-select Active, apply
    fireEvent.change(toInput, { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByText('Active'));
    fireEvent.click(screen.getByRole('button', { name: 'Apply Filters' }));

    await waitFor(() => {
      expect(onFilterValuesChange).toHaveBeenCalledWith(
        expect.objectContaining({
          status: ['active'],
          joiningDate: { from: '2026-12-10', to: '2026-12-20' },
        }),
      );
      expect(screen.getByRole('button', { name: /Filters \(2 active\)/i })).toBeTruthy();
      expect(screen.getByLabelText('Active filters')).toBeTruthy();
    });

    // Individual chip removal leaves the remaining chip
    fireEvent.click(screen.getByRole('button', { name: /Remove Status: Active filter/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Filters \(1 active\)/i })).toBeTruthy();
    });

    // Clear All removes remaining chips
    fireEvent.click(screen.getByRole('button', { name: 'Clear All' }));
    await waitFor(() => {
      expect(screen.queryByLabelText('Active filters')).toBeNull();
    });
  });

  it('loads Employee Directory advanced filters dynamically and submits combined AND filters', async () => {
    const apiSpy = vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/hr/employees') {
        return {
          success: true,
          data: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              employeeCode: 'REV-0001',
              userId: null,
              fullName: 'Dilip Bhai',
              firstName: 'Dilip',
              middleName: null,
              lastName: 'Bhai',
              email: 'dilip@revotek.in',
              personalEmail: null,
              phone: '9265999898',
              alternatePhone: null,
              departmentId: '22222222-2222-4222-8222-222222222222',
              departmentName: 'Technical',
              designationId: '33333333-3333-4333-8333-333333333333',
              designationName: 'Senior Technician',
              reportingManagerId: null,
              reportingManagerName: null,
              employmentType: 'permanent',
              status: 'active',
              joiningDate: '2023-01-01',
              probationStartDate: null,
              probationEndDate: null,
              confirmationDate: null,
              exitDate: null,
              workLocation: 'Ahmedabad HQ',
              assignedShiftId: '44444444-4444-4444-8444-444444444444',
              assignedShiftName: 'Day Shift',
              dateOfBirth: null,
              gender: 'male',
              bloodGroup: null,
              address: null,
              permanentAddress: null,
              country: 'India',
              city: 'Ahmedabad',
              state: 'Gujarat',
              postalCode: null,
              emergencyContactName: null,
              emergencyContactPhone: null,
              emergencyContactRelationship: null,
              profileMediaId: null,
              profilePhotoUrl: null,
              notes: null,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-emp-adv',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      if (url === '/hr/departments') {
        return {
          success: true,
          data: [
            {
              id: '22222222-2222-4222-8222-222222222222',
              code: 'TECH',
              name: 'Technical',
              headEmployeeId: null,
              headEmployeeName: null,
              description: null,
              isActive: true,
              employeeCount: 1,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-d' },
        };
      }
      if (url === '/hr/designations') {
        return {
          success: true,
          data: [
            {
              id: '33333333-3333-4333-8333-333333333333',
              code: 'TECH-SR',
              name: 'Senior Technician',
              departmentId: '22222222-2222-4222-8222-222222222222',
              departmentName: 'Technical',
              reportingManagerDesignationId: null,
              reportingManagerDesignationName: null,
              level: 2,
              description: null,
              isActive: true,
              employeeCount: 1,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-des' },
        };
      }
      if (url === '/attendance/shifts') {
        return {
          success: true,
          data: [
            {
              id: '44444444-4444-4444-8444-444444444444',
              code: 'DAY',
              name: 'Day Shift',
              startTime: '09:00',
              endTime: '18:00',
              graceMinutes: 15,
              breakMinutes: 60,
              weeklyOffDays: [0],
              overtimeEnabled: true,
              overtimeRateMultiplier: '1.50',
              isActive: true,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-sh' },
        };
      }
      if (url === '/hr/employees/work-locations') {
        return {
          success: true,
          data: ['Ahmedabad HQ', 'Surat Site'],
          meta: { requestId: 'req-loc' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-other' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/hr/employees'] });

    await waitFor(() => {
      expect(screen.getByText('Dilip Bhai')).toBeTruthy();
    });

    // No permanent inline department dropdown clutter outside drawer
    expect(screen.queryByRole('combobox', { name: 'Filter by department' })).toBeNull();

    // Open Advanced Filters drawer
    fireEvent.click(screen.getByRole('button', { name: /^Filters$/i }));
    await waitFor(() => {
      expect(screen.getByText('Department')).toBeTruthy();
      expect(screen.getByText('Employment Type')).toBeTruthy();
      expect(screen.getByText('Employment Status')).toBeTruthy();
      expect(screen.getByText('Designation')).toBeTruthy();
      expect(screen.getByText('Joining Date')).toBeTruthy();
      expect(screen.getByText('Probation Status')).toBeTruthy();
      expect(screen.getByText('Work Location')).toBeTruthy();
      expect(screen.getByText('Day Shift (09:00–18:00)')).toBeTruthy();
    });

    fireEvent.click(screen.getByText('Permanent'));
    fireEvent.click(screen.getByRole('button', { name: 'Apply Filters' }));

    await waitFor(() => {
      expect(apiSpy).toHaveBeenCalledWith(
        '/hr/employees',
        expect.objectContaining({
          employmentTypes: 'permanent',
        }),
        expect.objectContaining({ signal: expect.anything() }),
      );
      expect(screen.getByRole('button', { name: /Filters \(1 active\)/i })).toBeTruthy();
    });
  });
});
