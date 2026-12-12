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

  it('sends a user who must change their password to the form, then back to sign in', async () => {
    const postSpy = vi
      .spyOn(apiClient, 'apiPost')
      .mockResolvedValue({ success: true, data: null, meta: { requestId: 'req-pwd' } });
    renderWithProviders(<App />, {
      initialEntries: ['/admin/users'],
      initialUser: { ...TEST_CEO_USER, mustChangePassword: true },
    });

    expect(screen.getByText('Set a new password')).toBeTruthy();
    const fill = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fill(/^current password/i, 'Temporary!Pass1');
    fill(/^new password/i, 'Replaced!Pass99');
    fill(/^confirm new password/i, 'Different!Pass99');
    fireEvent.click(screen.getByRole('button', { name: 'Change Password' }));
    await waitFor(() => expect(screen.getByText('Passwords do not match')).toBeTruthy());
    expect(postSpy).not.toHaveBeenCalled();

    fill(/^confirm new password/i, 'Replaced!Pass99');
    fireEvent.click(screen.getByRole('button', { name: 'Change Password' }));
    await waitFor(() =>
      expect(
        screen.getByText('Your password has been updated. Sign in with your new credentials.'),
      ).toBeTruthy(),
    );
    expect(postSpy).toHaveBeenCalledWith('/auth/change-password', {
      currentPassword: 'Temporary!Pass1',
      newPassword: 'Replaced!Pass99',
    });
  });

  it('shows the reason when the server refuses a password change', async () => {
    vi.spyOn(apiClient, 'apiPost').mockRejectedValue(new Error('Current password is incorrect'));
    renderWithProviders(<App />, { initialEntries: ['/change-password'] });

    for (const [label, value] of [
      [/^current password/i, 'Wrong!Pass1'],
      [/^new password/i, 'Replaced!Pass99'],
      [/^confirm new password/i, 'Replaced!Pass99'],
    ] as const) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Change Password' }));
    await waitFor(() => expect(screen.getByText('Current password is incorrect')).toBeTruthy());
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
        observe() { }
        unobserve() { }
        disconnect() { }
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
    fireEvent.click(await screen.findByRole('button', { name: /new department/i }));
    await waitFor(() => {
      expect(screen.getByText('Create Department')).toBeTruthy();
      expect(screen.queryByLabelText(/^Code/i)).toBeNull();
      expect(screen.queryByLabelText(/Description/i)).toBeNull();
    });
    deptView.unmount();

    const desigView = renderWithProviders(<App />, { initialEntries: ['/hr/designations'] });
    fireEvent.click(await screen.findByRole('button', { name: /new designation/i }));
    await waitFor(() => {
      expect(screen.getByText('Create Designation')).toBeTruthy();
      expect(screen.queryByLabelText(/^Code/i)).toBeNull();
      expect(screen.queryByLabelText(/Hierarchy Level/i)).toBeNull();
      expect(screen.queryByLabelText(/Description/i)).toBeNull();
    });
    desigView.unmount();

    const leaveView = renderWithProviders(<App />, { initialEntries: ['/hr/leave'] });
    fireEvent.click(await screen.findByRole('button', { name: /new leave type/i }));
    await waitFor(() => {
      expect(screen.getByText('Configure Leave Type')).toBeTruthy();
      expect(screen.queryByLabelText(/^Code/i)).toBeNull();
    });
    leaveView.unmount();

    const holView = renderWithProviders(<App />, { initialEntries: ['/hr/holidays'] });
    fireEvent.click(await screen.findByRole('button', { name: /add holiday/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Add Holiday' })).toBeTruthy();
      expect(screen.queryByLabelText(/Description/i)).toBeNull();
    });
    holView.unmount();

    const shiftView = renderWithProviders(<App />, { initialEntries: ['/hr/shifts'] });
    fireEvent.click(await screen.findByRole('button', { name: /new shift/i }));
    await waitFor(() => {
      expect(screen.getByText('Create Shift')).toBeTruthy();
      expect(screen.queryByLabelText(/Shift Code/i)).toBeNull();
    });
    shiftView.unmount();

    const trainView = renderWithProviders(<App />, { initialEntries: ['/hr/training'] });
    fireEvent.click(await screen.findByRole('button', { name: /add skill/i }));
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

  it('exposes all 12 Task Management & Field Service sidebar entries and renders Task Dashboard', async () => {
    const taskNav = NAV_MODULES.find((m) => m.id === 'tasks');
    expect(taskNav?.items.map((i) => i.path)).toEqual([
      '/tasks/dashboard',
      '/tasks',
      '/tasks/my',
      '/tasks/team',
      '/tasks/field-work',
      '/tasks/calendar',
      '/tasks/assignments',
      '/tasks/approvals',
      '/tasks/recurring',
      '/tasks/checklists',
      '/tasks/reports',
      '/tasks/settings',
    ]);

    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/tasks/dashboard') {
        return {
          success: true,
          data: {
            main: {
              totalTasks: 12,
              newTasks: 2,
              assignedTasks: 3,
              acceptedTasks: 1,
              inProgressTasks: 2,
              pendingTasks: 1,
              onHoldTasks: 0,
              completedTasks: 2,
              underReviewTasks: 1,
              overdueTasks: 1,
              cancelledTasks: 0,
            },
            employee: {
              assignedToMe: 4,
              completedToday: 1,
              employeesOnFieldWork: 2,
              employeesAvailable: 6,
              workload: [],
            },
            department: [
              {
                departmentId: 'd1',
                departmentName: 'Technical Service',
                totalTasks: 8,
                completedTasks: 2,
                pendingTasks: 5,
                overdueTasks: 1,
                avgCompletionMinutes: 95,
              },
            ],
            fieldWork: {
              todaysSiteVisits: 3,
              scheduledVisits: 2,
              techniciansDispatched: 1,
              techniciansCheckedIn: 2,
              workInProgress: 2,
              completedSiteVisits: 2,
              pendingCustomerConfirmation: 0,
              emergencyComplaints: 1,
              amcVisitsDue: 4,
              failedOrRescheduledVisits: 0,
            },
          },
          meta: { requestId: 'req-task-dash' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    renderWithProviders(<App />, { initialEntries: ['/tasks/dashboard'] });

    await waitFor(() => {
      expect(screen.getByText('Task & Field Service Dashboard')).toBeTruthy();
      expect(screen.getByText('Field Service Operations Snapshot')).toBeTruthy();
      expect(screen.getByText('Technical Service')).toBeTruthy();
    });
  });

  it('covers all CRM sidebar routes and renders CRM Dashboard & Enquiries Management', async () => {
    const allNavPaths = NAV_MODULES.flatMap((m) => m.items.map((i) => i.path));
    const missing = allNavPaths.filter((p) => !IMPLEMENTED_PATHS.has(p));
    expect(missing).toEqual([]);

    const crmNav = NAV_MODULES.find((m) => m.id === 'crm');
    expect(crmNav?.items.map((i) => i.path)).toEqual([
      '/crm/dashboard',
      '/crm/leads',
      '/crm/enquiries',
      '/crm/pipeline',
      '/crm/opportunities',
      '/crm/follow-ups',
      '/crm/site-visits',
      '/crm/amc-renewals',
      '/crm/communications',
      '/crm/sources',
      '/crm/lost',
      '/crm/reports',
      '/crm/settings',
    ]);

    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/crm/dashboard') {
        return {
          success: true,
          data: {
            leads: {
              total: 18,
              newCount: 4,
              contacted: 3,
              qualified: 3,
              siteVisitScheduled: 2,
              quotationSent: 2,
              negotiation: 1,
              converted: 2,
              lost: 1,
              overdueFollowUps: 2,
            },
            enquiries: { total: 9, newCount: 3, pending: 2, inProgress: 2, converted: 1, closed: 1 },
            customers: { total: 25, active: 22, newCount: 3, potential: 2, inactive: 1, amcCustomers: 15, nonAmcCustomers: 10 },
            sales: {
              totalQuotations: 8,
              quotationsSent: 3,
              quotationsPending: 1,
              quotationsApproved: 3,
              quotationsRejected: 1,
              confirmedOrders: 2,
              totalSalesValue: 4200000,
              expectedSalesValue: 6800000,
              conversionRatePercent: 25,
            },
            followUps: {
              today: 3,
              upcoming: 5,
              overdue: 2,
              completed: 12,
              byEmployee: [
                { employeeName: 'Aarav Mehta', scheduledCount: 6, completedCount: 4, overdueCount: 1 },
              ],
            },
            amc: {
              newOpportunities: 4,
              amcQuotations: 2,
              contractsWon: 1,
              contractsLost: 0,
              upcomingRenewals: 5,
            },
          },
          meta: { requestId: 'req-crm-dash' },
        };
      }
      if (url === '/crm/enquiries') {
        return {
          success: true,
          data: [
            {
              id: 'enq-1',
              enquiryNumber: 'ENQ-0001',
              enquiryDate: '2026-12-01',
              leadId: null,
              leadNumber: null,
              customerId: null,
              customerName: null,
              contactPerson: 'Meera Builders',
              contactPhone: '9825011223',
              enquiryType: 'new_installation',
              buildingType: 'commercial_building',
              floorsCount: 10,
              elevatorsCount: 2,
              elevatorCapacityKg: 680,
              elevatorSpeedMps: '1.5',
              siteLocation: 'SG Highway, Ahmedabad',
              budget: '3200000',
              expectedRequirementDate: '2027-02-01',
              description: '2 MRL lifts',
              assignedEmployeeId: null,
              assignedEmployeeName: 'Aarav Mehta',
              priority: 'high',
              stage: 'site_inspection',
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-enq-1' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    const dashRender = renderWithProviders(<App />, { initialEntries: ['/crm/dashboard'] });
    await waitFor(() => {
      expect(screen.getByText('CRM & Sales Command Dashboard')).toBeTruthy();
      expect(screen.getByText('Aarav Mehta')).toBeTruthy();
      expect(screen.getByText('Lead Funnel Breakdown')).toBeTruthy();
    });
    dashRender.unmount();

    renderWithProviders(<App />, { initialEntries: ['/crm/enquiries'] });
    await waitFor(() => {
      expect(screen.getByText('Enquiries Management')).toBeTruthy();
      expect(screen.getByText('ENQ-0001')).toBeTruthy();
      expect(screen.getByText('Meera Builders')).toBeTruthy();
    });
  });

  it('renders Customer 360 Dashboard, Customers Master & Documents Vault cleanly', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url) => {
      if (url === '/customers/dashboard') {
        return {
          success: true,
          data: {
            customers: {
              total: 40,
              active: 32,
              potential: 4,
              inactive: 2,
              onHold: 1,
              blacklisted: 1,
              archived: 0,
              newThisMonth: 5,
              newThisYear: 18,
              byType: [{ type: 'society', count: 16 }],
              byCity: [{ city: 'Ahmedabad', count: 24 }],
            },
            sitesAndElevators: {
              totalSites: 55,
              activeSites: 52,
              inactiveSites: 3,
              totalBuildings: 78,
              totalElevators: 110,
              activeElevators: 102,
              inactiveElevators: 8,
            },
            amc: {
              customersWithActiveAmc: 26,
              customersWithoutAmc: 6,
              expiringAmcCustomers: 4,
              expiredAmcCustomers: 2,
              upcomingRenewals: 5,
            },
            financial: {
              canViewFinance: true,
              totalCustomerSales: 12500000,
              totalInvoicedAmount: 8400000,
              totalReceivedAmount: 7100000,
              totalOutstandingAmount: 1300000,
              advancePayments: 250000,
              pendingPaymentsCount: 6,
            },
            service: {
              totalComplaints: 18,
              openComplaints: 3,
              resolvedComplaints: 15,
              pendingComplaints: 3,
              totalServiceVisits: 140,
              upcomingServiceVisits: 12,
            },
          },
          meta: { requestId: 'req-cust-dash' },
        };
      }
      if (url === '/customers') {
        return {
          success: true,
          data: [
            {
              id: 'cust-100',
              customerCode: 'CUST-0100',
              companyName: 'Emerald Heights Society',
              customerType: 'society',
              customerStatus: 'active',
              gstin: '24AABCE1234K1Z1',
              primaryPhone: '9876540001',
              email: 'admin@emeraldheights.in',
              city: 'Ahmedabad',
              state: 'Gujarat',
              isActive: true,
              sitesCount: 2,
              elevatorsCount: 4,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-cust-list',
            pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
          },
        };
      }
      if (url === '/customers/documents') {
        return {
          success: true,
          data: [
            {
              id: 'doc-1',
              documentCode: 'CDOC-0001',
              customerId: 'cust-100',
              customerName: 'Emerald Heights Society',
              siteId: null,
              siteName: null,
              elevatorId: null,
              mediaAssetId: 'media-1',
              category: 'agreement',
              documentName: 'Signed Society AMC Agreement',
              originalFilename: 'amc-2026.pdf',
              mimeType: 'application/pdf',
              bytes: 204800,
              expiryDate: '2027-03-31',
              status: 'active',
              isConfidential: false,
              remarks: null,
              uploadedByName: 'CEO Admin',
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-cust-docs',
            pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-cust-lookup' } };
    });

    const dashRender = renderWithProviders(<App />, { initialEntries: ['/customers/dashboard'] });
    await waitFor(() => {
      expect(screen.getByText('Customer 360° Command Dashboard')).toBeTruthy();
      expect(screen.getByText('Total Customers')).toBeTruthy();
      expect(screen.getByText('AMC Portfolio')).toBeTruthy();
    });
    dashRender.unmount();

    const listRender = renderWithProviders(<App />, { initialEntries: ['/customers'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'All Customers' })).toBeTruthy();
      expect(screen.getByText('Emerald Heights Society')).toBeTruthy();
      expect(screen.getByText('CUST-0100')).toBeTruthy();
    });
    listRender.unmount();

    renderWithProviders(<App />, { initialEntries: ['/customers/documents'] });
    await waitFor(() => {
      expect(screen.getByText('Customer Documents Vault')).toBeTruthy();
      expect(screen.getByText('Signed Society AMC Agreement')).toBeTruthy();
      expect(screen.getByText('CDOC-0001')).toBeTruthy();
    });
  });

  it('renders Enterprise DMS Dashboard, All Documents Vault & Categories/Folders pages cleanly', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url) => {
      if (url === '/dms/dashboard') {
        return {
          success: true,
          data: {
            summary: {
              totalDocuments: 28,
              approvedDocuments: 20,
              pendingApproval: 3,
              rejectedDocuments: 1,
              expiringDocuments: 2,
              expiredDocuments: 1,
              archivedDocuments: 1,
              totalStorageBytes: 5242880,
            },
            recentlyUploaded: [],
            recentlyUpdated: [],
            pendingApprovalList: [],
            expiringSoonList: [],
            myRecentDocuments: [],
            categoryDistribution: [{ categoryId: 'cat-1', categoryName: 'AMC / Contract Documents', count: 10, bytes: 1024000 }],
            departmentDistribution: [{ departmentName: 'Service Ops', count: 12 }],
            storageOverview: {
              usedBytes: 5242880,
              quotaBytes: 5368709120,
              mediaAssetCount: 40,
              dmsBytes: 4194304,
              commercialAndOtherBytes: 1048576,
            },
            recentActivity: [],
          },
          meta: { requestId: 'req-dms-dash' },
        };
      }
      if (url === '/dms/documents') {
        return {
          success: true,
          data: [
            {
              id: 'dms-1',
              documentNumber: 'DOC-2026-0001',
              title: 'Elevator EN81 Safety Manual',
              description: null,
              categoryId: 'cat-1',
              categoryName: 'Elevator Documents',
              categoryCode: 'ELV',
              subcategoryId: null,
              subcategoryName: null,
              folderId: 'fld-1',
              folderName: 'Elevators',
              documentType: 'Manual',
              relatedModule: 'elevator',
              relatedRecordId: null,
              relatedRecordLabel: 'Skyline Residency',
              customerId: null,
              customerName: null,
              employeeId: null,
              employeeName: null,
              siteId: null,
              siteName: null,
              elevatorId: null,
              elevatorName: null,
              amcContractId: null,
              amcContractNumber: null,
              commercialDocumentId: null,
              commercialDocumentNumber: null,
              departmentId: null,
              departmentName: null,
              currentVersionId: 'ver-1',
              currentVersionNumber: 1,
              currentMediaAssetId: 'media-1',
              fileName: 'en81-manual.pdf',
              mimeType: 'application/pdf',
              fileExtension: 'pdf',
              fileSizeBytes: 512000,
              documentDate: '2026-12-01',
              expiryDate: '2027-12-01',
              isExpired: false,
              tags: ['safety', 'manual'],
              remarks: null,
              status: 'approved',
              isConfidential: false,
              legalHold: false,
              retentionUntil: '2036-12-01',
              isFavorite: true,
              uploadedByUserId: 'user-1',
              uploadedByName: 'CEO Admin',
              approvedByName: 'CEO Admin',
              approvedAt: new Date().toISOString(),
              archivedAt: null,
              archiveReason: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-dms-list',
            pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
          },
        };
      }
      if (url === '/dms/categories') {
        return {
          success: true,
          data: [
            {
              id: 'cat-1',
              code: 'ELV',
              name: 'Elevator Documents',
              description: 'Drawings and manuals',
              icon: 'ArrowUpDown',
              parentId: null,
              approvalRequired: false,
              approvalLevels: 1,
              expiryTrackingEnabled: true,
              reminderDays: [30, 15, 7, 1, 0],
              retentionDays: 3650,
              defaultPermissionRoles: [],
              isActive: true,
              sortOrder: 50,
              documentCount: 4,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-dms-cats' },
        };
      }
      if (url === '/dms/folders') {
        return {
          success: true,
          data: [
            {
              id: 'fld-1',
              name: 'Elevators',
              slug: 'elevators',
              parentId: null,
              categoryId: 'cat-1',
              moduleScope: 'elevator',
              departmentId: null,
              permissionRoles: [],
              isSystem: true,
              isArchived: false,
              documentCount: 4,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-dms-folders' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-dms-lookup' } };
    });

    const dash = renderWithProviders(<App />, { initialEntries: ['/documents/dashboard'] });
    await waitFor(() => {
      expect(screen.getByText('Document Management Dashboard')).toBeTruthy();
      expect(screen.getByText('Total Storage Used')).toBeTruthy();
    });
    dash.unmount();

    const lib = renderWithProviders(<App />, { initialEntries: ['/documents/library'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'All Documents Vault' })).toBeTruthy();
      expect(screen.getByText('DOC-2026-0001')).toBeTruthy();
      expect(screen.getByText('Elevator EN81 Safety Manual')).toBeTruthy();
    });
    lib.unmount();

    renderWithProviders(<App />, { initialEntries: ['/documents/folders'] });
    await waitFor(() => {
      expect(screen.getByText('Categories & Folder Structure')).toBeTruthy();
      expect(screen.getByText('Elevators')).toBeTruthy();
    });
  });

  it('renders Enterprise AMC Dashboard, Packages, Renewals Pipeline, Billing Milestones & Settings pages', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/amc/dashboard') {
        return {
          success: true,
          data: {
            kpis: {
              activeContracts: 14,
              expiring30: 2,
              expiring60: 4,
              expiring90: 6,
              expiredContracts: 1,
              pendingApprovalContracts: 1,
              totalCoveredElevators: 38,
              activeContractValue: 1850000,
              monthlyRecurringRevenue: 154166,
              pendingVisits: 22,
              overdueVisits: 3,
              completedVisitsThisMonth: 19,
              pmCompliancePercent: 92,
              renewalRatePercent: 88,
              pendingBillingAmount: 420000,
              collectedAmountThisMonth: 310000,
            },
            contractsByPlanType: [],
            contractsByStatus: [],
            monthlyVisitsTrend: [{ month: '2026-11', scheduled: 24, completed: 22, missed: 1 }],
            monthlyRevenueTrend: [{ month: '2026-11', invoiced: 350000, collected: 310000 }],
            technicianWorkload: [],
            upcomingExpirations: [],
            overdueVisitsList: [],
            topProfitableContracts: [],
          },
          meta: { requestId: 'req-amc-dash' },
        };
      }
      if (url === '/amc/packages') {
        return {
          success: true,
          data: [
            {
              id: 'pkg-1',
              code: 'COMP-STD',
              name: 'Comprehensive Gold AMC',
              planType: 'comprehensive',
              defaultBillingFrequency: 'quarterly',
              defaultVisitFrequency: 'monthly',
              defaultDurationMonths: 12,
              defaultPricePerElevator: '36000.00',
              defaultTaxRatePercent: '18.00',
              sparePartsIncluded: true,
              emergencyCalloutIncluded: true,
              includedCalloutsCount: 0,
              responseSlaHours: 2,
              resolutionSlaHours: 12,
              scopeSummary: 'All spares covered',
              exclusionsSummary: null,
              termsAndConditions: null,
              defaultChecklistItems: [],
              isActive: true,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-amc-pkgs' },
        };
      }
      if (url === '/amc/renewals/queue') {
        return {
          success: true,
          data: [
            {
              contractId: 'amc-ren-1',
              contractNumber: 'AMC-2026-0099',
              customerId: 'c-1',
              customerName: 'Apex Residency',
              siteName: 'Tower A',
              planType: 'comprehensive',
              endDate: '2026-12-20',
              daysRemaining: 17,
              currentValue: '180000.00',
              elevatorCount: 4,
              salesOwnerName: 'Rohan Mehta',
              followupStatus: 'proposal_sent',
              followupDate: '2026-12-10',
              proposedValue: '198000.00',
              lostReason: null,
              notes: null,
            },
          ],
          meta: { requestId: 'req-amc-ren' },
        };
      }
      if (url === '/amc/billing/milestones') {
        return {
          success: true,
          data: [
            {
              id: 'mil-1',
              amcContractId: 'amc-1',
              contractNumber: 'AMC-2026-0001',
              customerId: 'c-1',
              customerName: 'Horizon Towers',
              milestoneNumber: 1,
              milestoneLabel: 'Quarter 1 AMC Installment',
              dueDate: '2026-01-01',
              amountBeforeTax: '30000.00',
              taxRatePercent: '18.00',
              taxAmount: '5400.00',
              totalAmount: '35400.00',
              status: 'pending',
              commercialDocumentId: null,
              invoiceNumber: null,
              invoiceStatus: null,
              paidAmount: '0.00',
              notes: null,
            },
          ],
          meta: {
            requestId: 'req-amc-bil',
            pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
          },
        };
      }
      if (url === '/amc/settings') {
        return {
          success: true,
          data: {
            defaultTaxRatePercent: 18,
            defaultResponseSlaHours: 4,
            defaultResolutionSlaHours: 24,
            defaultGraceDaysAfterExpiry: 7,
            reminderLeadDays: [60, 30, 15, 7, 1],
            autoGenerateVisitsOnActivation: true,
            autoDispatchTaskDaysBefore: 7,
            skipSundaysOnSchedule: true,
            skipCompanyHolidaysOnSchedule: true,
            requireApprovalForDiscountPercentAbove: 15,
            defaultScheduleMode: 'per_elevator',
            defaultTermsAndConditions: 'Standard Revotek AMC Terms',
          },
          meta: { requestId: 'req-amc-set' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-amc-lookup' } };
    });

    const dash = renderWithProviders(<App />, { initialEntries: ['/amc/dashboard'] });
    await waitFor(() => {
      expect(screen.getByText('AMC Operations & Revenue Dashboard')).toBeTruthy();
      expect(screen.getByText('92%')).toBeTruthy();
    });
    dash.unmount();

    const pkgs = renderWithProviders(<App />, { initialEntries: ['/amc/packages'] });
    await waitFor(() => {
      expect(screen.getByText('Comprehensive Gold AMC')).toBeTruthy();
      expect(screen.getByText('COMP-STD')).toBeTruthy();
    });
    pkgs.unmount();

    const renewals = renderWithProviders(<App />, { initialEntries: ['/amc/renewals'] });
    await waitFor(() => {
      expect(screen.getByText('AMC Renewals Pipeline')).toBeTruthy();
      expect(screen.getByText('AMC-2026-0099')).toBeTruthy();
    });
    renewals.unmount();

    const billing = renderWithProviders(<App />, { initialEntries: ['/amc/billing'] });
    await waitFor(() => {
      expect(screen.getByText('AMC Billing & Milestones')).toBeTruthy();
      expect(screen.getByText(/Quarter 1 AMC Installment/)).toBeTruthy();
    });
    billing.unmount();

    renderWithProviders(<App />, { initialEntries: ['/amc/settings'] });
    await waitFor(() => {
      expect(screen.getByText('AMC Module Settings')).toBeTruthy();
      expect(screen.getByText('Save AMC Settings')).toBeTruthy();
    });
  });

  it('renders Enterprise Inventory Management pages (Dashboard, Stock Overview, GRN, Issues, Adjustments, Tools, Settings)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/inventory/dashboard') {
        return {
          success: true,
          data: {
            kpis: {
              totalItems: 42,
              totalStockQuantity: 650,
              totalInventoryValue: 1850000,
              availableStock: 590,
              reservedStock: 60,
              lowStockItems: 4,
              outOfStockItems: 1,
              pendingPurchaseRequests: 2,
              pendingGrns: 1,
              pendingMaterialIssues: 3,
              pendingMaterialReturns: 1,
              damagedStock: 5,
              toolsAssignedCount: 7,
            },
            warehouseStockValue: [{ warehouseName: 'Central Store', value: 1850000, quantity: 650 }],
            categoryInventoryValue: [{ categoryName: 'Traction Motors', value: 1200000, itemCount: 10 }],
            monthlyPurchaseVsConsumption: [{ month: '2026-12', purchasedValue: 400000, consumedValue: 220000 }],
            topUsedItems: [{ itemSku: 'SKU-0001', itemName: 'Door Sensor Kit', consumedQty: 18 }],
            recentMovements: [],
          },
          meta: { requestId: 'req-inv-dash' },
        };
      }
      if (url === '/inventory/stock') {
        return {
          success: true,
          data: [
            {
              id: 'bal-1',
              itemId: 'i-1',
              itemSku: 'SKU-0100',
              itemName: 'VVVF Elevator Drive 15kW',
              categoryName: 'Controllers',
              unitCode: 'PCS',
              warehouseId: 'wh-1',
              warehouseCode: 'WH-MAIN',
              warehouseName: 'Central Main Warehouse',
              quantityOnHand: 12,
              reservedQty: 2,
              availableQty: 10,
              damagedQty: 1,
              inTransitQty: 0,
              avgUnitCost: 42000,
              stockValue: 504000,
              reorderLevel: 3,
              isLowStock: false,
              isOutOfStock: false,
            },
          ],
          meta: { requestId: 'req-inv-stock', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/inventory/grn') {
        return {
          success: true,
          data: [
            {
              id: 'grn-1',
              grnNumber: 'GRN-0009',
              purchaseOrderId: 'po-1',
              poNumber: 'PO-0011',
              supplierId: 'sup-1',
              supplierName: 'Bharat Traction Systems',
              warehouseId: 'wh-1',
              warehouseName: 'Central Main Warehouse',
              receivedDate: '2026-12-03',
              challanNumber: 'CH-889',
              invoiceReference: null,
              warrantySummary: null,
              status: 'pending_verification',
              notes: null,
              verifiedAt: null,
              items: [],
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-inv-grn', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/inventory/material-issues') {
        return {
          success: true,
          data: [
            {
              id: 'iss-1',
              issueNumber: 'MIS-0005',
              issueType: 'amc_service',
              issueDate: '2026-12-03',
              warehouseId: 'wh-1',
              warehouseName: 'Central Main Warehouse',
              employeeId: 'emp-1',
              employeeName: 'Rajesh Kumar',
              customerId: 'c-1',
              customerName: 'Horizon Towers',
              siteId: null,
              siteName: 'Tower A',
              elevatorId: null,
              elevatorCode: null,
              taskId: null,
              taskNumber: 'TSK-0102',
              amcContractId: null,
              amcContractNumber: 'AMC-2026-0001',
              purpose: 'Emergency door operator motor change',
              status: 'issued',
              acknowledgedAt: null,
              items: [],
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-inv-iss', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/inventory/tools') {
        return {
          success: true,
          data: [
            {
              id: 'tool-1',
              toolCode: 'TOOL-MM-01',
              toolName: 'Fluke Digital Clamp Meter',
              categoryName: 'Testing',
              serialNumber: 'FLK-9910',
              purchaseCost: '14500.00',
              warehouseId: 'wh-1',
              warehouseName: 'Central Main Warehouse',
              assignedEmployeeId: 'emp-1',
              assignedEmployeeName: 'Rajesh Kumar',
              expectedReturnDate: '2026-12-10',
              condition: 'Good',
              nextMaintenanceDate: '2027-06-01',
              status: 'assigned',
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-inv-tools', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/inventory/settings') {
        return {
          success: true,
          data: {
            valuationMethod: 'weighted_average',
            allowNegativeStock: false,
            autoUpdateUnitCostOnGrn: true,
            requireGrnVerificationBeforeStockPost: true,
            requireIssueApprovalBeforeDispatch: true,
            requireAdjustmentApproval: true,
            defaultTaxRatePercent: 18,
            lowStockReminderCooldownHours: 24,
            reservationExpiryDaysDefault: 30,
          },
          meta: { requestId: 'req-inv-set' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-inv-lookup' } };
    });

    const invDash = renderWithProviders(<App />, { initialEntries: ['/inventory/dashboard'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Inventory Dashboard' })).toBeTruthy();
      expect(screen.getByText('Total Active SKUs')).toBeTruthy();
      expect(screen.getByText('42')).toBeTruthy();
    });
    invDash.unmount();

    const invStock = renderWithProviders(<App />, { initialEntries: ['/inventory/stock'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Stock Overview' })).toBeTruthy();
      expect(screen.getByText('SKU-0100')).toBeTruthy();
      expect(screen.getByText('VVVF Elevator Drive 15kW')).toBeTruthy();
    });
    invStock.unmount();

    const invGrn = renderWithProviders(<App />, { initialEntries: ['/inventory/grn'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'GRN & Store Receipt' })).toBeTruthy();
      expect(screen.getByText('GRN-0009')).toBeTruthy();
      expect(screen.getByText('PO-0011')).toBeTruthy();
    });
    invGrn.unmount();

    const invIssues = renderWithProviders(<App />, { initialEntries: ['/inventory/material-issues'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Material Issue' })).toBeTruthy();
      expect(screen.getByText('MIS-0005')).toBeTruthy();
      expect(screen.getByText('Rajesh Kumar')).toBeTruthy();
    });
    invIssues.unmount();

    const invTools = renderWithProviders(<App />, { initialEntries: ['/inventory/tools'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Tools & Equipment Tracking' })).toBeTruthy();
      expect(screen.getByText('TOOL-MM-01')).toBeTruthy();
      expect(screen.getByText('Fluke Digital Clamp Meter')).toBeTruthy();
    });
    invTools.unmount();

    renderWithProviders(<App />, { initialEntries: ['/inventory/settings'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Inventory Settings' })).toBeTruthy();
      expect(screen.getByText('Save Inventory Policy')).toBeTruthy();
    });
  });

  it('renders Enterprise Purchase Management pages (Dashboard, Approvals, RFQs, Quotations, Comparison, Budgets, Performance, Reports, Settings)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/purchases/dashboard') {
        return {
          success: true,
          data: {
            kpis: {
              totalPurchaseRequests: 14,
              pendingPurchaseRequests: 3,
              approvedPurchaseRequests: 9,
              rejectedPurchaseRequests: 2,
              totalPurchaseOrders: 8,
              pendingPurchaseOrders: 2,
              ordersInProgress: 4,
              partiallyReceivedOrders: 2,
              fullyReceivedOrders: 3,
              pendingGrnVerification: 2,
              totalPurchaseValue: 2450000,
              monthlyPurchaseValue: 680000,
              pendingSupplierBills: 3,
              outstandingSupplierPayments: 420000,
              totalPurchaseReturns: 1,
              cancelledPurchaseOrders: 0,
            },
            monthlyPurchaseOverview: [{ month: '2026-12', value: 680000, budget: 800000 }],
            supplierWisePurchase: [{ supplierName: 'Bharat Traction Systems', value: 1200000, orderCount: 3 }],
            categoryWisePurchase: [{ categoryName: 'Traction Motors', value: 1100000 }],
            departmentWisePurchase: [{ departmentName: 'Service Operations', value: 680000, budget: 1500000 }],
            projectWisePurchase: [{ projectName: 'Horizon Towers', value: 520000 }],
            poStatusDistribution: [{ status: 'ordered', count: 4 }],
            recentActivities: {
              recentRequests: [
                { id: 'pr-1', number: 'PR-0041', summary: 'Spare VVVF Drives', status: 'approved', date: '2026-12-03' },
              ],
              recentOrders: [
                { id: 'po-1', number: 'PO-0011', supplierName: 'Bharat Traction Systems', totalAmount: '420000.00', status: 'ordered', date: '2026-12-03' },
              ],
              recentQuotations: [],
              recentReceipts: [],
              recentReturns: [],
            },
          },
          meta: { requestId: 'req-pur-dash' },
        };
      }
      if (url === '/purchases/approvals') {
        return {
          success: true,
          data: [
            {
              id: 'app-1',
              entityType: 'purchase_request',
              entityId: 'pr-1',
              referenceNumber: 'PR-0041',
              level: 1,
              approverRoleCode: 'department_manager',
              approverUserName: 'Vikram Patel',
              delegatedToUserName: null,
              decision: 'pending',
              comments: null,
              amount: '185000.00',
              departmentName: 'Service Operations',
              decidedAt: null,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-pur-app', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/purchases/rfqs') {
        return {
          success: true,
          data: [
            {
              id: 'rfq-1',
              rfqNumber: 'RFQ-0018',
              rfqDate: '2026-12-03',
              submissionDeadline: '2026-12-10',
              requiredDeliveryDate: '2026-12-20',
              prNumber: 'PR-0041',
              deliveryLocation: 'Central Warehouse',
              paymentTerms: 'Net 30',
              warrantyRequirements: '12 Months',
              status: 'sent',
              suppliers: [
                {
                  id: 'rs-1',
                  supplierId: 'sup-1',
                  supplierName: 'Bharat Traction Systems',
                  supplierEmail: 'sales@bharat.example',
                  emailSent: true,
                  emailStatusMessage: 'Sent',
                  responseStatus: 'quoted',
                  respondedAt: null,
                },
              ],
              items: [],
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-pur-rfq', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/purchases/quotations') {
        return {
          success: true,
          data: [
            {
              id: 'sq-1',
              quotationCode: 'QUO-0022',
              rfqId: 'rfq-1',
              rfqNumber: 'RFQ-0018',
              supplierId: 'sup-1',
              supplierName: 'Bharat Traction Systems',
              quotationNumber: 'BTS-Q-88',
              quotationDate: '2026-12-04',
              validUntil: '2026-12-20',
              shippingCharges: '2000.00',
              additionalCharges: '0.00',
              totalAmount: '176000.00',
              deliveryDays: 7,
              warrantyTerms: '12 Months',
              paymentTerms: 'Net 30',
              status: 'received',
              isSelected: false,
              selectionLocked: false,
              items: [],
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-pur-sq', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/purchases/quotation-comparisons') {
        return {
          success: true,
          data: [
            {
              id: 'comp-1',
              comparisonNumber: 'QC-0007',
              title: 'VVVF & Sheave Comparison',
              rfqNumber: 'RFQ-0018',
              prNumber: 'PR-0041',
              status: 'approved',
              selectionNotes: 'Best delivery SLA and lowest landed cost',
              selections: [],
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-pur-comp', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/purchases/budgets') {
        return {
          success: true,
          data: [
            {
              id: 'bud-1',
              budgetNumber: 'PBUD-2026-SVC',
              financialYear: 'FY2026-27',
              departmentId: 'dep-1',
              departmentName: 'Service Operations',
              projectCode: null,
              projectName: null,
              budgetCategory: 'AMC Spare Parts',
              allocatedAmount: 1500000,
              committedAmount: 450000,
              actualAmount: 320000,
              remainingAmount: 730000,
              utilizationPercent: 51.3,
              alertLevel: 'ok',
              status: 'active',
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-pur-bud', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/purchases/supplier-performance') {
        return {
          success: true,
          data: [
            {
              supplierId: 'sup-1',
              supplierCode: 'SUP-001',
              supplierName: 'Bharat Traction Systems',
              supplierCategory: 'Traction & Motors',
              totalOrders: 9,
              pendingOrders: 2,
              totalPurchaseValue: 1200000,
              outstandingPayables: 185000,
              onTimeDeliveryPercent: 94,
              delayedDeliveries: 1,
              rejectedMaterialPercent: 1.2,
              returnPercent: 0.5,
              avgDeliveryDays: 6.5,
              manualRating: 4.7,
              latestEvaluationDate: '2026-12-01',
              evaluationCount: 3,
            },
          ],
          meta: { requestId: 'req-pur-perf' },
        };
      }
      if (url === '/purchases/settings') {
        return {
          success: true,
          data: {
            prPrefix: 'PR-',
            rfqPrefix: 'RFQ-',
            poPrefix: 'PO-',
            returnPrefix: 'PRET-',
            financialYear: 'FY2026-27',
            defaultPaymentTerms: 'Net 30',
            defaultDeliveryTerms: 'FOR Central Warehouse',
            defaultGstRatePercent: 18,
            defaultWarehouseId: null,
            allowSelfApproval: false,
            autoCreateApprovalOnPrSubmit: true,
            autoCreateApprovalOnPoCreate: true,
            emergencyAutoEscalateRole: 'purchase_manager',
            budgetWarningPercent: 75,
            budgetCriticalPercent: 90,
            enforceBudgetLimit: true,
            sendEmailOnRfq: true,
            sendEmailOnPoApproval: true,
            poEmailTemplateSubject: 'Revotek PO Issued',
            rfqEmailTemplateSubject: 'Revotek RFQ Invitation',
          },
          meta: { requestId: 'req-pur-set' },
        };
      }
      if (url.startsWith('/purchases/reports')) {
        return {
          success: true,
          data: {
            reportType: 'purchase_summary',
            title: 'Purchase Summary Report',
            description: 'Summary by PO & department',
            columns: [{ key: 'poNumber', header: 'PO #' }],
            rows: [{ poNumber: 'PO-0011' }],
            summary: [{ label: 'Total Spend', value: 'INR 4,20,000' }],
          },
          meta: { requestId: 'req-pur-rep' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-pur-fallback' } };
    });

    const dash = renderWithProviders(<App />, { initialEntries: ['/purchases/dashboard'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Purchase Dashboard' })).toBeTruthy();
      expect(screen.getByText('PO-0011')).toBeTruthy();
      expect(screen.getByText('Bharat Traction Systems')).toBeTruthy();
    });
    dash.unmount();

    const approvals = renderWithProviders(<App />, { initialEntries: ['/purchases/approvals'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Purchase Approvals' })).toBeTruthy();
      expect(screen.getByText('PR-0041')).toBeTruthy();
      expect(screen.getByText('Service Operations')).toBeTruthy();
    });
    approvals.unmount();

    const rfqs = renderWithProviders(<App />, { initialEntries: ['/purchases/rfqs'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'RFQ Management' })).toBeTruthy();
      expect(screen.getByText('RFQ-0018')).toBeTruthy();
    });
    rfqs.unmount();

    const sq = renderWithProviders(<App />, { initialEntries: ['/purchases/quotations'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Supplier Quotations' })).toBeTruthy();
      expect(screen.getByText('QUO-0022')).toBeTruthy();
    });
    sq.unmount();

    const comp = renderWithProviders(<App />, { initialEntries: ['/purchases/comparisons'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Quotation Comparison' })).toBeTruthy();
      expect(screen.getByText('QC-0007')).toBeTruthy();
    });
    comp.unmount();

    const budgets = renderWithProviders(<App />, { initialEntries: ['/purchases/budgets'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Purchase Budgets' })).toBeTruthy();
      expect(screen.getByText('PBUD-2026-SVC')).toBeTruthy();
    });
    budgets.unmount();

    const perf = renderWithProviders(<App />, { initialEntries: ['/purchases/performance'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Supplier Performance' })).toBeTruthy();
      expect(screen.getByText('SUP-001')).toBeTruthy();
      expect(screen.getByText('Bharat Traction Systems')).toBeTruthy();
    });
    perf.unmount();

    const reports = renderWithProviders(<App />, { initialEntries: ['/purchases/reports'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Purchase Reports' })).toBeTruthy();
    });
    reports.unmount();

    renderWithProviders(<App />, { initialEntries: ['/purchases/settings'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Purchase Settings' })).toBeTruthy();
      expect(screen.getByText('Save Purchase Settings')).toBeTruthy();
    });
  });

  it('renders Finance Phase 1 Dashboard, Settings, and all 17 Finance sidebar routes', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/finance/dashboard') {
        return {
          success: true,
          data: {
            accountingBasis: {
              mode: 'indian_accrual_with_cash_tracking',
              revenueBasisNote: 'Recognized GST invoices plus non-invoice direct income.',
              profitBasisNote: 'Net Profit equals recognized revenue minus expenses and supplier bills.',
              doubleCountPreventionNote: 'Linked invoices/bills deduplicated.',
            },
            range: {
              period: 'this_fy',
              fromDate: '2026-04-01',
              toDate: '2026-12-04',
              financialYear: 'FY2026-27',
            },
            kpis: {
              totalRevenue: 4500000,
              totalExpenses: 1850000,
              totalIncome: 250000,
              totalPaymentsReceived: 3900000,
              totalPaymentsMade: 1600000,
              customerOutstanding: 600000,
              supplierOutstanding: 250000,
              netProfitLoss: 2650000,
              cashInHand: 85000,
              totalBankBalance: 1420000,
              overdueReceivables: 120000,
              overduePayables: 45000,
              currentMonthRevenue: 520000,
              currentMonthExpenses: 210000,
            },
            charts: {
              monthlyRevenueVsExpenses: [{ month: '2026-12', revenue: 520000, expenses: 210000 }],
              incomeVsExpenseTrend: [{ month: '2026-12', income: 40000, expense: 210000 }],
              profitLossSeries: [{ month: '2026-12', netProfit: 310000 }],
              cashFlowSeries: [{ month: '2026-12', inflow: 480000, outflow: 190000 }],
              customerOutstandingAnalysis: [{ customerName: 'Orion Residency', outstanding: 350000, overdue: 120000 }],
              supplierOutstandingAnalysis: [{ supplierName: 'Bharat Traction Systems', outstanding: 250000, overdue: 45000 }],
              expenseCategoryBreakdown: [{ categoryName: 'Salary Expenses', total: 950000 }],
              paymentCollectionTrend: [{ month: '2026-12', collected: 480000, billed: 520000 }],
              departmentWiseExpenses: [{ departmentName: 'Field Service', total: 420000 }],
              amcVsInstallationRevenue: [
                { segment: 'AMC Revenue', revenue: 2100000 },
                { segment: 'Installation & Modernization', revenue: 2400000 },
              ],
            },
          },
          meta: { requestId: 'req-fin-dash' },
        };
      }
      if (url === '/finance/settings') {
        return {
          success: true,
          data: {
            companyLegalName: 'Revotek Elevators Pvt. Ltd.',
            companyGstin: '24AABCR1234F1Z5',
            companyPan: 'AABCR1234F',
            companyStateCode: '24',
            companyStateName: 'Gujarat',
            companyAddress: 'Ahmedabad, Gujarat',
            financialYear: 'FY2026-27',
            financialYearStartMonth: 4,
            currencyCode: 'INR',
            roundingPolicy: 'half_up',
            invoicePrefix: 'INV-',
            receiptPrefix: 'RCPT-',
            paymentVoucherPrefix: 'SPAY-',
            journalVoucherPrefix: 'JV-',
            creditNotePrefix: 'CN-',
            debitNotePrefix: 'DN-',
            incomePrefix: 'INC-',
            expensePrefix: 'EXP-',
            defaultGstRatePercent: 18,
            defaultPaymentTerms: 'Net 30 Days',
            defaultCreditPeriodDays: 30,
            defaultInvoiceTerms: 'Standard Revotek GST terms',
            defaultReceiptNotes: 'Thank you',
            allowSelfApproval: false,
            level1ApprovalLimit: 25000,
            level2ApprovalLimit: 100000,
            requireApprovalForExpenses: true,
            requireApprovalForInvoices: false,
            requireApprovalForSupplierPayments: false,
            enableOverduePaymentAlerts: true,
            overdueReminderDaysBefore: 3,
            autoPostApprovedJournals: true,
          },
          meta: { requestId: 'req-fin-set' },
        };
      }
      if (url === '/finance/income') {
        return {
          success: true,
          data: [
            {
              id: 'inc-1',
              incomeNumber: 'INC-0001',
              category: 'service_charges',
              subcategory: 'Emergency Inspection',
              incomeDate: '2026-12-04',
              customerId: 'c-1',
              customerName: 'Orion Residency',
              amcContractNumber: null,
              projectCode: null,
              invoiceNumber: null,
              amount: '15000.00',
              discountAmount: '0.00',
              taxableAmount: '15000.00',
              gstAmount: '2700.00',
              totalAmount: '17700.00',
              receivedAmount: '17700.00',
              paymentMode: 'upi',
              transactionRef: 'UPI-998',
              description: 'Non-contract breakdown inspection fee',
              status: 'approved',
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-fin-inc', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/finance/invoices') {
        return {
          success: true,
          data: [
            {
              id: 'inv-1',
              documentNumber: 'INV-2026-27-0001',
              invoiceType: 'amc',
              financialYear: 'FY2026-27',
              customerId: 'c-1',
              customerName: 'Orion Residency',
              issueDate: '2026-12-01',
              dueDate: '2026-12-31',
              subtotalAmount: '100000.00',
              cgstAmount: '9000.00',
              sgstAmount: '9000.00',
              igstAmount: '0.00',
              taxAmount: '18000.00',
              totalAmount: '118000.00',
              paidAmount: '50000.00',
              balanceDue: 68000,
              status: 'partially_paid',
            },
          ],
          meta: { requestId: 'req-fin-inv', pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
        };
      }
      if (url === '/finance/receivables') {
        return {
          success: true,
          data: [
            {
              id: 'inv-1',
              documentNumber: 'INV-2026-27-0001',
              customerId: 'c-1',
              partyName: 'Orion Residency',
              issueDate: '2026-12-01',
              dueDate: '2026-12-31',
              totalAmount: '118000.00',
              paidAmount: '50000.00',
              balanceDue: 68000,
              daysOverdue: 0,
              ageingBucket: 'current',
              status: 'partially_paid',
            },
          ],
          meta: { requestId: 'req-fin-ar' },
        };
      }
      if (url === '/finance/payables') {
        return {
          success: true,
          data: [
            {
              id: 'bill-1',
              documentNumber: 'SINV-0004',
              supplierId: 'sup-1',
              partyName: 'Bharat Traction Systems',
              supplierBillNo: 'BTS-552',
              dueDate: '2026-12-20',
              totalAmount: '250000.00',
              paidAmount: '0.00',
              balanceDue: 250000,
              daysOverdue: 0,
              ageingBucket: 'current',
              status: 'pending',
              verificationStatus: 'verified',
            },
          ],
          meta: { requestId: 'req-fin-ap' },
        };
      }
      if (url === '/finance/accounts') {
        return {
          success: true,
          data: [
            {
              id: 'acc-cash',
              code: '1001',
              name: 'Cash in Hand (Main Office)',
              groupType: 'assets',
              accountNature: 'cash',
              bankName: null,
              maskedAccountNumber: null,
              ifscCode: null,
              branchName: null,
              openingBalance: '50000.00',
              openingBalanceType: 'debit',
              currentBalance: 85000,
              isSystem: true,
              isActive: true,
            },
          ],
          meta: { requestId: 'req-fin-acc' },
        };
      }
      if (url === '/finance/journals') {
        return {
          success: true,
          data: [
            {
              id: 'jv-1',
              voucherNumber: 'JV-0001',
              voucherType: 'journal',
              entryDate: '2026-12-04',
              narration: 'Month end adjustment',
              totalDebit: '15000.00',
              totalCredit: '15000.00',
              status: 'posted',
              sourceModule: 'manual',
              sourceEntityType: null,
              sourceEntityId: null,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-fin-jv' },
        };
      }
      if (url === '/finance/gst/summary') {
        return {
          success: true,
          data: {
            filingNotice: 'GSTR preparation summary',
            summary: { outputTaxable: 100000, outputCgst: 9000, outputSgst: 9000, outputIgst: 0, outputGstTotal: 18000, inputTaxable: 50000, inputGstTotal: 9000, netGstPayable: 9000 },
            gstr1SalesRows: [],
            gstr3bPurchaseRows: [],
          },
          meta: { requestId: 'req-fin-gst' },
        };
      }
      if (url === '/finance/credit-debit-notes') {
        return {
          success: true,
          data: [
            { id: 'cn-1', noteNumber: 'CN-0001', noteType: 'customer_credit_note', noteDate: '2026-12-04', partyName: 'Orion Residency', originalReference: 'INV-0001', taxableAmount: '5000.00', cgstAmount: '450.00', sgstAmount: '450.00', igstAmount: '0.00', totalAmount: '5900.00', status: 'approved', reason: 'Discount', createdAt: new Date().toISOString() },
            { id: 'dn-1', noteNumber: 'DN-0001', noteType: 'supplier_debit_note', noteDate: '2026-12-04', partyName: 'Bharat Traction Systems', originalReference: 'SINV-0004', taxableAmount: '4000.00', cgstAmount: '360.00', sgstAmount: '360.00', igstAmount: '0.00', totalAmount: '4720.00', status: 'approved', reason: 'Short delivery', createdAt: new Date().toISOString() },
          ],
          meta: { requestId: 'req-fin-cdn' },
        };
      }
      if (url === '/finance/budgets') {
        return {
          success: true,
          data: [
            { id: 'fb-1', budgetNumber: 'FBUD-0001', financialYear: 'FY2026-27', periodMonth: null, scopeType: 'department', scopeLabel: 'Field Service', allocatedAmount: 1000000, committedAmount: 150000, actualAmount: 650000, remainingAmount: 200000, utilizationPercent: 80, alertLevel: 'warning_75', status: 'active', createdAt: new Date().toISOString() },
          ],
          meta: { requestId: 'req-fin-bud' },
        };
      }
      if (url === '/finance/recurring') {
        return {
          success: true,
          data: [
            { id: 'rec-1', templateCode: 'REC-0001', title: 'Ahmedabad Office Rent', direction: 'expense', frequency: 'monthly', startDate: '2026-04-01', endDate: null, nextExecutionDate: '2027-01-01', amount: '45000.00', isPaused: false, lastRunAt: null, lastRunStatus: null },
          ],
          meta: { requestId: 'req-fin-rec' },
        };
      }
      if (url.startsWith('/finance/reports')) {
        return {
          success: true,
          data: { reportType: 'profit_loss', title: 'Profit & Loss Statement', description: 'Live P&L', accountingBasis: 'Indian Accrual', columns: [{ key: 'month', header: 'Month' }], rows: [{ month: '2026-12' }], summary: [{ label: 'Total Revenue', value: '4500000.00' }] },
          meta: { requestId: 'req-fin-rep' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-fin-fallback' } };
    });

    const dash = renderWithProviders(<App />, { initialEntries: ['/finance/dashboard'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Finance Dashboard' })).toBeTruthy();
      expect(screen.getByText('Orion Residency')).toBeTruthy();
      expect(screen.getByText('Bharat Traction Systems')).toBeTruthy();
    });
    dash.unmount();

    const income = renderWithProviders(<App />, { initialEntries: ['/finance/income'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Income Management' })).toBeTruthy();
      expect(screen.getByText('INC-0001')).toBeTruthy();
    });
    income.unmount();

    const inv = renderWithProviders(<App />, { initialEntries: ['/finance/sales-invoices'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sales Invoices' })).toBeTruthy();
      expect(screen.getByText('INV-2026-27-0001')).toBeTruthy();
    });
    inv.unmount();

    const ar = renderWithProviders(<App />, { initialEntries: ['/finance/receivables'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Accounts Receivable' })).toBeTruthy();
      expect(screen.getByText('INV-2026-27-0001')).toBeTruthy();
    });
    ar.unmount();

    const ap = renderWithProviders(<App />, { initialEntries: ['/finance/payables'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Accounts Payable' })).toBeTruthy();
      expect(screen.getByText('SINV-0004')).toBeTruthy();
    });
    ap.unmount();

    const cb = renderWithProviders(<App />, { initialEntries: ['/finance/cash-bank'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Cash & Bank Management' })).toBeTruthy();
      expect(screen.getByText('Cash in Hand (Main Office)')).toBeTruthy();
    });
    cb.unmount();

    const acc = renderWithProviders(<App />, { initialEntries: ['/finance/accounting'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Accounting & Ledgers' })).toBeTruthy();
      expect(screen.getByText('JV-0001')).toBeTruthy();
    });
    acc.unmount();

    const gst = renderWithProviders(<App />, { initialEntries: ['/finance/gst'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'GST & Tax Management' })).toBeTruthy();
    });
    gst.unmount();

    const cn = renderWithProviders(<App />, { initialEntries: ['/finance/credit-notes'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Credit Notes' })).toBeTruthy();
      expect(screen.getByText('CN-0001')).toBeTruthy();
    });
    cn.unmount();

    const dn = renderWithProviders(<App />, { initialEntries: ['/finance/debit-notes'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Debit Notes' })).toBeTruthy();
      expect(screen.getByText('DN-0001')).toBeTruthy();
    });
    dn.unmount();

    const bud = renderWithProviders(<App />, { initialEntries: ['/finance/budgets'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Budget Management' })).toBeTruthy();
      expect(screen.getByText('FBUD-0001')).toBeTruthy();
    });
    bud.unmount();

    const rec = renderWithProviders(<App />, { initialEntries: ['/finance/recurring'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Recurring Transactions' })).toBeTruthy();
      expect(screen.getByText('REC-0001')).toBeTruthy();
      expect(screen.getByText('Ahmedabad Office Rent')).toBeTruthy();
    });
    rec.unmount();

    const rep = renderWithProviders(<App />, { initialEntries: ['/finance/reports'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Financial Reports' })).toBeTruthy();
    });
    rep.unmount();

    const settings = renderWithProviders(<App />, { initialEntries: ['/finance/settings'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Finance Settings' })).toBeTruthy();
      expect(screen.getByText('Save Finance Settings')).toBeTruthy();
    });
    settings.unmount();

    const finModule = NAV_MODULES.find((m) => m.id === 'finance');
    expect(finModule?.items).toHaveLength(17);
  });

  it('renders Phase 1 Notification Bell, All/My/History pages, and all 12 synchronized preferences', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/notifications/preferences') {
        return {
          success: true,
          data: {
            amcExpiryAlerts: true,
            amcVisitAlerts: true,
            overdueTaskAlerts: true,
            lowStockAlerts: true,
            inventoryWorkflowAlerts: true,
            purchaseWorkflowAlerts: false,
            paymentDueAlerts: true,
            hrLeaveAlerts: true,
            hrExpiryAlerts: true,
            payrollAlerts: true,
            documentAlerts: true,
            emailDigestEnabled: false,
          },
          meta: { requestId: 'req-notif-prefs' },
        };
      }
      if (url === '/notifications/devices') {
        return { success: true, data: [], meta: { requestId: 'req-ndev' } };
      }
      if (url === '/notifications/settings') {
        return { success: true, data: { providers: {} }, meta: { requestId: 'req-nset1' } };
      }
      if (url.startsWith('/notifications')) {
        return {
          success: true,
          data: {
            unreadCount: 1,
            totalItems: 1,
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
            items: [
              {
                id: '22222222-2222-4222-8222-222222222222',
                category: 'purchases',
                module: 'purchases',
                eventType: 'purchases.po_approval_pending',
                severity: 'warning',
                priority: 'high',
                title: 'PO Approval Pending: PO-0042',
                message: 'Purchase order requires authorization.',
                actionPath: '/purchases/approvals',
                relatedEntityType: 'purchase_order',
                relatedEntityId: '33333333-3333-4333-8333-333333333333',
                isRead: false,
                readAt: null,
                isArchived: false,
                archivedAt: null,
                canOpenRelatedRecord: true,
                createdAt: new Date().toISOString(),
              },
            ],
          },
          meta: { requestId: 'req-notif-list' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    const allView = renderWithProviders(<App />, { initialEntries: ['/notifications'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'All Notifications' })).toBeTruthy();
      expect(screen.getByText('PO Approval Pending: PO-0042')).toBeTruthy();
      expect(screen.getByText('HIGH')).toBeTruthy();
    });
    allView.unmount();

    const myView = renderWithProviders(<App />, { initialEntries: ['/notifications/my'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'My Notifications' })).toBeTruthy();
    });
    myView.unmount();

    const histView = renderWithProviders(<App />, { initialEntries: ['/notifications/history'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Notification History & Archive' })).toBeTruthy();
    });
    histView.unmount();

    const settingsView = renderWithProviders(<App />, { initialEntries: ['/notifications/settings'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Notification Settings' })).toBeTruthy();
      expect(screen.getByText('AMC scheduled & overdue PM visit alerts')).toBeTruthy();
      expect(screen.getByText('Inventory GRN, issues, returns & tool alerts')).toBeTruthy();
      expect(screen.getByText('Purchase PR/PO approvals, bills & budget alerts')).toBeTruthy();
      expect(screen.getByText('Document approval, sharing & expiry alerts')).toBeTruthy();
    });
    settingsView.unmount();
  });

  it('renders all 10 Notification Management Enterprise routes & sidebar items', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/notifications/dashboard') {
        return {
          success: true,
          data: {
            kpis: {
              totalNotifications: 42,
              unreadNotifications: 6,
              readNotifications: 36,
              criticalNotifications: 2,
              pendingDeliveries: 1,
              scheduledJobs: 3,
              sentDeliveries: 18,
              deliveredCount: 40,
              failedDeliveries: 2,
            },
            charts: {
              dailyTrend: [{ date: '2026-12-04', total: 10, critical: 1 }],
              byModule: [{ module: 'amc', count: 12 }],
              byPriority: [{ priority: 'high', count: 8 }],
              byChannel: [{ channel: 'in_app', sent: 10, delivered: 40, failed: 0 }],
              readVsUnread: [{ name: 'Read', value: 36 }, { name: 'Unread', value: 6 }],
              failedAnalysis: [{ reason: 'SMTP not configured', count: 2 }],
            },
          },
          meta: { requestId: 'req-nd' },
        };
      }
      if (url === '/notifications/templates') {
        return {
          success: true,
          data: [
            {
              id: 't-1',
              templateKey: 'task.assigned',
              name: 'Task Assigned (English)',
              module: 'task',
              eventType: 'task.assigned',
              channel: 'email',
              language: 'en',
              subject: 'New Task Assigned',
              body: 'Hello {{employee_name}}',
              variables: ['employee_name'],
              isActive: true,
              isSystemDefault: true,
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-nt' },
        };
      }
      if (url === '/notifications/rules') {
        return {
          success: true,
          data: [
            {
              id: 'r-1',
              name: 'Emergency Elevator Breakdown Alert',
              module: 'complaints',
              eventType: 'complaint.emergency',
              defaultPriority: 'critical',
              channels: ['in_app', 'email'],
              recipientTypes: ['assigned_employee', 'service_manager'],
              roleCodes: ['service_manager'],
              departmentIds: [],
              specificUserIds: [],
              escalationEnabled: true,
              escalationAfterMinutes: 30,
              escalateToRoles: ['ceo_super_admin'],
              cooldownMinutes: 0,
              isActive: true,
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-nr' },
        };
      }
      if (url === '/notifications/schedules') {
        return {
          success: true,
          data: [
            {
              id: 's-1',
              name: 'Daily AMC Renewal Check',
              module: 'amc',
              eventType: 'amc.expiring',
              scheduleType: 'recurring',
              priority: 'medium',
              channels: ['in_app'],
              recipientRoleCodes: ['service_manager'],
              recipientUserIds: [],
              title: 'AMC Check',
              message: 'Daily AMC expiry scan',
              actionPath: '/amc/renewals',
              timezone: 'Asia/Kolkata',
              nextRunAt: new Date().toISOString(),
              lastRunAt: null,
              lastStatus: 'completed',
              intervalMinutes: 1440,
              isPaused: false,
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-ns' },
        };
      }
      if (url.startsWith('/notifications/delivery-logs')) {
        return {
          success: true,
          data: {
            items: [
              {
                id: 'd-1',
                notificationId: 'n-1',
                notificationTitle: 'Test Delivery',
                module: 'finance',
                priority: 'high',
                recipientUserId: 'u-1',
                recipientName: 'CEO Admin',
                targetAddress: 'ceo@revotek.in',
                channel: 'email',
                status: 'failed',
                providerName: 'smtp',
                providerMessageId: null,
                attempts: 1,
                maxAttempts: 3,
                lastAttemptAt: new Date().toISOString(),
                nextRetryAt: null,
                deliveredAt: null,
                readAt: null,
                failureReason: 'SMTP not configured',
                isPermanentFailure: true,
                createdAt: new Date().toISOString(),
              },
            ],
            totalItems: 1,
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
          meta: { requestId: 'req-ndl' },
        };
      }
      if (url.startsWith('/notifications/reports')) {
        return {
          success: true,
          data: {
            reportType: 'daily_notifications',
            title: 'Daily Notification Report',
            description: 'Volume trend',
            columns: [{ key: 'period', header: 'Date' }, { key: 'total', header: 'Total Alerts' }],
            rows: [{ period: '2026-12-04', total: 42 }],
            summary: [{ label: 'Total Notifications', value: '42' }],
          },
          meta: { requestId: 'req-nrep' },
        };
      }
      if (url === '/notifications/settings') {
        return {
          success: true,
          data: {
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
            providers: {
              smtpConfigured: false,
              whatsappConfigured: false,
              smsConfigured: false,
              browserPushConfigured: false,
              mobilePushConfigured: false,
              vapidPublicKey: null,
            },
          },
          meta: { requestId: 'req-nset' },
        };
      }
      if (url === '/notifications/preferences') {
        return {
          success: true,
          data: {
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
          },
          meta: { requestId: 'req-npref' },
        };
      }
      if (url === '/notifications/job-runs' || url === '/notifications/devices') {
        return { success: true, data: [], meta: { requestId: 'req-narr' } };
      }
      if (url.startsWith('/notifications')) {
        return {
          success: true,
          data: { unreadCount: 0, items: [] },
          meta: { requestId: 'req-nb' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    const dash = renderWithProviders(<App />, { initialEntries: ['/notifications/dashboard'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Notification Management Dashboard' })).toBeTruthy();
      expect(screen.getByText('42')).toBeTruthy();
    });
    dash.unmount();

    const tpl = renderWithProviders(<App />, { initialEntries: ['/notifications/templates'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Notification Templates' })).toBeTruthy();
      expect(screen.getByText('Task Assigned (English)')).toBeTruthy();
    });
    tpl.unmount();

    const rul = renderWithProviders(<App />, { initialEntries: ['/notifications/rules'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Notification Rules & Escalations' })).toBeTruthy();
      expect(screen.getByText('Emergency Elevator Breakdown Alert')).toBeTruthy();
    });
    rul.unmount();

    const sch = renderWithProviders(<App />, { initialEntries: ['/notifications/scheduled'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Scheduled Notifications & Reminder Engine' })).toBeTruthy();
      expect(screen.getByText('Daily AMC Renewal Check')).toBeTruthy();
    });
    sch.unmount();

    const dlog = renderWithProviders(<App />, { initialEntries: ['/notifications/delivery-logs'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Notification Delivery Logs' })).toBeTruthy();
      expect(screen.getByText('Test Delivery')).toBeTruthy();
    });
    dlog.unmount();

    const failed = renderWithProviders(<App />, { initialEntries: ['/notifications/failed'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Failed Notifications Queue' })).toBeTruthy();
    });
    failed.unmount();

    const rep = renderWithProviders(<App />, { initialEntries: ['/notifications/reports'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Notification Reports' })).toBeTruthy();
      expect(screen.getByText('2026-12-04')).toBeTruthy();
    });
    rep.unmount();

    const notifModule = NAV_MODULES.find((m) => m.id === 'notifications');
    expect(notifModule?.items).toHaveLength(10);
  });

  it('renders Report Management Dashboard and Centralized Report Library with Favorites & Metadata', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/reports/dashboard') {
        return {
          success: true,
          data: {
            kpis: {
              totalAvailableReports: 126,
              reportsGeneratedToday: 8,
              scheduledReports: 4,
              failedReportJobs: 0,
              totalExports: 15,
              pendingReportJobs: 1,
              mostViewedReportName: 'Employee Master Report',
              mostViewedReportCount: 22,
            },
            monthlyGeneration: [{ month: '2026-12', executions: 18, exports: 15 }],
            moduleUsage: [{ module: 'hr', label: 'HR', count: 12 }],
            exportFormatStats: [{ format: 'PDF', count: 10 }],
            topReports: [
              {
                reportId: 'rep-1',
                code: 'REP-HR-001',
                name: 'Employee Master Report',
                category: 'hr',
                count: 22,
              },
            ],
            scheduledVsManual: [{ triggerType: 'manual', count: 18 }],
            recentActivity: [],
          },
          meta: { requestId: 'req-rep-dash' },
        };
      }
      if (url === '/reports/library') {
        return {
          success: true,
          data: [
            {
              id: 'rep-1',
              code: 'REP-HR-001',
              name: 'Employee Master Report',
              description: 'Complete employee directory',
              category: 'hr',
              module: 'hr',
              reportType: 'detailed',
              isSystem: true,
              isTemplate: false,
              dataSourceKey: 'hr.employee_master',
              availableFilters: ['dateRange', 'departmentId', 'status'],
              availableColumns: [{ key: 'employeeCode', header: 'Emp Code', format: 'text' }],
              requiredPermissions: ['employees.read'],
              ownerUserId: null,
              ownerName: null,
              departmentId: null,
              visibility: 'company',
              isConfidential: false,
              isActive: true,
              isFavorite: true,
              lastExecutedAt: null,
              executionCount: 22,
              definitionJson: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-rep-lib' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    const dash = renderWithProviders(<App />, { initialEntries: ['/reports/dashboard'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Report Management Dashboard' })).toBeTruthy();
      expect(screen.getByText('126')).toBeTruthy();
      expect(screen.getAllByText('Employee Master Report').length).toBeGreaterThanOrEqual(1);
    });
    dash.unmount();

    const lib = renderWithProviders(<App />, { initialEntries: ['/reports/library'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Centralized Report Library' })).toBeTruthy();
      expect(screen.getByText('REP-HR-001')).toBeTruthy();
    });
    lib.unmount();
  });

  it('renders Dynamic Report Viewer (/reports/view/:reportId) and Module Reports Hub (/reports/leave)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/reports/filter-options') {
        return {
          success: true,
          data: {
            departments: [{ id: 'dept-1', name: 'Operations' }],
            employees: [{ id: 'emp-1', name: 'Rajesh Kumar', code: 'EMP-001' }],
            customers: [],
            suppliers: [],
            sites: [],
            elevators: [],
            users: [],
            financialYears: ['2026-2027'],
          },
          meta: { requestId: 'req-opts' },
        };
      }
      if (url.startsWith('/reports/saved-filters')) {
        return {
          success: true,
          data: [],
          meta: { requestId: 'req-sf' },
        };
      }
      if (url === '/reports/library') {
        return {
          success: true,
          data: [
            {
              id: 'rep-lv-1',
              code: 'REP-LV-001',
              name: 'Leave Balance Register',
              description: 'Employee annual leave quota and remaining balances',
              category: 'leave',
              module: 'leave',
              reportType: 'detailed',
              isSystem: true,
              isTemplate: false,
              dataSourceKey: 'leave.balances',
              availableFilters: ['departmentId', 'employeeId'],
              availableColumns: [{ key: 'employeeName', header: 'Employee', format: 'text' }],
              requiredPermissions: ['leave.read'],
              ownerUserId: null,
              ownerName: null,
              departmentId: null,
              visibility: 'company',
              isConfidential: false,
              isActive: true,
              isFavorite: false,
              lastExecutedAt: null,
              executionCount: 3,
              definitionJson: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-lib-lv' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    vi.spyOn(apiClient, 'apiPost').mockImplementation(async (url: string) => {
      if (url === '/reports/rep-lv-1/execute') {
        return {
          success: true,
          data: {
            report: {
              id: 'rep-lv-1',
              code: 'REP-LV-001',
              name: 'Leave Balance Register',
              description: 'Employee annual leave quota and remaining balances',
              category: 'leave',
              module: 'leave',
              reportType: 'detailed',
              isSystem: true,
              isTemplate: false,
              dataSourceKey: 'leave.balances',
              availableFilters: ['departmentId', 'employeeId'],
              availableColumns: [
                { key: 'employeeName', header: 'Employee', format: 'text' },
                { key: 'remainingDays', header: 'Remaining Days', format: 'number' },
              ],
              requiredPermissions: ['leave.read'],
              ownerUserId: null,
              ownerName: null,
              departmentId: null,
              visibility: 'company',
              isConfidential: false,
              isActive: true,
              isFavorite: false,
              lastExecutedAt: null,
              executionCount: 4,
              definitionJson: null,
              recordEntityType: 'leave_request',
              recordRouteBase: '/hr/leave',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            executionId: 'exec-1',
            columns: [
              { key: 'employeeName', header: 'Employee', format: 'text' },
              { key: 'remainingDays', header: 'Remaining Days', format: 'number' },
            ],
            rows: [{ id: 'row-1', employeeName: 'Rajesh Kumar', remainingDays: 9 }],
            summary: [{ label: 'Leave Balance Entries', value: '1' }],
            totals: { remainingDays: 9 },
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
          meta: { requestId: 'req-exec' },
        };
      }
      return { success: true, data: {}, meta: { requestId: 'req-post' } };
    });

    const hub = renderWithProviders(<App />, { initialEntries: ['/reports/leave'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Leave Management' })).toBeTruthy();
      expect(screen.getByText('Leave Balance Register')).toBeTruthy();
    });
    hub.unmount();

    const viewer = renderWithProviders(<App />, { initialEntries: ['/reports/view/rep-lv-1'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Leave Balance Register' })).toBeTruthy();
      expect(screen.getByText('Rajesh Kumar')).toBeTruthy();
      expect(screen.getByText('Total Remaining Days')).toBeTruthy();
    });
    viewer.unmount();
  });

  it('renders Report Export History (/reports/exports) and Execution History (/reports/history)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url.startsWith('/reports/exports')) {
        return {
          success: true,
          data: [
            {
              id: 'exp-1',
              executionId: 'exec-1',
              reportId: 'rep-1',
              reportCode: 'REP-FIN-001',
              reportName: 'Revenue Summary',
              requestedByUserId: 'u-1',
              requestedByName: 'CEO Admin',
              exportFormat: 'xlsx',
              exportScope: 'filtered',
              fileName: 'revotek_rep_fin_001.xlsx',
              fileSizeBytes: 18432,
              mediaAssetId: null,
              status: 'completed',
              failureReason: null,
              downloadCount: 2,
              lastDownloadedAt: null,
              expiresAt: null,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-exp',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      if (url.startsWith('/reports/executions')) {
        return {
          success: true,
          data: [
            {
              id: 'exec-1',
              reportId: 'rep-1',
              reportCode: 'REP-FIN-001',
              reportName: 'Revenue Summary',
              category: 'finance',
              scheduleId: null,
              triggerType: 'manual',
              executedByUserId: 'u-1',
              executedByName: 'CEO Admin',
              appliedFilters: {},
              status: 'completed',
              recordCount: 14,
              durationMs: 42,
              errorMessage: null,
              startedAt: new Date().toISOString(),
              completedAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-exec-hist',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    const expPage = renderWithProviders(<App />, { initialEntries: ['/reports/exports'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Export History' })).toBeTruthy();
      expect(screen.getByText('revotek_rep_fin_001.xlsx')).toBeTruthy();
    });
    expPage.unmount();

    const histPage = renderWithProviders(<App />, { initialEntries: ['/reports/history'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Report Execution History' })).toBeTruthy();
      expect(screen.getByText('Revenue Summary')).toBeTruthy();
    });
    histPage.unmount();
  });

  it('renders No-Code Custom Report Builder (/reports/builder) with data sources and fields', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/reports/builder/sources') {
        return {
          success: true,
          data: [
            {
              key: 'amc_contracts',
              module: 'amc',
              label: 'AMC Contracts Portfolio',
              description: 'Active and historical AMC portfolio',
              requiredPermissions: ['amc.read'],
              allowedJoins: [],
              fields: [
                {
                  key: 'contractNumber',
                  label: 'Contract #',
                  description: 'Contract ID',
                  type: 'text',
                  format: 'text',
                  aggregatable: false,
                  groupable: false,
                },
                {
                  key: 'contractValue',
                  label: 'Contract Value',
                  description: 'INR amount',
                  type: 'currency',
                  format: 'currency',
                  aggregatable: true,
                  groupable: false,
                },
              ],
            },
          ],
          meta: { requestId: 'req-builder-src' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    const builder = renderWithProviders(<App />, { initialEntries: ['/reports/builder'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'No-Code Custom Report Builder' })).toBeTruthy();
      expect(screen.getByText('AMC Contracts Portfolio')).toBeTruthy();
      expect(screen.getByText('contractValue')).toBeTruthy();
    });
    builder.unmount();
  });

  it('renders Scheduled Reports (/reports/schedules) with cadence and recipients', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/reports/schedules') {
        return {
          success: true,
          data: [
            {
              id: 'sched-1',
              reportId: 'rep-1',
              reportCode: 'REP-AMC-001',
              reportName: 'Active AMC Portfolio',
              name: 'Monday Executive Digest',
              frequency: 'weekly',
              executionTime: '08:30',
              dayOfWeek: 1,
              dayOfMonth: null,
              intervalDays: null,
              timezone: 'Asia/Kolkata',
              exportFormat: 'pdf',
              savedFilters: null,
              isEnabled: true,
              isPaused: false,
              nextRunAt: new Date().toISOString(),
              lastRunAt: null,
              lastStatus: 'completed',
              lastError: null,
              ownerUserId: 'u-1',
              ownerName: 'CEO Admin',
              recipients: [
                {
                  id: 'rec-1',
                  recipientType: 'user',
                  userId: 'u-1',
                  userName: 'CEO Admin',
                  email: 'ceo@revotek.in',
                },
              ],
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-sched-list' },
        };
      }
      if (url === '/reports/library') {
        return { success: true, data: [], meta: { requestId: 'req-lib' } };
      }
      if (url === '/reports/filter-options') {
        return {
          success: true,
          data: { departments: [], employees: [], customers: [], suppliers: [], sites: [], elevators: [], users: [], financialYears: [] },
          meta: { requestId: 'req-opts' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    const sched = renderWithProviders(<App />, { initialEntries: ['/reports/schedules'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Scheduled Reports' })).toBeTruthy();
      expect(screen.getByText('Monday Executive Digest')).toBeTruthy();
      expect(screen.getByText('CEO Admin')).toBeTruthy();
    });
    sched.unmount();
  });

  it('renders Shared Reports & Access Governance (/reports/shared)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/reports/shared-with-me') {
        return {
          success: true,
          data: [
            {
              share: {
                id: 'sh-1',
                reportId: 'rep-shared-1',
                shareTargetType: 'user',
                targetUserId: 'u-1',
                targetUserName: 'CEO Admin',
                targetDepartmentId: null,
                targetDepartmentName: null,
                targetRoleId: null,
                targetRoleName: null,
                canEdit: false,
                canExport: true,
                sharedByUserId: 'u-2',
                createdAt: new Date().toISOString(),
              },
              sharedByName: 'Finance Controller',
              report: {
                id: 'rep-shared-1',
                code: 'REP-CUST-101',
                name: 'Q3 Pending Invoice Aging',
                description: 'Shared financial aging report',
                category: 'finance',
                module: 'finance',
                reportType: 'custom',
                isSystem: false,
                isTemplate: false,
                dataSourceKey: 'finance_cashflow',
                availableFilters: ['dateRange'],
                availableColumns: [{ key: 'month', header: 'Month', format: 'text' }],
                requiredPermissions: ['finance.read'],
                ownerUserId: 'u-2',
                ownerName: 'Finance Controller',
                departmentId: null,
                visibility: 'private',
                isConfidential: false,
                isActive: true,
                isFavorite: false,
                lastExecutedAt: null,
                executionCount: 2,
                definitionJson: null,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
            },
          ],
          meta: { requestId: 'req-shared' },
        };
      }
      if (url === '/reports/library') {
        return { success: true, data: [], meta: { requestId: 'req-my-lib' } };
      }
      if (url === '/reports/filter-options') {
        return {
          success: true,
          data: { departments: [], employees: [], customers: [], suppliers: [], sites: [], elevators: [], users: [], roles: [], financialYears: [] },
          meta: { requestId: 'req-opts' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    const shared = renderWithProviders(<App />, { initialEntries: ['/reports/shared'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Shared Reports & Access Governance' })).toBeTruthy();
      expect(screen.getByText('Q3 Pending Invoice Aging')).toBeTruthy();
      expect(screen.getByText('Can Export')).toBeTruthy();
    });
    shared.unmount();
  });

  it('renders CEO Executive Business Reports (/reports/ceo) with scorecard and comparison chart', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/reports/library') {
        return {
          success: true,
          data: [
            {
              id: 'ceo-1',
              code: 'REP-CEO-001',
              name: 'Overall Business Performance',
              description: 'Executive cross-module scorecard',
              category: 'ceo',
              module: 'ceo',
              reportType: 'summary',
              isSystem: true,
              isTemplate: false,
              dataSourceKey: 'ceo.overall_performance',
              availableFilters: ['dateRange'],
              availableColumns: [{ key: 'metric', header: 'Business KPI', format: 'text' }],
              requiredPermissions: ['finance.read'],
              ownerUserId: null,
              ownerName: null,
              departmentId: null,
              visibility: 'company',
              isConfidential: true,
              isActive: true,
              isFavorite: false,
              lastExecutedAt: null,
              executionCount: 10,
              definitionJson: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-ceo-lib' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    vi.spyOn(apiClient, 'apiPost').mockImplementation(async (url: string) => {
      if (url.includes('REP-CEO-001')) {
        return {
          success: true,
          data: {
            report: { id: 'ceo-1', code: 'REP-CEO-001', name: 'Overall Business Performance' },
            executionId: 'ex-1',
            columns: [],
            rows: [
              { id: 'rev', metric: 'Total Recognized Revenue', sourceModule: 'Finance & Sales', value: '₹12,50,000' },
            ],
            summary: [{ label: 'Recognized Revenue', value: '₹12,50,000' }],
            totals: {},
            pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
          },
          meta: { requestId: 'req-ceo-exec' },
        };
      }
      if (url.includes('REP-CEO-003')) {
        return {
          success: true,
          data: {
            report: { id: 'ceo-3', code: 'REP-CEO-003', name: 'Income vs Expense Comparison' },
            executionId: 'ex-2',
            columns: [],
            rows: [{ month: '2026-12', totalIncome: 500000, totalExpense: 250000, netVariance: 250000 }],
            summary: [],
            totals: {},
            pagination: { page: 1, pageSize: 12, totalItems: 1, totalPages: 1 },
          },
          meta: { requestId: 'req-ceo-chart' },
        };
      }
      return { success: true, data: {}, meta: { requestId: 'req-post' } };
    });

    const ceo = renderWithProviders(<App />, { initialEntries: ['/reports/ceo'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'CEO Executive Business Reports' })).toBeTruthy();
      expect(screen.getAllByText('₹12,50,000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Overall Business Performance')).toBeTruthy();
    });
    ceo.unmount();
  });

  it('renders Report Settings & Corporate Branding (/reports/settings)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/reports/settings') {
        return {
          success: true,
          data: {
            headerText: 'Revotek Elevators MIS',
            footerText: 'Confidential — Internal Only',
            dateFormat: 'DD MMM YYYY',
            currencySymbol: '₹',
            financialYearStartMonth: 4,
            defaultExportFormat: 'pdf',
            defaultPageSize: 'A4',
            pdfOrientation: 'auto',
            includeCompanyLogo: true,
            includeConfidentialityLabel: true,
            excelFreezeHeader: true,
            excelAutoFilter: true,
            fileNamePrefix: 'revotek',
            retentionDays: 90,
            syncExportMaxRows: 1500,
            maxExportRows: 25000,
            defaultScheduleTimezone: 'Asia/Kolkata',
            allowExternalScheduleEmails: false,
            allowUserReportSharing: true,
            companyName: 'Revotek Elevators Pvt Ltd',
            companyLogoUrl: null,
            companyEmail: 'accounts@revotek.in',
            companyPhone: '+91-9876543210',
            companyAddress: 'Ahmedabad',
            companyGstin: '24AABCR1234A1Z5',
          },
          meta: { requestId: 'req-settings' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-lookup' } };
    });

    const settingsPage = renderWithProviders(<App />, { initialEntries: ['/reports/settings'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Report Settings & Corporate Branding' })).toBeTruthy();
      expect(screen.getByText('Revotek Elevators Pvt Ltd')).toBeTruthy();
      expect(screen.getByText('24AABCR1234A1Z5')).toBeTruthy();
    });
    settingsPage.unmount();
  });

  it('renders Administration Dashboard (/admin/dashboard) and upgraded Users page (/admin/users)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/admin/dashboard') {
        return {
          success: true,
          data: {
            kpis: {
              totalUsers: 24,
              activeUsers: 20,
              inactiveUsers: 2,
              lockedOrSuspendedUsers: 2,
              pendingInvitations: 1,
              totalRoles: 12,
              totalDepartments: 8,
              activeSessions: 9,
              failedLogins24h: 3,
              pendingAccessRequests: 1,
              securityAlertsOpen: 1,
            },
            monthlyUserGrowth: [{ month: '2026-12', newUsers: 4, totalUsers: 24 }],
            departmentDistribution: [{ departmentName: 'Operations', userCount: 10 }],
            roleDistribution: [{ roleName: 'Technician', userCount: 9 }],
            loginTrends: [{ date: '2026-12-06', success: 31, failed: 3 }],
            recentAdminActivities: [
              {
                id: 'aud-1',
                action: 'users.unlock',
                entityType: 'user',
                entityId: 'u-1',
                actorName: 'CEO Admin',
                actorEmail: 'ceo@revotek.in',
                ipAddress: '127.0.0.1',
                requestId: 'req-1',
                createdAt: new Date().toISOString(),
              },
            ],
            recentSecurityEvents: [
              {
                id: 'sec-1',
                eventType: 'lockout',
                severity: 'high',
                description: 'Repeated invalid passwords for field account',
                ipAddress: '10.0.0.5',
                isResolved: false,
                createdAt: new Date().toISOString(),
              },
            ],
            healthSummary: {
              apiStatus: 'healthy',
              databaseStatus: 'healthy',
              smtpConfigured: true,
              cloudinaryConfigured: true,
              maintenanceMode: false,
            },
          },
          meta: { requestId: 'req-admin-dash' },
        };
      }
      if (url === '/users') {
        return {
          success: true,
          data: [
            {
              id: 'u-100',
              email: 'engineer@revotek.in',
              username: 'eng.rahul',
              fullName: 'Rahul Engineer',
              phone: '+91 9999900001',
              status: 'suspended',
              mustChangePassword: false,
              lastLoginAt: null,
              createdAt: new Date().toISOString(),
              employeeCode: 'EMP-042',
              departmentName: 'Field Service',
              designationName: 'Senior Technician',
              activeSessionCount: 0,
              roles: [{ id: 'r-1', code: 'technician', name: 'Technician' }],
            },
          ],
          meta: {
            requestId: 'req-users',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-generic' } };
    });

    const dash = renderWithProviders(<App />, { initialEntries: ['/admin/dashboard'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Administration Dashboard' })).toBeTruthy();
      expect(screen.getByText('users.unlock')).toBeTruthy();
      expect(screen.getByText('Repeated invalid passwords for field account')).toBeTruthy();
    });
    dash.unmount();

    const users = renderWithProviders(<App />, { initialEntries: ['/admin/users'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'User Management' })).toBeTruthy();
      expect(screen.getByText('Rahul Engineer')).toBeTruthy();
      expect(screen.getByText('EMP-042')).toBeTruthy();
      expect(screen.getByText('Suspended')).toBeTruthy();
    });
    users.unmount();
  });

  it('renders Roles & Permissions (/admin/roles) with Clone/Assigned Users and Permission Matrix (/admin/permissions)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/roles') {
        return {
          success: true,
          data: [
            {
              id: 'role-custom-1',
              code: 'branch_lead',
              name: 'Branch Lead',
              description: 'Branch operations role',
              isSystem: false,
              isActive: true,
              hierarchyLevel: 35,
              permissionIds: ['perm-1'],
              userCount: 1,
            },
          ],
          meta: { requestId: 'req-roles' },
        };
      }
      if (url === '/roles/permissions') {
        return {
          success: true,
          data: [
            {
              id: 'perm-1',
              code: 'users.read',
              module: 'users',
              action: 'read',
              category: 'administration',
              isSensitive: true,
              description: 'View user accounts',
            },
          ],
          meta: { requestId: 'req-perms' },
        };
      }
      if (url === '/roles/role-custom-1') {
        return {
          success: true,
          data: {
            role: {
              id: 'role-custom-1',
              code: 'branch_lead',
              name: 'Branch Lead',
              description: 'Branch operations role',
              isSystem: false,
              isActive: true,
              hierarchyLevel: 35,
              permissionIds: ['perm-1'],
              userCount: 1,
            },
            assignedUsers: [
              {
                id: 'u-1',
                fullName: 'Kiran Patel',
                email: 'kiran@revotek.in',
                status: 'active',
                departmentName: 'Operations',
              },
            ],
          },
          meta: { requestId: 'req-role-detail' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-generic' } };
    });

    const rolesView = renderWithProviders(<App />, { initialEntries: ['/admin/roles'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Roles & Permissions' })).toBeTruthy();
      expect(screen.getByText('Kiran Patel')).toBeTruthy();
      expect(screen.getByText('Clone')).toBeTruthy();
    });
    rolesView.unmount();

    const permsView = renderWithProviders(<App />, { initialEntries: ['/admin/permissions'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Permission Management & RBAC Matrix' })).toBeTruthy();
      expect(screen.getByText('users.read')).toBeTruthy();
      expect(screen.getByText('Sensitive')).toBeTruthy();
    });
    permsView.unmount();
  });

  it('renders Departments Overview (/admin/departments) and Reporting Hierarchy (/admin/hierarchy)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/admin/departments-summary') {
        return {
          success: true,
          data: [
            {
              id: 'dept-1',
              code: 'AMC',
              name: 'AMC Operations',
              description: 'Preventive maintenance',
              isActive: true,
              headEmployeeId: 'emp-1',
              headEmployeeName: 'Meera Joshi',
              headEmployeeCode: 'EMP-010',
              employeeCount: 8,
              linkedUserCount: 6,
              designationCount: 1,
              designations: [
                { id: 'des-1', code: 'AMC_SUP', name: 'AMC Supervisor', level: 3, isActive: true },
              ],
            },
          ],
          meta: { requestId: 'req-dept-summary' },
        };
      }
      if (url === '/admin/org-hierarchy') {
        return {
          success: true,
          data: {
            nodes: [
              {
                id: 'emp-1',
                employeeCode: 'EMP-010',
                fullName: 'Meera Joshi',
                email: 'meera@revotek.in',
                status: 'active',
                departmentId: 'dept-1',
                departmentName: 'AMC Operations',
                designationId: 'des-1',
                designationName: 'AMC Supervisor',
                designationLevel: 3,
                reportingManagerId: null,
                userId: 'u-10',
                userStatus: 'active',
                userRoles: ['Manager'],
                directReportCount: 0,
              },
            ],
            stats: {
              totalEmployees: 1,
              linkedErpUsers: 1,
              departmentsCovered: 1,
              rootLeaders: 1,
            },
          },
          meta: { requestId: 'req-hierarchy' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-generic' } };
    });

    const deptView = renderWithProviders(<App />, { initialEntries: ['/admin/departments'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Departments & Designations Overview' })).toBeTruthy();
      expect(screen.getByText('AMC Operations')).toBeTruthy();
      expect(screen.getByText('Meera Joshi (EMP-010)')).toBeTruthy();
    });
    deptView.unmount();

    const treeView = renderWithProviders(<App />, { initialEntries: ['/admin/hierarchy'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Organizational Reporting Hierarchy' })).toBeTruthy();
      expect(screen.getByText('Meera Joshi')).toBeTruthy();
      expect(screen.getByText('ERP: Manager')).toBeTruthy();
    });
    treeView.unmount();
  });

  it('renders Company Settings, System Settings, Maintenance Banner & Workflows Edit (/admin/company-settings, /admin/system-settings, /admin/workflows)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/admin/public-config') {
        return {
          success: true,
          data: {
            maintenanceMode: true,
            maintenanceBanner: 'Scheduled maintenance tonight at 11 PM IST',
          },
          meta: { requestId: 'req-pub' },
        };
      }
      if (url === '/admin/company-settings') {
        return {
          success: true,
          data: {
            companyName: 'Revotek Elevators',
            legalName: 'Revotek Elevators Pvt. Ltd.',
            gstin: '29AABCR1234M1Z5',
            pan: 'AABCR1234M',
            cin: '',
            email: 'revotekservices@gmail.com',
            phone: '+91 92659 99898',
            alternatePhone: '+91 98981 82761',
            website: 'https://www.revotekelevators.com',
            address: 'Bengaluru',
            registeredAddress: 'Bengaluru',
            currencyCode: 'INR',
            financialYearStartMonth: 4,
            timezone: 'Asia/Kolkata',
            dateFormat: 'DD MMM YYYY',
            timeFormat: '12h',
            defaultLanguage: 'en-IN',
            workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
            officeHoursStart: '09:30',
            officeHoursEnd: '18:30',
            logoMediaId: null,
            logoUrl: null,
          },
          meta: { requestId: 'req-company' },
        };
      }
      if (url === '/admin/workflows') {
        return {
          success: true,
          data: [
            {
              id: 'wf-1',
              workflowCode: 'WF-PO-01',
              moduleName: 'Purchase Management',
              workflowName: 'Standard PO Approval',
              approverRoleCode: 'inventory_manager',
              minAmountThreshold: '25000.00',
              maxAmountThreshold: '100000.00',
              stepOrder: 1,
              description: 'PO approvals above 25k',
              isActive: true,
            },
          ],
          meta: { requestId: 'req-wf' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-generic' } };
    });

    const companyView = renderWithProviders(<App />, { initialEntries: ['/admin/company-settings'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Company Settings' })).toBeTruthy();
      expect(screen.getByText('Scheduled maintenance tonight at 11 PM IST')).toBeTruthy();
      expect(screen.getByDisplayValue('https://www.revotekelevators.com')).toBeTruthy();
    });
    companyView.unmount();

    const wfView = renderWithProviders(<App />, { initialEntries: ['/admin/workflows'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Approval Workflows' })).toBeTruthy();
      expect(screen.getByText('WF-PO-01')).toBeTruthy();
      expect(screen.getByText('Step 1')).toBeTruthy();
    });
    wfView.unmount();
  });

  it('renders Security Settings, Login History & Alerts, and Active Sessions (/admin/security-settings, /admin/login-history, /admin/sessions)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/admin/security-policy') {
        return {
          success: true,
          data: {
            minPasswordLength: 10,
            requireSpecialChar: true,
            passwordExpiryDays: 90,
            maxFailedLoginAttempts: 5,
            lockoutDurationMinutes: 30,
            sessionTimeoutMinutes: 240,
            enforceMustChangePassword: true,
            otpExpiryMinutes: 10,
            sendLoginAlertEmail: false,
            mfaReadinessEnabled: true,
          },
          meta: { requestId: 'req-sec-pol' },
        };
      }
      if (url === '/admin/login-events') {
        return {
          success: true,
          data: [
            {
              id: 'le-10',
              userId: 'u-1',
              userName: 'Vikram Singh',
              email: 'vikram@revotek.in',
              eventType: 'login_failed',
              ipAddress: '192.168.1.44',
              userAgent: 'Mozilla/5.0',
              failureReason: 'invalid_password',
              requestId: 'req-10',
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-le',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      if (url === '/admin/security-events') {
        return {
          success: true,
          data: [
            {
              id: 'sec-10',
              eventType: 'account_lockout',
              severity: 'high',
              userId: 'u-1',
              userEmail: 'vikram@revotek.in',
              ipAddress: '192.168.1.44',
              description: 'Locked after 5 failed password attempts',
              isResolved: false,
              resolvedAt: null,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-se',
            pagination: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
          },
        };
      }
      if (url === '/admin/sessions') {
        return {
          success: true,
          data: [
            {
              id: 'sess-10',
              userId: 'u-1',
              userName: 'Vikram Singh',
              userEmail: 'vikram@revotek.in',
              ipAddress: '10.10.2.1',
              userAgent: 'Chrome',
              deviceType: 'web',
              deviceLabel: 'Desktop Web Browser',
              expiresAt: new Date(Date.now() + 86400_000).toISOString(),
              revokedAt: null,
              revokeReason: null,
              lastSeenAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              isCurrent: true,
            },
          ],
          meta: {
            requestId: 'req-sess',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-generic' } };
    });

    const secView = renderWithProviders(<App />, { initialEntries: ['/admin/security-settings'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Security Settings' })).toBeTruthy();
      expect(screen.getByDisplayValue('240')).toBeTruthy();
    });
    secView.unmount();

    const histView = renderWithProviders(<App />, { initialEntries: ['/admin/login-history'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Login History & Security Events' })).toBeTruthy();
      expect(screen.getByText('Locked after 5 failed password attempts')).toBeTruthy();
      expect(screen.getByText('192.168.1.44')).toBeTruthy();
    });
    histView.unmount();

    const sessView = renderWithProviders(<App />, { initialEntries: ['/admin/sessions'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Active Session Management' })).toBeTruthy();
      expect(screen.getByText('Current Session')).toBeTruthy();
      expect(screen.getByText('Desktop Web Browser')).toBeTruthy();
    });
    sessView.unmount();
  });

  it('renders Audit Logs diff viewer & Access Requests workflow (/admin/audit-logs, /admin/access-requests)', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/admin/audit-logs') {
        return {
          success: true,
          data: [
            {
              id: 'log-1',
              actorName: 'System Admin',
              actorEmail: 'sys@revotek.in',
              module: 'users',
              action: 'users.suspend',
              entityType: 'user',
              entityId: 'u-5',
              beforeData: { status: 'active' },
              afterData: { status: 'suspended' },
              ipAddress: '127.0.0.1',
              requestId: 'req-audit-1',
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-audits',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      if (url === '/admin/access-requests') {
        return {
          success: true,
          data: [
            {
              id: 'ar-1',
              requestNumber: 'AR-202612-5001',
              requesterUserId: 'u-99',
              requesterName: 'Deepak Verma',
              requesterEmail: 'deepak@revotek.in',
              requestType: 'temporary_access',
              targetModule: 'Finance',
              targetPermissionCode: 'finance.export',
              targetRoleId: null,
              targetRoleName: null,
              targetDepartmentId: null,
              targetDepartmentName: null,
              reason: 'Year-end GST reconciliation',
              durationDays: 14,
              expiresAt: null,
              status: 'pending_ceo',
              requiresCeoApproval: true,
              managerComments: 'Approved',
              adminComments: 'Verified',
              ceoComments: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-ar',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-generic' } };
    });

    const auditView = renderWithProviders(<App />, { initialEntries: ['/admin/audit-logs'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Audit Logs' })).toBeTruthy();
      expect(screen.getByText('users.suspend')).toBeTruthy();
      expect(screen.getByText('Export CSV')).toBeTruthy();
    });
    auditView.unmount();

    const arView = renderWithProviders(<App />, { initialEntries: ['/admin/access-requests'] });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Access Request Management' })).toBeTruthy();
      expect(screen.getByText('AR-202612-5001')).toBeTruthy();
      expect(screen.getByText('CEO approval required')).toBeTruthy();
    });
    arView.unmount();
  });

  it('renders Backup Recovery, System Health, Feature Management, Import/Export Monitor & Admin Settings', async () => {
    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/admin/backups') {
        return {
          success: true,
          data: [
            {
              id: 'bkp-1',
              backupCode: 'BKP-20261206-1001',
              backupType: 'manual',
              storageProvider: 'postgresql_pg_dump',
              fileSizeBytes: null,
              checksumSha256: 'abc1234567890fedcba',
              status: 'completed',
              verifiedRecoverable: true,
              retentionUntil: null,
              initiatedByName: 'CEO Admin',
              restoreRequestedByName: null,
              restoreApprovedByName: null,
              notes: 'Daily verification',
              startedAt: new Date().toISOString(),
              completedAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-bkp' },
        };
      }
      if (url === '/admin/system-health') {
        return {
          success: true,
          data: {
            overallStatus: 'healthy',
            apiVersion: '2.0.0',
            environment: 'production',
            uptimeSeconds: 3600,
            maintenanceMode: false,
            database: { status: 'healthy', latencyMs: 4 },
            smtp: { status: 'healthy', configured: true, issues: [] },
            cloudinary: { status: 'healthy', configured: true, assetCount: 22 },
            scheduler: { status: 'healthy', failedJobs24h: 0, activeReportSchedules: 5 },
            recentFailures: [],
          },
          meta: { requestId: 'req-health' },
        };
      }
      if (url === '/admin/features') {
        return {
          success: true,
          data: [
            {
              id: 'flag-1',
              featureKey: 'reports_module',
              module: 'reports',
              name: 'Centralized Reports Engine',
              description: 'Interactive BI exports',
              isEnabled: true,
              dependsOnKeys: [],
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { requestId: 'req-flags' },
        };
      }
      if (url === '/admin/import-export') {
        return {
          success: true,
          data: [
            {
              id: 'ie-1',
              source: 'report_export',
              operationType: 'export',
              module: 'hr',
              title: 'Employee Roster Export',
              format: 'XLSX',
              status: 'completed',
              actorName: 'HR Manager',
              fileSizeBytes: 12000,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: {
            requestId: 'req-ie',
            pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          },
        };
      }
      if (url === '/admin/settings') {
        return {
          success: true,
          data: {
            auditRetentionDays: 365,
            loginHistoryRetentionDays: 180,
            accessRequestRequireCeoForSensitive: true,
            allowSelfServiceAccessRequests: true,
            defaultTemporaryAccessHours: 48,
            enableSecurityAlertEmails: true,
            backupRetentionDays: 90,
          },
          meta: { requestId: 'req-mod-set' },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-generic' } };
    });

    const bkp = renderWithProviders(<App />, { initialEntries: ['/admin/backups'] });
    await waitFor(() => expect(screen.getByText('BKP-20261206-1001')).toBeTruthy());
    expect(screen.getByText(/This page is only a log/)).toBeTruthy();
    bkp.unmount();

    const hlth = renderWithProviders(<App />, { initialEntries: ['/admin/system-health'] });
    await waitFor(() => expect(screen.getByText('Probe latency: 4 ms')).toBeTruthy());
    hlth.unmount();

    const feat = renderWithProviders(<App />, { initialEntries: ['/admin/features'] });
    await waitFor(() => expect(screen.getByText('Centralized Reports Engine')).toBeTruthy());
    feat.unmount();

    const mon = renderWithProviders(<App />, { initialEntries: ['/admin/import-export'] });
    await waitFor(() => expect(screen.getByText('Employee Roster Export')).toBeTruthy());
    mon.unmount();

    const sets = renderWithProviders(<App />, { initialEntries: ['/admin/settings'] });
    await waitFor(() => expect(screen.getByDisplayValue('365')).toBeTruthy());
    sets.unmount();
  });

  it('renders redesigned SaaS KPI sections, loading skeleton, derived ratios, warning states, and card navigation', async () => {
    type MockDashboardResult = {
      success: true;
      data: unknown;
      meta: { requestId: string };
    };
    let resolveDashboard!: (value: MockDashboardResult) => void;
    const deferredDashboard = new Promise<MockDashboardResult>((resolve) => {
      resolveDashboard = resolve;
    });

    vi.spyOn(apiClient, 'apiGet').mockImplementation(async (url: string) => {
      if (url === '/dashboard/overview') {
        return deferredDashboard;
      }
      if (url === '/hr/employees') {
        return {
          success: true,
          data: [],
          meta: {
            requestId: 'req-emp-nav',
            pagination: { page: 1, pageSize: 25, totalItems: 0, totalPages: 1 },
          },
        };
      }
      return { success: true, data: [], meta: { requestId: 'req-other' } };
    });

    const authorizedUser: AuthenticatedUserSummary = {
      ...TEST_CEO_USER,
      permissions: [
        'users.read',
        'roles.read',
        'employees.read',
        'attendance.read',
        'tasks.read',
        'leads.read',
        'customers.read',
        'amc.read',
        'inventory.read',
        'invoices.read',
        'expenses.read',
        'payments.read',
      ],
    };

    renderWithProviders(<App />, {
      initialEntries: ['/'],
      initialUser: authorizedUser,
    });

    expect(screen.getByLabelText('Loading dashboard metrics')).toBeTruthy();

    resolveDashboard({
      success: true,
      data: {
        range: {
          preset: 'month',
          fromDate: '2026-12-01',
          toDate: '2026-12-07',
        },
        platformSummary: {
          activeUsers: 18,
          configuredRoles: 6,
          databaseConnected: true,
        },
        kpis: [
          { key: 'totalEmployees', label: 'Total Employees', value: 20, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 5' },
          { key: 'presentToday', label: 'Present Today', value: 16, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 5' },
          { key: 'absentToday', label: 'Absent Today', value: 0, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 5' },
          { key: 'activeTasks', label: 'Active Tasks', value: 10, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 7' },
          { key: 'pendingTasks', label: 'Pending Tasks', value: 4, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 7' },
          { key: 'overdueTasks', label: 'Overdue Tasks', value: 0, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 7' },
          { key: 'totalLeads', label: 'Total Leads', value: 34, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 8' },
          { key: 'newInquiries', label: 'New Inquiries', value: 9, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 8' },
          { key: 'totalCustomers', label: 'Total Customers', value: 120, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 9' },
          { key: 'activeAmcContracts', label: 'Active AMC Contracts', value: 52, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 11' },
          { key: 'expiringAmcContracts', label: 'Expiring AMC Contracts', value: 5, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 11' },
          { key: 'lowStockItems', label: 'Low Stock Items', value: 3, format: 'number', moduleStatus: 'live', sourcePhase: 'Phase 13' },
          { key: 'monthlyRevenue', label: 'Monthly Revenue', value: 1250000, format: 'currency', moduleStatus: 'live', sourcePhase: 'Phase 15' },
          { key: 'monthlyExpenses', label: 'Monthly Expenses', value: 420000, format: 'currency', moduleStatus: 'live', sourcePhase: 'Phase 15' },
          { key: 'outstandingPayments', label: 'Outstanding Payments', value: null, format: 'currency', moduleStatus: 'restricted', sourcePhase: 'Phase 15' },
        ],
        charts: [],
      },
      meta: { requestId: 'req-dash-saas' },
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'System Overview' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'HR & Attendance' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Task Management' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'CRM & Customers' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'AMC Management' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Inventory' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Finance' })).toBeTruthy();
    });

    // Derived attendance & pending ratios
    expect(screen.getByText('16 of 20 present')).toBeTruthy();
    expect(screen.getByText('80%')).toBeTruthy();
    expect(screen.getByText('4 of 10 active')).toBeTruthy();
    expect(screen.getByText('40%')).toBeTruthy();

    // Healthy vs attention warning states
    expect(screen.getByText('No overdue tasks')).toBeTruthy();
    expect(screen.getByText('Reorder alerts active')).toBeTruthy();

    // INR currency formatting & restricted state
    expect(screen.getByText('₹12,50,000')).toBeTruthy();
    expect(screen.getAllByText('Restricted').length).toBeGreaterThanOrEqual(2);

    // Authorized card click navigation to /hr/employees
    fireEvent.click(screen.getByRole('button', { name: /Total Employees — Open Employees directory/i }));
    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: 'Employee Directory' })).toBeTruthy();
      },
      { timeout: 5000 },
    );
  });

  it('renders Guidance Book with module tabs, workflows, cross-module connections, and downloads', async () => {
    vi.spyOn(apiClient, 'apiGet').mockResolvedValue({
      success: true,
      data: [],
      meta: { requestId: 'req-guide-init' },
    });
    const getBlobSpy = vi.spyOn(apiClient, 'apiGetBlob').mockResolvedValue({
      blob: new Blob(['%PDF-1.4 mock'], { type: 'application/pdf' }),
      filename: 'Revotek-ERP-Guide-HR.pdf',
      contentType: 'application/pdf',
    });

    const createUrlSpy = vi.fn(() => 'blob:revotek-guide-test');
    const revokeUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      value: createUrlSpy,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeUrlSpy,
      writable: true,
      configurable: true,
    });

    renderWithProviders(<App />, {
      initialEntries: ['/guidance'],
    });

    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: 'Revotek ERP — Reference Book' })).toBeTruthy();
      },
      { timeout: 5000 },
    );

    const hrTab = screen.getByRole('tab', { name: /02\.\s*HR/i });
    fireEvent.click(hrTab);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'HR Management' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'End-to-End Operational Flow' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Connected Modules & Data Flow' })).toBeTruthy();
    });

    // Download active chapter PDF
    fireEvent.click(screen.getByRole('button', { name: /Download HR \(PDF\)/i }));
    await waitFor(() => {
      expect(getBlobSpy).toHaveBeenCalledWith('/guidance/download/pdf?moduleId=hr');
    });

    // Download Markdown
    fireEvent.click(screen.getByRole('button', { name: /^\.MD$/i }));
    expect(createUrlSpy).toHaveBeenCalled();

    // Jump to connected Payroll chapter directly from connection card
    fireEvent.click(screen.getByRole('button', { name: /Read Payroll Management Chapter/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Payroll Management' })).toBeTruthy();
    });
  });

  it('auto-collapses previously expanded sidebar module when opening another module', async () => {
    vi.spyOn(apiClient, 'apiGet').mockResolvedValue({
      success: true,
      data: [],
      meta: { requestId: 'req-sidebar-accordion' },
    });

    const userWithModules: AuthenticatedUserSummary = {
      ...TEST_CEO_USER,
      permissions: ['crm.read', 'leads.read', 'tasks.read'],
    };

    renderWithProviders(<App />, {
      initialEntries: ['/crm/leads'],
      initialUser: userWithModules,
    });

    const crmToggle = await screen.findByRole('button', { name: /CRM Management/i });
    const tasksToggle = screen.getByRole('button', { name: /Task Management/i });

    expect(crmToggle.getAttribute('aria-expanded')).toBe('true');
    expect(tasksToggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(tasksToggle);
    expect(tasksToggle.getAttribute('aria-expanded')).toBe('true');
    expect(crmToggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(screen.getByRole('link', { name: 'All Tasks' }));
    await waitFor(() => {
      expect(tasksToggle.getAttribute('aria-expanded')).toBe('true');
      expect(crmToggle.getAttribute('aria-expanded')).toBe('false');
    });
  });
});
