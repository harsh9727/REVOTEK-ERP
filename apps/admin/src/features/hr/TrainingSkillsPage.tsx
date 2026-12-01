import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  assignEmployeeSkillSchema,
  createSkillSchema,
  createTrainingProgramSchema,
  enrollTrainingSchema,
  SKILL_LEVELS,
  type AssignEmployeeSkillInput,
  type CreateSkillInput,
  type CreateTrainingProgramInput,
  type EmployeeItem,
  type EmployeeSkillItem,
  type EnrollTrainingInput,
  type SkillItem,
  type TrainingEnrollmentItem,
  type TrainingProgramItem,
} from '@revotek/shared';
import { GraduationCap, Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function TrainingSkillsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const [skillOpen, setSkillOpen] = React.useState(false);
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [programOpen, setProgramOpen] = React.useState(false);
  const [editingProgram, setEditingProgram] = React.useState<TrainingProgramItem | null>(null);
  const [viewingProgram, setViewingProgram] = React.useState<TrainingProgramItem | null>(null);
  const [viewingEnroll, setViewingEnroll] = React.useState<TrainingEnrollmentItem | null>(null);
  const [enrollOpen, setEnrollOpen] = React.useState(false);
  const handleRecordDownload = useRecordDownload();
  const deleteProgramState = useConfirmDeleteState<TrainingProgramItem>({
    buildUrl: (r) => `/hr/training/programs/${r.id}`,
    invalidateKeys: [['hr', 'training']],
    successTitle: 'Training program deleted',
  });

  const skillsQuery = useQuery({
    queryKey: ['hr', 'skills'],
    queryFn: () => apiGet<SkillItem[]>('/hr/skills'),
  });
  const empSkillsQuery = useQuery({
    queryKey: ['hr', 'employee-skills'],
    queryFn: () => apiGet<EmployeeSkillItem[]>('/hr/employee-skills'),
  });
  const programsQuery = useQuery({
    queryKey: ['hr', 'training', 'programs'],
    queryFn: () => apiGet<TrainingProgramItem[]>('/hr/training/programs'),
  });
  const enrollmentsQuery = useQuery({
    queryKey: ['hr', 'training', 'enrollments'],
    queryFn: () => apiGet<TrainingEnrollmentItem[]>('/hr/training/enrollments'),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });

  const skillForm = useForm<CreateSkillInput>({
    resolver: zodResolver(createSkillSchema) as Resolver<CreateSkillInput>,
    defaultValues: { name: '', category: 'technical', description: '', isActive: true },
  });
  const assignForm = useForm<AssignEmployeeSkillInput>({
    resolver: zodResolver(assignEmployeeSkillSchema) as Resolver<AssignEmployeeSkillInput>,
    defaultValues: { employeeId: '', skillId: '', level: 'intermediate', assessedDate: today, notes: '' },
  });
  const programForm = useForm<CreateTrainingProgramInput>({
    resolver: zodResolver(createTrainingProgramSchema) as Resolver<CreateTrainingProgramInput>,
    defaultValues: {
      title: '',
      skillId: null,
      trainerName: '',
      scheduledDate: today,
      durationHours: 4,
      location: 'Revotek Training Bay',
      status: 'scheduled',
      description: '',
    },
  });
  const enrollForm = useForm<EnrollTrainingInput>({
    resolver: zodResolver(enrollTrainingSchema),
    defaultValues: { programId: '', employeeId: '' },
  });

  const createSkillMut = useMutation({
    mutationFn: (v: CreateSkillInput) => apiPost('/hr/skills', v),
    onSuccess: () => {
      toast.success('Skill created');
      setSkillOpen(false);
      skillForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'skills'] });
    },
    onError: (e) => toast.error('Failed', e.message),
  });

  const assignSkillMut = useMutation({
    mutationFn: (v: AssignEmployeeSkillInput) => apiPost('/hr/employee-skills', v),
    onSuccess: () => {
      toast.success('Employee skill updated');
      setAssignOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'employee-skills'] });
    },
    onError: (e) => toast.error('Failed', e.message),
  });

  const createProgramMut = useMutation({
    mutationFn: (v: CreateTrainingProgramInput) =>
      editingProgram
        ? apiPatch(`/hr/training/programs/${editingProgram.id}`, v)
        : apiPost('/hr/training/programs', v),
    onSuccess: () => {
      toast.success(editingProgram ? 'Training program updated' : 'Training program scheduled');
      setProgramOpen(false);
      setEditingProgram(null);
      programForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'training'] });
    },
    onError: (e) => toast.error('Failed', e.message),
  });

  const enrollMut = useMutation({
    mutationFn: (v: EnrollTrainingInput) => apiPost('/hr/training/enrollments', v),
    onSuccess: () => {
      toast.success('Employee enrolled');
      setEnrollOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'training'] });
    },
    onError: (e) => toast.error('Failed', e.message),
  });

  const markPassedMut = useMutation({
    mutationFn: (id: string) =>
      apiPatch(`/hr/training/enrollments/${id}`, {
        attendanceStatus: 'attended',
        assessmentResult: 'passed',
        assessmentScore: 90,
        certificateIssuedDate: today,
      }),
    onSuccess: () => {
      toast.success('Marked attended & passed');
      void queryClient.invalidateQueries({ queryKey: ['hr', 'training'] });
    },
    onError: (e) => toast.error('Update failed', e.message),
  });

  const progCols: DataTableColumn<TrainingProgramItem>[] = [
    { key: 'code', header: 'Code', exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'title', header: 'Program', exportValue: (r) => r.title, render: (r) => <span className="font-medium">{r.title}</span> },
    { key: 'trainerName', header: 'Trainer', exportValue: (r) => r.trainerName, render: (r) => r.trainerName },
    { key: 'scheduledDate', header: 'Date', exportValue: (r) => r.scheduledDate, render: (r) => <span className="font-mono text-xs">{r.scheduledDate}</span> },
    { key: 'enrollmentCount', header: 'Enrolled', exportValue: (r) => r.enrollmentCount, render: (r) => <Badge variant="outline">{r.enrollmentCount}</Badge> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'completed' ? 'success' : 'secondary'}>{r.status.toUpperCase()}</Badge> },
  ];

  const enrollCols: DataTableColumn<TrainingEnrollmentItem>[] = [
    { key: 'programTitle', header: 'Program', exportValue: (r) => r.programTitle, render: (r) => r.programTitle },
    { key: 'employeeName', header: 'Employee', exportValue: (r) => `${r.employeeCode} ${r.employeeName}`, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'attendanceStatus', header: 'Attendance', exportValue: (r) => r.attendanceStatus, render: (r) => <Badge variant="outline">{r.attendanceStatus.toUpperCase()}</Badge> },
    { key: 'assessmentResult', header: 'Assessment', exportValue: (r) => r.assessmentResult, render: (r) => <Badge variant={r.assessmentResult === 'passed' ? 'success' : r.assessmentResult === 'failed' ? 'destructive' : 'warning'}>{r.assessmentResult.toUpperCase()}</Badge> },
    { key: 'certificateExpiryDate', header: 'Cert Expiry', exportValue: (r) => r.certificateExpiryDate ?? '', render: (r) => r.certificateExpiryDate ?? '—' },
  ];

  const empSkillCols: DataTableColumn<EmployeeSkillItem>[] = [
    { key: 'employeeName', header: 'Employee', exportValue: (r) => r.employeeName, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'skillName', header: 'Skill', exportValue: (r) => r.skillName, render: (r) => <span className="font-medium">{r.skillName}</span> },
    { key: 'category', header: 'Category', exportValue: (r) => r.category, render: (r) => r.category },
    { key: 'level', header: 'Level', exportValue: (r) => r.level, render: (r) => <Badge variant={r.level === 'expert' ? 'success' : 'outline'}>{r.level.toUpperCase()}</Badge> },
    { key: 'assessedDate', header: 'Assessed', exportValue: (r) => r.assessedDate, render: (r) => r.assessedDate },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Training & Skills"
        description="Track elevator safety certifications, technical skill matrices, and employee training enrollments."
        actions={
          <div className="flex flex-wrap gap-2">
            {hasPermission('training.create') ? (
              <>
                <Button type="button" variant="outline" onClick={() => setSkillOpen(true)}>
                  <Plus className="h-4 w-4" /> Add Skill
                </Button>
                <Button type="button" variant="outline" onClick={() => setEnrollOpen(true)}>
                  <GraduationCap className="h-4 w-4" /> Enroll Employee
                </Button>
                <Button type="button" onClick={() => setProgramOpen(true)}>
                  <Plus className="h-4 w-4" /> Schedule Training
                </Button>
              </>
            ) : null}
            {hasPermission('training.update') ? (
              <Button type="button" variant="secondary" onClick={() => setAssignOpen(true)}>
                Assess Employee Skill
              </Button>
            ) : null}
          </div>
        }
      />

      <Tabs defaultValue="programs" className="space-y-4">
        <TabsList>
          <TabsTrigger value="programs">Training Programs</TabsTrigger>
          <TabsTrigger value="enrollments">Enrollments & Certifications</TabsTrigger>
          <TabsTrigger value="skills">Employee Skill Matrix</TabsTrigger>
        </TabsList>

        <TabsContent value="programs">
          <DataTable
            data={programsQuery.data?.data ?? []}
            columns={progCols}
            isLoading={programsQuery.isLoading}
            crudActions={{
              onView: (r) => setViewingProgram(r),
              onEdit: (r) => {
                setEditingProgram(r);
                programForm.reset({
                  title: r.title,
                  skillId: r.skillId ?? null,
                  trainerName: r.trainerName,
                  scheduledDate: r.scheduledDate,
                  durationHours: Number(r.durationHours),
                  location: r.location ?? '',
                  status: (r.status as 'scheduled' | 'completed' | 'cancelled') || 'scheduled',
                  description: '',
                });
                setProgramOpen(true);
              },
              canEdit: hasPermission('training.update') || hasPermission('training.create'),
              onDelete: (r) => deleteProgramState.setTarget(r),
              canDelete: hasPermission('training.update') || hasPermission('training.create'),
              onDownload: (r, format) =>
                handleRecordDownload('training_program', r.id, format, `${r.code}_Training_Program`),
              canDownload: hasPermission('training.read'),
            }}
            exportFilename="revotek-training-programs"
          />
        </TabsContent>
        <TabsContent value="enrollments">
          <DataTable
            data={enrollmentsQuery.data?.data ?? []}
            columns={enrollCols}
            isLoading={enrollmentsQuery.isLoading}
            crudActions={{
              onView: (r) => setViewingEnroll(r),
              onEdit: (r) => markPassedMut.mutate(r.id),
              canEdit: hasPermission('training.update'),
              editTooltip: 'Mark Attended & Passed',
              editDisabled: (r) => r.assessmentResult === 'passed',
              onDownload: (r, format) =>
                handleRecordDownload(
                  'training_enrollment',
                  r.id,
                  format,
                  `${r.employeeCode}_Training_Cert`,
                ),
              canDownload: hasPermission('training.read'),
            }}
            exportFilename="revotek-training-enrollments"
          />
        </TabsContent>
        <TabsContent value="skills">
          <DataTable data={empSkillsQuery.data?.data ?? []} columns={empSkillCols} isLoading={empSkillsQuery.isLoading} exportFilename="revotek-employee-skills" />
        </TabsContent>
      </Tabs>

      <Dialog open={skillOpen} onOpenChange={setSkillOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Create Skill</DialogTitle></DialogHeader>
          <form onSubmit={skillForm.handleSubmit((v) => createSkillMut.mutate(v))} className="space-y-4">
            <TextInputField control={skillForm.control} name="name" label="Skill Name" required placeholder="Shaft Safety & Rescue" />
            <TextInputField control={skillForm.control} name="category" label="Category" placeholder="technical / safety" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSkillOpen(false)}>Cancel</Button>
              <Button type="submit">Save Skill</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Assess Employee Skill</DialogTitle></DialogHeader>
          <form onSubmit={assignForm.handleSubmit((v) => assignSkillMut.mutate(v))} className="space-y-4">
            <SelectField control={assignForm.control} name="employeeId" label="Employee" required options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))} />
            <SelectField control={assignForm.control} name="skillId" label="Skill" required options={(skillsQuery.data?.data ?? []).map((s) => ({ value: s.id, label: s.name }))} />
            <SelectField control={assignForm.control} name="level" label="Proficiency Level" options={SKILL_LEVELS.map((l) => ({ value: l, label: l.toUpperCase() }))} />
            <DatePickerField control={assignForm.control} name="assessedDate" label="Assessment Date" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
              <Button type="submit">Save Assessment</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

        <Dialog
          open={programOpen}
          onOpenChange={(open) => {
            setProgramOpen(open);
            if (!open) setEditingProgram(null);
          }}
        >
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {editingProgram ? `Edit ${editingProgram.code}` : 'Schedule Training Program'}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={programForm.handleSubmit((v) => createProgramMut.mutate(v))} className="space-y-4">
              <TextInputField control={programForm.control} name="title" label="Program Title" required />
              <DatePickerField control={programForm.control} name="scheduledDate" label="Scheduled Date" required />
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInputField control={programForm.control} name="trainerName" label="Trainer Name" required />
                <TextInputField control={programForm.control} name="durationHours" label="Duration (Hours)" type="number" required />
              </div>
              <SelectField control={programForm.control} name="skillId" label="Linked Skill" options={[{ value: '', label: 'None' }, ...(skillsQuery.data?.data ?? []).map((s) => ({ value: s.id, label: s.name }))]} />
              <TextareaField control={programForm.control} name="description" label="Curriculum Notes" />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setProgramOpen(false)}>Cancel</Button>
                <Button type="submit">Create Program</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={enrollOpen} onOpenChange={setEnrollOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader><DialogTitle>Enroll Employee in Training</DialogTitle></DialogHeader>
            <form onSubmit={enrollForm.handleSubmit((v) => enrollMut.mutate(v))} className="space-y-4">
              <SelectField control={enrollForm.control} name="programId" label="Training Program" required options={(programsQuery.data?.data ?? []).map((p) => ({ value: p.id, label: `${p.code} - ${p.title}` }))} />
              <SelectField control={enrollForm.control} name="employeeId" label="Employee" required options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))} />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEnrollOpen(false)}>Cancel</Button>
                <Button type="submit">Enroll</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <RecordDetailDialog
          open={Boolean(viewingProgram)}
          onOpenChange={(o) => !o && setViewingProgram(null)}
          title={viewingProgram?.title ?? 'Training Program'}
          subtitle={viewingProgram ? `Code: ${viewingProgram.code}` : undefined}
          sections={
            viewingProgram
              ? [
                {
                  title: 'Program Details',
                  fields: [
                    { label: 'Code', value: viewingProgram.code },
                    { label: 'Trainer', value: viewingProgram.trainerName },
                    { label: 'Scheduled Date', value: viewingProgram.scheduledDate },
                    { label: 'Duration (Hours)', value: String(viewingProgram.durationHours) },
                    { label: 'Location', value: viewingProgram.location },
                    { label: 'Skill', value: viewingProgram.skillName ?? 'General' },
                    { label: 'Enrollments', value: String(viewingProgram.enrollmentCount) },
                    { label: 'Status', value: viewingProgram.status },
                  ],
                },
              ]
              : []
          }
        />

        <RecordDetailDialog
          open={Boolean(viewingEnroll)}
          onOpenChange={(o) => !o && setViewingEnroll(null)}
          title={viewingEnroll ? `${viewingEnroll.employeeCode} — ${viewingEnroll.programTitle}` : 'Enrollment Details'}
          sections={
            viewingEnroll
              ? [
                {
                  title: 'Certification & Assessment',
                  fields: [
                    { label: 'Employee', value: `${viewingEnroll.employeeName} (${viewingEnroll.employeeCode})` },
                    { label: 'Program', value: viewingEnroll.programTitle },
                    { label: 'Attendance', value: viewingEnroll.attendanceStatus },
                    { label: 'Result', value: viewingEnroll.assessmentResult },
                    { label: 'Score', value: viewingEnroll.assessmentScore !== null ? String(viewingEnroll.assessmentScore) : '—' },
                    { label: 'Cert Expiry', value: viewingEnroll.certificateExpiryDate },
                  ],
                },
              ]
              : []
          }
        />

        <ConfirmDeleteDialog
          open={Boolean(deleteProgramState.target)}
          onOpenChange={(o) => !o && deleteProgramState.setTarget(null)}
          entityName="training program"
          recordLabel={deleteProgramState.target?.title}
          isLoading={deleteProgramState.isDeleting}
          onConfirm={deleteProgramState.confirm}
        />
    </div>
  );
}
