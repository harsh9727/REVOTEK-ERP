import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createEmployeeSchema,
  EMPLOYEE_GENDERS,
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  PROBATION_FILTER_STATUSES,
  type CreateEmployeeInput,
  type DepartmentItem,
  type DesignationItem,
  type EmployeeGender,
  type EmployeeItem,
  type EmployeeProfileBundle,
  type EmployeeStatus,
  type ShiftItem,
  type UpdateEmployeeInput,
} from '@revotek/shared';
import { UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { isDateRangeValue } from '@/components/shared/filter-types';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
import {
  DatePickerField,
  FileUploadField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import {
  getCityOptions,
  getCountryOptions,
  getStateOptions,
} from '@/lib/locations/locations';
import {
  fetchDocumentDownloadUrl,
  uploadFileViaSignedCloudinary,
} from '@/lib/media/cloudinary-upload';

const STATUS_BADGE: Record<EmployeeStatus, 'success' | 'warning' | 'secondary' | 'destructive'> = {
  active: 'success',
  probation: 'warning',
  on_leave: 'warning',
  inactive: 'secondary',
  suspended: 'destructive',
  resigned: 'secondary',
  terminated: 'destructive',
  retired: 'secondary',
  archived: 'secondary',
};

export function EmployeesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    departmentIds: [],
    employmentTypes: [],
    statuses: [],
    designationIds: [],
    joiningDate: { from: '', to: '' },
    gender: 'all',
    probationStatus: 'all',
    shiftIds: [],
    workLocation: 'all',
  });

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<EmployeeItem | null>(null);
  const [viewingId, setViewingId] = React.useState<string | null>(null);
  const [archiving, setArchiving] = React.useState<EmployeeItem | null>(null);
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);

  const buildEmployeeFilterParams = React.useCallback(() => {
    const deptIds = Array.isArray(filterValues.departmentIds) ? filterValues.departmentIds : [];
    const desigIds = Array.isArray(filterValues.designationIds) ? filterValues.designationIds : [];
    const empTypes = Array.isArray(filterValues.employmentTypes) ? filterValues.employmentTypes : [];
    const statuses = Array.isArray(filterValues.statuses) ? filterValues.statuses : [];
    const shiftIds = Array.isArray(filterValues.shiftIds) ? filterValues.shiftIds : [];
    const joiningRange = isDateRangeValue(filterValues.joiningDate)
      ? filterValues.joiningDate
      : { from: '', to: '' };
    const genderVal = typeof filterValues.gender === 'string' ? filterValues.gender : 'all';
    const probVal = typeof filterValues.probationStatus === 'string' ? filterValues.probationStatus : 'all';
    const workLoc = typeof filterValues.workLocation === 'string' ? filterValues.workLocation : 'all';

    return {
      search: queryState.search || undefined,
      status: statuses.length === 1 ? statuses[0] : 'all',
      statuses: statuses.length > 0 ? statuses.join(',') : undefined,
      departmentId: deptIds.length === 1 ? deptIds[0] : undefined,
      departmentIds: deptIds.length > 0 ? deptIds.join(',') : undefined,
      designationIds: desigIds.length > 0 ? desigIds.join(',') : undefined,
      employmentType: empTypes.length === 1 ? empTypes[0] : 'all',
      employmentTypes: empTypes.length > 0 ? empTypes.join(',') : undefined,
      joiningFrom: joiningRange.from || undefined,
      joiningTo: joiningRange.to || undefined,
      gender: genderVal !== 'all' ? genderVal : undefined,
      probationStatus: probVal !== 'all' ? probVal : undefined,
      shiftIds: shiftIds.length > 0 ? shiftIds.join(',') : undefined,
      workLocation: workLoc !== 'all' ? workLoc : undefined,
    };
  }, [queryState.search, filterValues]);

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<EmployeeItem[]>(
        '/hr/employees',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          sortBy: queryState.sortBy,
          sortOrder: queryState.sortOrder,
          ...buildEmployeeFilterParams(),
        },
        { signal },
      ),
  });

  const profileQuery = useQuery({
    queryKey: ['hr', 'employee-profile', viewingId],
    enabled: Boolean(viewingId),
    queryFn: () => apiGet<EmployeeProfileBundle>(`/hr/employees/${viewingId}/profile`),
  });

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const designationsQuery = useQuery({
    queryKey: ['hr', 'designations'],
    queryFn: () => apiGet<DesignationItem[]>('/hr/designations'),
  });
  const shiftsQuery = useQuery({
    queryKey: ['attendance', 'shifts'],
    queryFn: () => apiGet<ShiftItem[]>('/attendance/shifts'),
  });
  const workLocationsQuery = useQuery({
    queryKey: ['hr', 'employees', 'work-locations'],
    queryFn: () => apiGet<string[]>('/hr/employees/work-locations'),
  });

  const departments = React.useMemo(() => departmentsQuery.data?.data ?? [], [departmentsQuery.data]);
  const designations = React.useMemo(() => designationsQuery.data?.data ?? [], [designationsQuery.data]);
  const shiftsList = React.useMemo(() => shiftsQuery.data?.data ?? [], [shiftsQuery.data]);
  const workLocations = React.useMemo(
    () => workLocationsQuery.data?.data ?? [],
    [workLocationsQuery.data],
  );
  const today = new Date().toISOString().slice(0, 10);

  const form = useForm<CreateEmployeeInput>({
    resolver: zodResolver(createEmployeeSchema),
    defaultValues: {
      fullName: '',
      firstName: '',
      middleName: '',
      lastName: '',
      email: '',
      personalEmail: '',
      phone: '',
      alternatePhone: '',
      departmentId: '',
      designationId: '',
      reportingManagerId: null,
      employmentType: 'probation',
      status: 'probation',
      joiningDate: today,
      probationStartDate: today,
      probationEndDate: '',
      confirmationDate: '',
      workLocation: 'Ahmedabad HQ',
      assignedShiftId: null,
      dateOfBirth: '',
      gender: '',
      bloodGroup: '',
      address: '',
      permanentAddress: '',
      country: 'India',
      state: '',
      city: '',
      postalCode: '',
      emergencyContactName: '',
      emergencyContactPhone: '',
      emergencyContactRelationship: '',
      notes: '',
    },
  });

  const prevCountryRef = React.useRef<string>('');
  const prevStateRef = React.useRef<string>('');
  const selectedCountry = form.watch('country') ?? '';
  const selectedState = form.watch('state') ?? '';
  const selectedCity = form.watch('city') ?? '';

  React.useEffect(() => {
    if (!formOpen) return;
    if (editing) {
      const normalizedGender = editing.gender?.toLowerCase();
      const validGender: EmployeeGender | '' = EMPLOYEE_GENDERS.includes(
        normalizedGender as EmployeeGender,
      )
        ? (normalizedGender as EmployeeGender)
        : '';
      const nextCountry = editing.country ?? '';
      const nextState = editing.state ?? '';
      prevCountryRef.current = nextCountry;
      prevStateRef.current = nextState;

      form.reset({
        fullName: editing.fullName,
        firstName: editing.firstName ?? '',
        middleName: editing.middleName ?? '',
        lastName: editing.lastName ?? '',
        email: editing.email,
        personalEmail: editing.personalEmail ?? '',
        phone: editing.phone,
        alternatePhone: editing.alternatePhone ?? '',
        departmentId: editing.departmentId,
        designationId: editing.designationId,
        reportingManagerId: editing.reportingManagerId,
        employmentType: editing.employmentType,
        status: editing.status,
        joiningDate: editing.joiningDate,
        probationStartDate: editing.probationStartDate ?? '',
        probationEndDate: editing.probationEndDate ?? '',
        confirmationDate: editing.confirmationDate ?? '',
        workLocation: editing.workLocation ?? '',
        assignedShiftId: editing.assignedShiftId,
        dateOfBirth: editing.dateOfBirth ?? '',
        gender: validGender,
        bloodGroup: editing.bloodGroup ?? '',
        address: editing.address ?? '',
        permanentAddress: editing.permanentAddress ?? '',
        country: nextCountry,
        city: editing.city ?? '',
        state: nextState,
        postalCode: editing.postalCode ?? '',
        emergencyContactName: editing.emergencyContactName ?? '',
        emergencyContactPhone: editing.emergencyContactPhone ?? '',
        emergencyContactRelationship: editing.emergencyContactRelationship ?? '',
        profileMediaId: editing.profileMediaId,
        notes: editing.notes ?? '',
      });
    } else {
      prevCountryRef.current = 'India';
      prevStateRef.current = '';
      form.reset({
        fullName: '',
        firstName: '',
        middleName: '',
        lastName: '',
        email: '',
        personalEmail: '',
        phone: '',
        alternatePhone: '',
        departmentId: departments[0]?.id ?? '',
        designationId: designations[0]?.id ?? '',
        reportingManagerId: null,
        employmentType: 'probation',
        status: 'probation',
        joiningDate: today,
        probationStartDate: today,
        probationEndDate: '',
        confirmationDate: '',
        workLocation: 'Ahmedabad HQ',
        assignedShiftId: null,
        dateOfBirth: '',
        gender: '',
        bloodGroup: '',
        address: '',
        permanentAddress: '',
        country: 'India',
        city: '',
        state: '',
        postalCode: '',
        emergencyContactName: '',
        emergencyContactPhone: '',
        emergencyContactRelationship: '',
        notes: '',
      });
    }
  }, [formOpen, editing, departments, designations, form, today]);

  React.useEffect(() => {
    if (!formOpen) return;
    if (selectedCountry !== prevCountryRef.current) {
      prevCountryRef.current = selectedCountry;
      prevStateRef.current = '';
      form.setValue('state', '');
      form.setValue('city', '');
    }
  }, [formOpen, selectedCountry, form]);

  React.useEffect(() => {
    if (!formOpen) return;
    if (selectedState !== prevStateRef.current) {
      prevStateRef.current = selectedState;
      form.setValue('city', '');
    }
  }, [formOpen, selectedState, form]);

  const saveMutation = useMutation({
    mutationFn: async (values: CreateEmployeeInput) => {
      let profileMediaId = values.profileMediaId ?? editing?.profileMediaId ?? null;
      if (photoFile) {
        setUploadingPhoto(true);
        try {
          const asset = await uploadFileViaSignedCloudinary({
            file: photoFile,
            category: 'employee_profile',
            relatedEntityType: 'employee',
            relatedEntityId: editing?.id ?? 'new',
          });
          profileMediaId = asset.id;
        } finally {
          setUploadingPhoto(false);
        }
      }
      const payload = { ...values, profileMediaId };
      return editing
        ? apiPatch<EmployeeItem, UpdateEmployeeInput>(`/hr/employees/${editing.id}`, payload)
        : apiPost<EmployeeItem, CreateEmployeeInput>('/hr/employees', payload);
    },
    onSuccess: () => {
      toast.success(editing ? 'Employee updated' : 'Employee created');
      setFormOpen(false);
      setEditing(null);
      setPhotoFile(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'employees'] });
    },
    onError: (err) => toast.error('Operation failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/hr/employees/${id}/archive`),
    onSuccess: () => {
      toast.success('Employee archived & linked access deactivated');
      setArchiving(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'employees'] });
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const rows = employeesQuery.data?.data ?? [];

  const columns: DataTableColumn<EmployeeItem>[] = [
    {
      key: 'employeeCode',
      header: 'Emp Code',
      sortable: true,
      exportValue: (r) => r.employeeCode,
      render: (r) => (
        <button
          type="button"
          className="font-mono text-xs font-semibold text-primary hover:underline"
          onClick={() => setViewingId(r.id)}
        >
          {r.employeeCode}
        </button>
      ),
    },
    {
      key: 'fullName',
      header: 'Employee Name',
      sortable: true,
      exportValue: (r) => r.fullName,
      render: (r) => (
        <div className="flex items-center gap-2.5">
          {r.profilePhotoUrl ? (
            <img
              src={r.profilePhotoUrl}
              alt={r.fullName}
              className="h-8 w-8 rounded-full border border-border object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
              {r.fullName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-medium text-foreground">{r.fullName}</p>
            <p className="text-xs text-muted-foreground">{r.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'departmentName',
      header: 'Department / Role',
      exportValue: (r) => `${r.departmentName} / ${r.designationName}`,
      render: (r) => (
        <div>
          <p className="text-sm font-medium">{r.departmentName}</p>
          <p className="text-xs text-muted-foreground">{r.designationName}</p>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Mobile',
      exportValue: (r) => r.phone,
      render: (r) => <span className="font-mono text-xs">{r.phone}</span>,
    },
    {
      key: 'joiningDate',
      header: 'Joined',
      sortable: true,
      exportValue: (r) => r.joiningDate,
      render: (r) => <span className="font-mono text-xs">{r.joiningDate}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => (
        <Badge variant={STATUS_BADGE[r.status]}>
          {r.status.replace(/_/g, ' ').toUpperCase()}
        </Badge>
      ),
    },
  ];

  const handleRecordDownload = useRecordDownload();

  const employeeFilterConfig = React.useMemo<FilterFieldConfig[]>(() => {
    const locationSet = new Set<string>(workLocations);
    for (const row of rows) {
      if (row.workLocation?.trim()) {
        locationSet.add(row.workLocation.trim());
      }
    }

    return [
      {
        key: 'departmentIds',
        label: 'Department',
        type: 'multi_select',
        options: departments.map((d) => ({ value: d.id, label: d.name })),
      },
      {
        key: 'employmentTypes',
        label: 'Employment Type',
        type: 'multi_select',
        options: EMPLOYMENT_TYPES.map((t) => ({
          value: t,
          label: t.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        })),
      },
      {
        key: 'statuses',
        label: 'Employment Status',
        type: 'multi_select',
        options: EMPLOYEE_STATUSES.map((s) => ({
          value: s,
          label: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        })),
      },
      {
        key: 'designationIds',
        label: 'Designation',
        type: 'multi_select',
        options: designations.map((d) => ({ value: d.id, label: d.name })),
      },
      {
        key: 'joiningDate',
        label: 'Joining Date',
        type: 'date_range',
      },
      {
        key: 'gender',
        label: 'Gender',
        type: 'select',
        allLabel: 'All Genders',
        options: EMPLOYEE_GENDERS.map((g) => ({
          value: g,
          label: g.charAt(0).toUpperCase() + g.slice(1),
        })),
      },
      {
        key: 'probationStatus',
        label: 'Probation Status',
        type: 'select',
        allLabel: 'All Probation States',
        options: PROBATION_FILTER_STATUSES.map((p) => ({
          value: p,
          label: p.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        })),
      },
      {
        key: 'shiftIds',
        label: 'Shift',
        type: 'multi_select',
        options: shiftsList.map((s) => ({
          value: s.id,
          label: `${s.name} (${s.startTime}–${s.endTime})`,
        })),
      },
      {
        key: 'workLocation',
        label: 'Work Location',
        type: 'select',
        allLabel: 'All Work Locations',
        options: Array.from(locationSet)
          .sort((a, b) => a.localeCompare(b))
          .map((loc) => ({ value: loc, label: loc })),
      },
    ];
  }, [departments, designations, shiftsList, workLocations, rows]);

  const bundle = profileQuery.data?.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Directory"
        description="Complete Revotek workforce database with 12-tab 360° profile inspection, probation tracking, and shift assignments."
        actions={
          hasPermission('employees.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                setPhotoFile(null);
                setFormOpen(true);
              }}
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add Employee
            </Button>
          ) : null
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        isLoading={employeesQuery.isLoading}
        isFetching={employeesQuery.isFetching}
        isError={employeesQuery.isError}
        errorMessage={employeesQuery.error?.message}
        totalItems={employeesQuery.data?.meta.pagination?.totalItems}
        queryState={queryState}
        onQueryChange={setQueryState}
        onRetry={() => void employeesQuery.refetch()}
        onRefresh={() => void employeesQuery.refetch()}
        onExportAll={async () => {
          const allRes = await apiGet<EmployeeItem[]>('/hr/employees', {
            page: 1,
            pageSize: 100,
            sortBy: queryState.sortBy,
            sortOrder: queryState.sortOrder,
            ...buildEmployeeFilterParams(),
          });
          return allRes.data;
        }}
        canExport={hasPermission('employees.export') || hasPermission('employees.read')}
        searchPlaceholder="Search by name, code, email, phone..."
        filterConfig={employeeFilterConfig}
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        syncUrlParams
        crudActions={{
          onView: (r) => setViewingId(r.id),
          onEdit: (r) => {
            setEditing(r);
            setFormOpen(true);
          },
          canEdit: hasPermission('employees.update'),
          onDelete: (r) => setArchiving(r),
          canDelete: hasPermission('employees.delete'),
          deleteDisabled: (r) => r.status === 'archived',
          onDownload: (r, format) =>
            handleRecordDownload('employee', r.id, format, `${r.employeeCode}_Employee_Profile`),
          canDownload: hasPermission('employees.read'),
        }}
        exportFilename="revotek-employees"
      />

      {/* Create / Edit Modal */}
      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.employeeCode}` : 'Onboard Employee'}</DialogTitle>
            <DialogDescription>Personal, employment, probation, and emergency contact details.</DialogDescription>
          </DialogHeader>

          <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="fullName" label="Full Name" required placeholder="Rohan Kulkarni" />
              <TextInputField control={form.control} name="workLocation" label="Work Location" placeholder="Ahmedabad / Site" />
              <TextInputField control={form.control} name="firstName" label="First Name" />
              <div className="grid grid-cols-2 gap-2">
                <TextInputField control={form.control} name="middleName" label="Middle Name" />
                <TextInputField control={form.control} name="lastName" label="Last Name" />
              </div>
              <TextInputField control={form.control} name="email" label="Official Email" type="email" required />
              <TextInputField control={form.control} name="personalEmail" label="Personal Email" type="email" />
              <TextInputField control={form.control} name="phone" label="Official Mobile" required />
              <TextInputField control={form.control} name="alternatePhone" label="Personal / Alt Mobile" />
              <SelectField
                control={form.control}
                name="departmentId"
                label="Department"
                required
                options={departments.map((d) => ({ value: d.id, label: d.name }))}
              />
              <SelectField
                control={form.control}
                name="designationId"
                label="Designation"
                required
                options={designations.map((d) => ({ value: d.id, label: d.name }))}
              />
              <SelectField
                control={form.control}
                name="reportingManagerId"
                label="Reporting Manager"
                options={[
                  { value: '', label: 'None' },
                  ...rows.filter((e) => e.id !== editing?.id).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` })),
                ]}
              />
              <SelectField
                control={form.control}
                name="assignedShiftId"
                label="Assigned Shift"
                options={[
                  { value: '', label: 'Default / General' },
                  ...shiftsList.map((s) => ({ value: s.id, label: `${s.name} (${s.startTime}-${s.endTime})` })),
                ]}
              />
              <SelectField
                control={form.control}
                name="employmentType"
                label="Employment Type"
                required
                options={EMPLOYMENT_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ').toUpperCase() }))}
              />
              <SelectField
                control={form.control}
                name="status"
                label="Employment Status"
                required
                options={EMPLOYEE_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, ' ').toUpperCase() }))}
              />
              <DatePickerField control={form.control} name="joiningDate" label="Joining Date" required />
              <DatePickerField control={form.control} name="probationStartDate" label="Probation Start" />
              <DatePickerField control={form.control} name="probationEndDate" label="Probation End" />
              <DatePickerField control={form.control} name="confirmationDate" label="Confirmation Date" />
              <DatePickerField control={form.control} name="dateOfBirth" label="Date of Birth" />
              <div className="grid grid-cols-2 gap-2">
                <SelectField
                  control={form.control}
                  name="gender"
                  label="Gender"
                  placeholder="Select Gender"
                  options={[
                    { value: '', label: 'Select Gender' },
                    ...EMPLOYEE_GENDERS.map((g) => ({
                      value: g,
                      label: g.charAt(0).toUpperCase() + g.slice(1),
                    })),
                  ]}
                />
                <TextInputField control={form.control} name="bloodGroup" label="Blood Group" placeholder="O+" />
              </div>
              <TextInputField control={form.control} name="address" label="Current Address" />
              <TextInputField control={form.control} name="permanentAddress" label="Permanent Address" />
              <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:grid-cols-4">
                <SelectField
                  control={form.control}
                  name="country"
                  label="Country"
                  placeholder="Select Country"
                  options={getCountryOptions(selectedCountry)}
                />
                <SelectField
                  control={form.control}
                  name="state"
                  label="State"
                  placeholder="Select State"
                  disabled={!selectedCountry}
                  options={getStateOptions(selectedCountry, selectedState)}
                />
                <SelectField
                  control={form.control}
                  name="city"
                  label="City"
                  placeholder="Select City"
                  disabled={!selectedState}
                  options={getCityOptions(selectedCountry, selectedState, selectedCity)}
                />
                <TextInputField control={form.control} name="postalCode" label="PIN" />
              </div>
              <TextInputField control={form.control} name="emergencyContactName" label="Emergency Contact Name" />
              <div className="grid grid-cols-2 gap-2">
                <TextInputField control={form.control} name="emergencyContactPhone" label="Emergency Phone" />
                <TextInputField control={form.control} name="emergencyContactRelationship" label="Relationship" />
              </div>
            </div>

            <FileUploadField
              id="employee-profile-photo"
              label="Profile Photo (JPEG / PNG / WEBP, < 500 KB)"
              accept="image/jpeg,image/png,image/webp"
              selectedFilename={photoFile?.name}
              onFileSelect={setPhotoFile}
            />
            <TextareaField control={form.control} name="notes" label="Internal HR Notes" />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={uploadingPhoto || saveMutation.isPending}>
                {uploadingPhoto ? 'Uploading photo...' : saveMutation.isPending ? 'Saving...' : 'Save Employee'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 12-Tab 360 Employee Profile Modal */}
      <Dialog open={Boolean(viewingId)} onOpenChange={(open) => !open && setViewingId(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {bundle ? `${bundle.employee.employeeCode} — ${bundle.employee.fullName}` : 'Employee 360° Profile'}
            </DialogTitle>
            <DialogDescription>
              {bundle ? `${bundle.employee.departmentName} • ${bundle.employee.designationName} • ${bundle.employee.status.toUpperCase()}` : 'Loading profile...'}
            </DialogDescription>
          </DialogHeader>

          {profileQuery.isLoading ? (
            <PageLoadingState rows={5} />
          ) : bundle ? (
            <Tabs defaultValue="overview" className="space-y-4">
              <TabsList className="flex h-auto flex-wrap justify-start gap-1">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="personal">Personal</TabsTrigger>
                <TabsTrigger value="employment">Employment</TabsTrigger>
                <TabsTrigger value="attendance">Attendance</TabsTrigger>
                <TabsTrigger value="leave">Leave</TabsTrigger>
                <TabsTrigger value="payroll">Payroll</TabsTrigger>
                <TabsTrigger value="documents">Documents</TabsTrigger>
                <TabsTrigger value="performance">Performance</TabsTrigger>
                <TabsTrigger value="training">Training & Skills</TabsTrigger>
                <TabsTrigger value="assets">Assets</TabsTrigger>
                <TabsTrigger value="tasks">Tasks</TabsTrigger>
                {hasPermission('audit_logs.read') ? <TabsTrigger value="audit">Audit</TabsTrigger> : null}
              </TabsList>

              <TabsContent value="overview" className="grid gap-3 sm:grid-cols-3 text-sm">
                <Card><CardContent className="pt-4"><p className="text-xs text-muted-foreground">Attendance (Last 30)</p><p className="text-lg font-bold">{bundle.attendanceSummary.presentDays} Present / {bundle.attendanceSummary.lateDays} Late</p></CardContent></Card>
                <Card><CardContent className="pt-4"><p className="text-xs text-muted-foreground">Documents Uploaded</p><p className="text-lg font-bold">{bundle.documents.length}</p></CardContent></Card>
                <Card><CardContent className="pt-4"><p className="text-xs text-muted-foreground">Assigned Assets / Tasks</p><p className="text-lg font-bold">{bundle.assetAllocations.length} Assets • {bundle.tasks.length} Tasks</p></CardContent></Card>
              </TabsContent>

              <TabsContent value="personal" className="grid gap-3 sm:grid-cols-2 text-sm">
                <div><span className="text-muted-foreground">Official Email:</span> {bundle.employee.email}</div>
                <div><span className="text-muted-foreground">Personal Email:</span> {bundle.employee.personalEmail || '—'}</div>
                <div><span className="text-muted-foreground">Mobile / Alt:</span> {bundle.employee.phone} {bundle.employee.alternatePhone ? `/ ${bundle.employee.alternatePhone}` : ''}</div>
                <div><span className="text-muted-foreground">DOB / Blood Group:</span> {bundle.employee.dateOfBirth || '—'} • {bundle.employee.bloodGroup || '—'}</div>
                <div className="sm:col-span-2"><span className="text-muted-foreground">Current Address:</span> {bundle.employee.address || '—'} {[bundle.employee.city, bundle.employee.state, bundle.employee.country].filter(Boolean).join(', ') ? `(${[bundle.employee.city, bundle.employee.state, bundle.employee.country].filter(Boolean).join(', ')})` : ''}</div>
                <div className="sm:col-span-2"><span className="text-muted-foreground">Permanent Address:</span> {bundle.employee.permanentAddress || '—'}</div>
                <div className="sm:col-span-2"><span className="text-muted-foreground">Emergency Contact:</span> {bundle.employee.emergencyContactName || '—'} ({bundle.employee.emergencyContactRelationship || 'Relation'}) — {bundle.employee.emergencyContactPhone || '—'}</div>
              </TabsContent>

              <TabsContent value="employment" className="grid gap-3 sm:grid-cols-2 text-sm">
                <div><span className="text-muted-foreground">Department:</span> {bundle.employee.departmentName}</div>
                <div><span className="text-muted-foreground">Designation:</span> {bundle.employee.designationName}</div>
                <div><span className="text-muted-foreground">Reporting Manager:</span> {bundle.employee.reportingManagerName || '—'}</div>
                <div><span className="text-muted-foreground">Assigned Shift:</span> {bundle.employee.assignedShiftName || 'Default'}</div>
                <div><span className="text-muted-foreground">Joining Date:</span> {bundle.employee.joiningDate}</div>
                <div><span className="text-muted-foreground">Probation End / Confirmed:</span> {bundle.employee.probationEndDate || '—'} / {bundle.employee.confirmationDate || '—'}</div>
                <div><span className="text-muted-foreground">Work Location:</span> {bundle.employee.workLocation || '—'}</div>
                <div><span className="text-muted-foreground">Employment Type:</span> {bundle.employee.employmentType.toUpperCase()}</div>
              </TabsContent>

              <TabsContent value="attendance" className="space-y-2 text-xs">
                {bundle.recentAttendance.length === 0 ? <p className="text-muted-foreground">No recent attendance records.</p> : bundle.recentAttendance.map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded border border-border px-3 py-2">
                    <span className="font-mono">{a.attendanceDate}</span>
                    <span>{a.isFieldVisit ? 'Field Visit' : 'Office/Shift'} • {a.workMinutes ?? 0} mins</span>
                    <Badge variant="outline">{a.status.toUpperCase()}</Badge>
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="leave" className="space-y-3 text-xs">
                <div className="grid gap-2 sm:grid-cols-3">
                  {bundle.leaveBalances.map((b) => (
                    <div key={b.leaveTypeId} className="rounded border border-border p-2.5">
                      <p className="font-semibold">{b.leaveTypeName} ({b.year})</p>
                      <p className="text-muted-foreground">Remaining: <strong>{b.remainingDays}</strong> / {b.allocatedDays}</p>
                    </div>
                  ))}
                </div>
                {bundle.leaveRequests.map((l) => (
                  <div key={l.id} className="flex justify-between rounded border border-border px-3 py-2">
                    <span>{l.leaveTypeName}: {l.startDate} to {l.endDate} ({l.totalDays}d)</span>
                    <Badge variant="outline">{l.status.toUpperCase()}</Badge>
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="payroll" className="space-y-3 text-xs">
                {bundle.salaryStructure ? (
                  <div className="rounded border border-border p-3">
                    <p className="font-semibold">Active Salary Structure (Effective {bundle.salaryStructure.effectiveFrom})</p>
                    <p>Basic: ₹{bundle.salaryStructure.basicPay} • HRA: ₹{bundle.salaryStructure.hra} • Allowances: ₹{bundle.salaryStructure.allowances} • Net Est: <strong>₹{bundle.salaryStructure.netMonthlyEstimate.toLocaleString('en-IN')}</strong></p>
                  </div>
                ) : <p className="text-muted-foreground">No salary structure configured or access restricted.</p>}
                {bundle.payslips.map((p) => (
                  <div key={p.id} className="flex justify-between rounded border border-border px-3 py-2">
                    <span className="font-mono">{p.payslipNumber} ({p.payrollMonth})</span>
                    <span>Gross: ₹{p.grossPay} • Net: <strong>₹{p.netPay}</strong></span>
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="documents" className="space-y-2 text-xs">
                {bundle.documents.length === 0 ? <p className="text-muted-foreground">No documents.</p> : bundle.documents.map((d) => (
                  <div key={d.id} className="flex items-center justify-between rounded border border-border px-3 py-2">
                    <span>{d.title} ({d.documentType}) — {d.documentNumber || 'No ID'}</span>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{d.verificationStatus.toUpperCase()}</Badge>
                      {d.mediaAssetId ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            const signed = await fetchDocumentDownloadUrl(d.id);
                            window.open(signed.signedUrl, '_blank', 'noopener,noreferrer');
                          }}
                        >
                          Signed Download
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="performance" className="space-y-2 text-xs">
                {bundle.performanceReviews.map((r) => (
                  <div key={r.id} className="rounded border border-border p-2.5">
                    <div className="flex justify-between font-semibold"><span>{r.reviewPeriod}</span><span>{r.rating}/5</span></div>
                    <p className="text-muted-foreground">{r.goalsSummary}</p>
                  </div>
                ))}
                {bundle.performanceGoals.map((g) => (
                  <div key={g.id} className="flex justify-between rounded border border-border px-3 py-2">
                    <span>KPI: {g.title}</span>
                    <span className="font-mono">{g.achievedValue} / {g.targetValue} {g.unit}</span>
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="training" className="space-y-2 text-xs">
                {bundle.skills.map((s) => (
                  <div key={s.id} className="flex justify-between rounded border border-border px-3 py-2">
                    <span>Skill: {s.skillName} ({s.category})</span>
                    <Badge variant="outline">{s.level.toUpperCase()}</Badge>
                  </div>
                ))}
                {bundle.trainingEnrollments.map((t) => (
                  <div key={t.id} className="flex justify-between rounded border border-border px-3 py-2">
                    <span>Training: {t.programTitle} ({t.scheduledDate})</span>
                    <Badge variant="outline">{t.assessmentResult.toUpperCase()}</Badge>
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="assets" className="space-y-2 text-xs">
                {bundle.assetAllocations.length === 0 ? <p className="text-muted-foreground">No assets allocated.</p> : bundle.assetAllocations.map((a) => (
                  <div key={a.id} className="flex justify-between rounded border border-border px-3 py-2">
                    <span>{a.allocationNumber}: {a.itemName} ({a.category})</span>
                    <Badge variant="outline">{a.status.toUpperCase()}</Badge>
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="tasks" className="space-y-2 text-xs">
                {bundle.tasks.length === 0 ? <p className="text-muted-foreground">No assigned tasks.</p> : bundle.tasks.map((t) => (
                  <div key={t.id} className="flex justify-between rounded border border-border px-3 py-2">
                    <span>{t.taskNumber}: {t.title}</span>
                    <Badge variant="outline">{t.status.toUpperCase()}</Badge>
                  </div>
                ))}
              </TabsContent>

              {hasPermission('audit_logs.read') ? (
                <TabsContent value="audit" className="space-y-2 text-xs">
                  {bundle.auditHistory.length === 0 ? <p className="text-muted-foreground">No audit history.</p> : bundle.auditHistory.map((h) => (
                    <div key={h.id} className="flex justify-between rounded border border-border px-3 py-2">
                      <span className="font-mono">{h.action}</span>
                      <span className="text-muted-foreground">{h.actorName ?? 'System'} • {h.createdAt.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                  ))}
                </TabsContent>
              ) : null}
            </Tabs>
          ) : null}
        </DialogContent>
      </Dialog>

        <ConfirmDeleteDialog
        open={Boolean(archiving)}
        onOpenChange={(o) => !o && setArchiving(null)}
        title="Confirm Delete / Deactivate"
        confirmLabel="Confirm Delete"
        description={`Are you sure you want to deactivate '${archiving?.fullName ?? ''}'? Employees with attendance, payroll, or asset history are deactivated rather than permanently erased so business history remains intact.`}
        isLoading={archiveMutation.isPending}
        onConfirm={() => {
          if (archiving && !archiveMutation.isPending) archiveMutation.mutate(archiving.id);
        }}
      />
    </div>
  );
}
