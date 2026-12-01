import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CANDIDATE_STAGES,
  convertCandidateToEmployeeSchema,
  createCandidateSchema,
  createRecruitmentJobSchema,
  INTERVIEW_STATUSES,
  RECRUITMENT_JOB_STATUSES,
  scheduleInterviewSchema,
  updateInterviewFeedbackSchema,
  type CandidateInterviewItem,
  type CandidateStage,
  type ConvertCandidateToEmployeeInput,
  type CreateCandidateInput,
  type CreateRecruitmentJobInput,
  type DepartmentItem,
  type DesignationItem,
  type EmployeeItem,
  type RecruitmentCandidateItem,
  type RecruitmentJobItem,
  type ScheduleInterviewInput,
  type UpdateInterviewFeedbackInput,
} from '@revotek/shared';
import { Briefcase, Plus, UserCheck } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import {
  DatePickerField,
  FileUploadField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { uploadFileViaSignedCloudinary } from '@/lib/media/cloudinary-upload';

const STAGE_BADGE: Record<CandidateStage, 'secondary' | 'warning' | 'success' | 'destructive' | 'outline'> = {
  applied: 'secondary',
  shortlisted: 'outline',
  interview_scheduled: 'warning',
  interview_completed: 'outline',
  selected: 'success',
  offer_released: 'success',
  joined: 'success',
  rejected: 'destructive',
};

export function RecruitmentPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [jobOpen, setJobOpen] = React.useState(false);
  const [editingJob, setEditingJob] = React.useState<RecruitmentJobItem | null>(null);
  const [viewingJob, setViewingJob] = React.useState<RecruitmentJobItem | null>(null);
  const [viewingCand, setViewingCand] = React.useState<RecruitmentCandidateItem | null>(null);
  const [viewingInt, setViewingInt] = React.useState<CandidateInterviewItem | null>(null);
  const [candOpen, setCandOpen] = React.useState(false);
  const [interviewCand, setInterviewCand] = React.useState<RecruitmentCandidateItem | null>(null);
  const [feedbackInt, setFeedbackInt] = React.useState<CandidateInterviewItem | null>(null);
  const [convertingCand, setConvertingCand] = React.useState<RecruitmentCandidateItem | null>(null);
  const [resumeFile, setResumeFile] = React.useState<File | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteCandState = useConfirmDeleteState<RecruitmentCandidateItem>({
    buildUrl: (r) => `/hr/recruitment/candidates/${r.id}`,
    invalidateKeys: [['hr', 'recruitment', 'candidates']],
    successTitle: 'Candidate deleted',
  });
  const deleteJobState = useConfirmDeleteState<RecruitmentJobItem>({
    buildUrl: (r) => `/hr/recruitment/jobs/${r.id}`,
    invalidateKeys: [['hr', 'recruitment', 'jobs']],
    successTitle: 'Job opening deleted',
  });

  const jobsQuery = useQuery({
    queryKey: ['hr', 'recruitment', 'jobs'],
    queryFn: () => apiGet<RecruitmentJobItem[]>('/hr/recruitment/jobs'),
  });
  const candidatesQuery = useQuery({
    queryKey: ['hr', 'recruitment', 'candidates'],
    queryFn: () => apiGet<RecruitmentCandidateItem[]>('/hr/recruitment/candidates'),
  });
  const interviewsQuery = useQuery({
    queryKey: ['hr', 'recruitment', 'interviews'],
    queryFn: () => apiGet<CandidateInterviewItem[]>('/hr/recruitment/interviews'),
  });
  const deptsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const desigsQuery = useQuery({
    queryKey: ['hr', 'designations'],
    queryFn: () => apiGet<DesignationItem[]>('/hr/designations'),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });

  const jobForm = useForm<CreateRecruitmentJobInput>({
    resolver: zodResolver(createRecruitmentJobSchema) as Resolver<CreateRecruitmentJobInput>,
    defaultValues: {
      title: '',
      departmentId: null,
      designationId: null,
      requiredExperience: '',
      requiredSkills: '',
      description: '',
      openingsCount: 1,
      status: 'open',
    },
  });

  const candForm = useForm<CreateCandidateInput>({
    resolver: zodResolver(createCandidateSchema),
    defaultValues: {
      jobId: '',
      candidateName: '',
      email: '',
      phone: '',
      experienceSummary: '',
      skills: '',
      appliedDate: new Date().toISOString().slice(0, 10),
      notes: '',
    },
  });

  const intForm = useForm<ScheduleInterviewInput>({
    resolver: zodResolver(scheduleInterviewSchema) as Resolver<ScheduleInterviewInput>,
    defaultValues: {
      candidateId: '',
      interviewerEmployeeId: null,
      scheduledAt: `${new Date().toISOString().slice(0, 10)}T11:00`,
      mode: 'in_person',
      locationOrLink: 'Revotek Head Office',
    },
  });

  const feedbackForm = useForm<UpdateInterviewFeedbackInput>({
    resolver: zodResolver(updateInterviewFeedbackSchema),
    defaultValues: { status: 'completed', feedback: '', rating: 4 },
  });

  const convertForm = useForm<ConvertCandidateToEmployeeInput>({
    resolver: zodResolver(convertCandidateToEmployeeSchema) as Resolver<ConvertCandidateToEmployeeInput>,
    defaultValues: {
      departmentId: '',
      designationId: '',
      joiningDate: new Date().toISOString().slice(0, 10),
      employmentType: 'probation',
      workLocation: 'Ahmedabad HQ',
    },
  });

  const createJobMutation = useMutation({
    mutationFn: (payload: CreateRecruitmentJobInput) =>
      editingJob
        ? apiPatch(`/hr/recruitment/jobs/${editingJob.id}`, payload)
        : apiPost('/hr/recruitment/jobs', payload),
    onSuccess: () => {
      toast.success(editingJob ? 'Job vacancy updated' : 'Job vacancy published');
      setJobOpen(false);
      setEditingJob(null);
      jobForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'recruitment', 'jobs'] });
    },
    onError: (err) => toast.error('Failed to save job', err.message),
  });

  const createCandidateMutation = useMutation({
    mutationFn: async (values: CreateCandidateInput) => {
      let resumeMediaId: string | null = null;
      if (resumeFile) {
        const asset = await uploadFileViaSignedCloudinary({
          file: resumeFile,
          category: 'candidate_resume',
          relatedEntityType: 'candidate',
          relatedEntityId: values.jobId,
        });
        resumeMediaId = asset.id;
      }
      return apiPost('/hr/recruitment/candidates', { ...values, resumeMediaId });
    },
    onSuccess: () => {
      toast.success('Candidate added to pipeline');
      setCandOpen(false);
      setResumeFile(null);
      candForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'recruitment'] });
    },
    onError: (err) => toast.error('Failed', err.message),
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: CandidateStage }) =>
      apiPatch(`/hr/recruitment/candidates/${id}/stage`, { stage }),
    onSuccess: () => {
      toast.success('Candidate stage updated');
      void queryClient.invalidateQueries({ queryKey: ['hr', 'recruitment'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const scheduleMutation = useMutation({
    mutationFn: (payload: ScheduleInterviewInput) =>
      apiPost('/hr/recruitment/interviews', {
        ...payload,
        scheduledAt: new Date(payload.scheduledAt).toISOString(),
      }),
    onSuccess: () => {
      toast.success('Interview scheduled');
      setInterviewCand(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'recruitment'] });
    },
    onError: (err) => toast.error('Failed', err.message),
  });

  const feedbackMutation = useMutation({
    mutationFn: (values: UpdateInterviewFeedbackInput) =>
      apiPatch(`/hr/recruitment/interviews/${feedbackInt!.id}`, values),
    onSuccess: () => {
      toast.success('Interview feedback saved');
      setFeedbackInt(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'recruitment'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const convertMutation = useMutation({
    mutationFn: (values: ConvertCandidateToEmployeeInput) =>
      apiPost(`/hr/recruitment/candidates/${convertingCand!.id}/convert`, values),
    onSuccess: () => {
      toast.success('Candidate converted to Employee & Onboarding started');
      setConvertingCand(null);
      void queryClient.invalidateQueries({ queryKey: ['hr'] });
    },
    onError: (err) => toast.error('Conversion failed', err.message),
  });

  const jobColumns: DataTableColumn<RecruitmentJobItem>[] = [
    { key: 'jobCode', header: 'Job Code', exportValue: (r) => r.jobCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.jobCode}</span> },
    { key: 'title', header: 'Job Title', exportValue: (r) => r.title, render: (r) => <span className="font-medium">{r.title}</span> },
    { key: 'departmentName', header: 'Department', exportValue: (r) => r.departmentName ?? '', render: (r) => r.departmentName ?? '—' },
    { key: 'openingsCount', header: 'Openings', exportValue: (r) => r.openingsCount, render: (r) => r.openingsCount },
    { key: 'candidateCount', header: 'Applicants', exportValue: (r) => r.candidateCount, render: (r) => <Badge variant="outline">{r.candidateCount}</Badge> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'open' ? 'success' : 'secondary'}>{r.status.toUpperCase()}</Badge> },
  ];

  const candColumns: DataTableColumn<RecruitmentCandidateItem>[] = [
    { key: 'candidateName', header: 'Candidate', exportValue: (r) => r.candidateName, render: (r) => <span className="font-medium">{r.candidateName}</span> },
    { key: 'jobTitle', header: 'Applied Role', exportValue: (r) => r.jobTitle, render: (r) => r.jobTitle },
    { key: 'email', header: 'Contact', exportValue: (r) => `${r.email} / ${r.phone}`, render: (r) => <span className="text-xs">{r.email}<br />{r.phone}</span> },
    { key: 'appliedDate', header: 'Applied', exportValue: (r) => r.appliedDate, render: (r) => <span className="font-mono text-xs">{r.appliedDate}</span> },
    { key: 'stage', header: 'Pipeline Stage', exportValue: (r) => r.stage, render: (r) => <Badge variant={STAGE_BADGE[r.stage]}>{r.stage.replace(/_/g, ' ').toUpperCase()}</Badge> },
  ];

  const candActions: DataTableRowAction<RecruitmentCandidateItem>[] = [
    {
      label: 'Schedule Interview',
      disabled: (r) => r.stage === 'joined' || r.stage === 'rejected' || !hasPermission('recruitment.update'),
      onClick: (r) => {
        intForm.reset({
          candidateId: r.id,
          interviewerEmployeeId: null,
          scheduledAt: `${new Date().toISOString().slice(0, 10)}T11:00`,
          mode: 'in_person',
          locationOrLink: 'Revotek Head Office',
        });
        setInterviewCand(r);
      },
    },
    {
      label: 'Mark Selected',
      disabled: (r) => r.stage === 'joined' || !hasPermission('recruitment.update'),
      onClick: (r) => stageMutation.mutate({ id: r.id, stage: 'selected' }),
    },
    {
      label: 'Convert to Employee',
      disabled: (r) => Boolean(r.linkedEmployeeId) || !hasPermission('employees.create'),
      onClick: (r) => {
        convertForm.reset({
          departmentId: '',
          designationId: '',
          joiningDate: new Date().toISOString().slice(0, 10),
          employmentType: 'probation',
          workLocation: 'Ahmedabad HQ',
        });
        setConvertingCand(r);
      },
    },
    {
      label: 'Reject Candidate',
      destructive: true,
      disabled: (r) => r.stage === 'joined' || r.stage === 'rejected' || !hasPermission('recruitment.update'),
      onClick: (r) => stageMutation.mutate({ id: r.id, stage: 'rejected' }),
    },
  ];

  const intColumns: DataTableColumn<CandidateInterviewItem>[] = [
    { key: 'candidateName', header: 'Candidate', exportValue: (r) => r.candidateName, render: (r) => <span className="font-medium">{r.candidateName}</span> },
    { key: 'jobTitle', header: 'Job', exportValue: (r) => r.jobTitle, render: (r) => r.jobTitle },
    { key: 'scheduledAt', header: 'Scheduled', exportValue: (r) => r.scheduledAt, render: (r) => <span className="font-mono text-xs">{r.scheduledAt.slice(0, 16).replace('T', ' ')}</span> },
    { key: 'interviewerName', header: 'Interviewer', exportValue: (r) => r.interviewerName ?? '', render: (r) => r.interviewerName ?? 'TBD' },
    { key: 'rating', header: 'Rating', exportValue: (r) => r.rating ?? '', render: (r) => (r.rating ? `${r.rating}/5` : '—') },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'completed' ? 'success' : 'outline'}>{r.status.toUpperCase()}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recruitment & Hiring"
        description="Manage job openings, candidate pipeline, interviews, and seamless conversion to employees."
        actions={
          <div className="flex flex-wrap gap-2">
            {hasPermission('recruitment.create') ? (
              <>
                <Button type="button" variant="outline" onClick={() => setCandOpen(true)}>
                  <UserCheck className="h-4 w-4" />
                  Add Candidate
                </Button>
                <Button type="button" onClick={() => setJobOpen(true)}>
                  <Plus className="h-4 w-4" />
                  New Job Opening
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <Tabs defaultValue="candidates" className="space-y-4">
        <TabsList>
          <TabsTrigger value="candidates">Candidates</TabsTrigger>
          <TabsTrigger value="jobs">Job Openings</TabsTrigger>
          <TabsTrigger value="interviews">Interviews</TabsTrigger>
        </TabsList>

        <TabsContent value="candidates">
          <DataTable
            data={candidatesQuery.data?.data ?? []}
            columns={candColumns}
            isLoading={candidatesQuery.isLoading}
            isError={candidatesQuery.isError}
            errorMessage={candidatesQuery.error?.message}
            onRetry={() => void candidatesQuery.refetch()}
            onRefresh={() => void candidatesQuery.refetch()}
            statusOptions={CANDIDATE_STAGES.map((s) => ({
              value: s,
              label: s.replace(/_/g, ' ').toUpperCase(),
            }))}
            exportFilename="revotek-candidates"
            crudActions={{
              onView: (r) => setViewingCand(r),
              onEdit: (r) => stageMutation.mutate({ id: r.id, stage: 'selected' }),
              canEdit: hasPermission('recruitment.update'),
              editTooltip: 'Mark Selected / Update Stage',
              editDisabled: (r) => r.stage === 'joined',
              onDelete: (r) => deleteCandState.setTarget(r),
              canDelete: hasPermission('recruitment.update'),
              deleteDisabled: (r) => Boolean(r.linkedEmployeeId),
              onDownload: (r, format) =>
                handleRecordDownload('candidate', r.id, format, `Candidate_${r.candidateName}`),
              canDownload: hasPermission('recruitment.read'),
              extraActions: candActions,
            }}
            emptyTitle="No candidates yet"
          />
        </TabsContent>

        <TabsContent value="jobs">
          <DataTable
            data={jobsQuery.data?.data ?? []}
            columns={jobColumns}
            isLoading={jobsQuery.isLoading}
            isError={jobsQuery.isError}
            errorMessage={jobsQuery.error?.message}
            onRetry={() => void jobsQuery.refetch()}
            onRefresh={() => void jobsQuery.refetch()}
            statusOptions={RECRUITMENT_JOB_STATUSES.map((s) => ({
              value: s,
              label: s.toUpperCase(),
            }))}
            crudActions={{
              onView: (r) => setViewingJob(r),
              onEdit: (r) => {
                setEditingJob(r);
                jobForm.reset({
                  title: r.title,
                  departmentId: r.departmentId ?? null,
                  designationId: r.designationId ?? null,
                  requiredExperience: r.requiredExperience ?? '',
                  requiredSkills: r.requiredSkills ?? '',
                  description: r.description,
                  openingsCount: r.openingsCount,
                  status: r.status,
                });
                setJobOpen(true);
              },
              canEdit: hasPermission('recruitment.update'),
              onDelete: (r) => deleteJobState.setTarget(r),
              canDelete: hasPermission('recruitment.update'),
              onDownload: (r, format) =>
                handleRecordDownload('job_opening', r.id, format, `${r.jobCode}_Job_Opening`),
              canDownload: hasPermission('recruitment.read'),
            }}
            exportFilename="revotek-job-vacancies"
            emptyTitle="No job openings published"
          />
        </TabsContent>

        <TabsContent value="interviews">
          <DataTable
            data={interviewsQuery.data?.data ?? []}
            columns={intColumns}
            isLoading={interviewsQuery.isLoading}
            isError={interviewsQuery.isError}
            errorMessage={interviewsQuery.error?.message}
            onRetry={() => void interviewsQuery.refetch()}
            onRefresh={() => void interviewsQuery.refetch()}
            statusOptions={INTERVIEW_STATUSES.map((s) => ({
              value: s,
              label: s.toUpperCase(),
            }))}
            crudActions={{
              onView: (r) => setViewingInt(r),
              onEdit: (r) => {
                feedbackForm.reset({
                  status: r.status === 'scheduled' ? 'completed' : r.status,
                  feedback: r.feedback ?? '',
                  rating: r.rating ?? 4,
                });
                setFeedbackInt(r);
              },
              canEdit: hasPermission('recruitment.update'),
              editTooltip: 'Record Feedback / Update',
              onDownload: (r, format) =>
                handleRecordDownload('interview', r.id, format, `Interview_${r.candidateName}`),
              canDownload: hasPermission('recruitment.read'),
            }}
            exportFilename="revotek-interviews"
            emptyTitle="No interviews scheduled"
          />
        </TabsContent>
      </Tabs>

      {/* New / Edit Job Modal */}
      <Dialog
        open={jobOpen}
        onOpenChange={(open) => {
          setJobOpen(open);
          if (!open) setEditingJob(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-primary" />
              {editingJob ? `Edit ${editingJob.jobCode}` : 'New Job Vacancy'}
            </DialogTitle>
            <DialogDescription>Publish an open position for Revotek Elevators.</DialogDescription>
          </DialogHeader>
          <form onSubmit={jobForm.handleSubmit((v) => createJobMutation.mutate(v))} className="space-y-4">
            <TextInputField control={jobForm.control} name="title" label="Job Title" required placeholder="Elevator Field Technician" />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={jobForm.control}
                name="departmentId"
                label="Department"
                options={[
                  { value: '', label: 'None / General' },
                  ...(deptsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name })),
                ]}
              />
              <SelectField
                control={jobForm.control}
                name="designationId"
                label="Designation"
                options={[
                  { value: '', label: 'None / General' },
                  ...(desigsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name })),
                ]}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={jobForm.control} name="requiredExperience" label="Experience" placeholder="2-4 years" />
              <TextInputField control={jobForm.control} name="openingsCount" label="Openings" type="number" required />
            </div>
            <TextInputField control={jobForm.control} name="requiredSkills" label="Required Skills" placeholder="PLC Troubleshooting, Safety Harness" />
            <TextareaField control={jobForm.control} name="description" label="Role Description" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setJobOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createJobMutation.isPending}>Publish Job</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Candidate Modal */}
      <Dialog open={candOpen} onOpenChange={setCandOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Candidate</DialogTitle>
            <DialogDescription>Register an applicant against an open vacancy.</DialogDescription>
          </DialogHeader>
          <form onSubmit={candForm.handleSubmit((v) => createCandidateMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={candForm.control}
              name="jobId"
              label="Job Vacancy"
              required
              options={(jobsQuery.data?.data ?? []).map((j) => ({ value: j.id, label: `${j.jobCode} - ${j.title}` }))}
            />
            <TextInputField control={candForm.control} name="candidateName" label="Full Name" required />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={candForm.control} name="email" label="Email" type="email" required />
              <TextInputField control={candForm.control} name="phone" label="Phone" required />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={candForm.control} name="experienceSummary" label="Experience" placeholder="3 years in AMC" />
              <DatePickerField control={candForm.control} name="appliedDate" label="Applied Date" required />
            </div>
            <FileUploadField
              id="candidate-resume-upload"
              label="Resume (PDF / Word, Confidential)"
              accept=".pdf,.doc,.docx"
              selectedFilename={resumeFile?.name}
              onFileSelect={setResumeFile}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCandOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createCandidateMutation.isPending}>Save Candidate</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Schedule Interview Modal */}
      <Dialog open={Boolean(interviewCand)} onOpenChange={(o) => !o && setInterviewCand(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule Interview</DialogTitle>
            <DialogDescription>{interviewCand?.candidateName}</DialogDescription>
          </DialogHeader>
          <form onSubmit={intForm.handleSubmit((v) => scheduleMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={intForm.control}
              name="interviewerEmployeeId"
              label="Interviewer"
              options={[
                { value: '', label: 'Unassigned / HR Panel' },
                ...(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` })),
              ]}
            />
            <TextInputField control={intForm.control} name="scheduledAt" label="Date & Time" type="datetime-local" required />
            <SelectField
              control={intForm.control}
              name="mode"
              label="Mode"
              options={[
                { value: 'in_person', label: 'In Person' },
                { value: 'video', label: 'Video Call' },
                { value: 'phone', label: 'Phone Screen' },
              ]}
            />
            <TextInputField control={intForm.control} name="locationOrLink" label="Location / Meeting Link" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInterviewCand(null)}>Cancel</Button>
              <Button type="submit" disabled={scheduleMutation.isPending}>Schedule</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Feedback Modal */}
      <Dialog open={Boolean(feedbackInt)} onOpenChange={(o) => !o && setFeedbackInt(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Interview Feedback</DialogTitle>
            <DialogDescription>{feedbackInt?.candidateName}</DialogDescription>
          </DialogHeader>
          <form onSubmit={feedbackForm.handleSubmit((v) => feedbackMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={feedbackForm.control}
              name="status"
              label="Interview Status"
              options={INTERVIEW_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, ' ').toUpperCase() }))}
            />
            <TextInputField control={feedbackForm.control} name="rating" label="Rating (1-5)" type="number" />
            <TextareaField control={feedbackForm.control} name="feedback" label="Evaluator Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFeedbackInt(null)}>Cancel</Button>
              <Button type="submit" disabled={feedbackMutation.isPending}>Save Feedback</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Convert Candidate to Employee */}
      <Dialog open={Boolean(convertingCand)} onOpenChange={(o) => !o && setConvertingCand(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Convert Candidate to Employee</DialogTitle>
            <DialogDescription>
              Creates an official Revotek Employee profile and initiates the onboarding checklist for {convertingCand?.candidateName}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={convertForm.handleSubmit((v) => convertMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={convertForm.control}
              name="departmentId"
              label="Department"
              required
              options={(deptsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
            />
            <SelectField
              control={convertForm.control}
              name="designationId"
              label="Designation"
              required
              options={(desigsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
            />
            <DatePickerField control={convertForm.control} name="joiningDate" label="Joining Date" required />
            <SelectField
              control={convertForm.control}
              name="employmentType"
              label="Employment Type"
              options={[
                { value: 'probation', label: 'Probation' },
                { value: 'permanent', label: 'Permanent' },
                { value: 'contract', label: 'Contract' },
                { value: 'intern', label: 'Intern' },
              ]}
            />
            <TextInputField control={convertForm.control} name="workLocation" label="Work Location" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConvertingCand(null)}>Cancel</Button>
              <Button type="submit" disabled={convertMutation.isPending}>Create Employee & Onboard</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewingCand)}
        onOpenChange={(o) => !o && setViewingCand(null)}
        title={viewingCand?.candidateName ?? 'Candidate Profile'}
        subtitle={viewingCand ? `${viewingCand.jobTitle} • Applied ${viewingCand.appliedDate}` : undefined}
        sections={
          viewingCand
            ? [
                {
                  title: 'Candidate Details',
                  fields: [
                    { label: 'Full Name', value: viewingCand.candidateName },
                    { label: 'Pipeline Stage', value: viewingCand.stage.replace(/_/g, ' ') },
                    { label: 'Email', value: viewingCand.email },
                    { label: 'Phone', value: viewingCand.phone },
                    { label: 'Experience', value: viewingCand.experienceSummary },
                    { label: 'Skills', value: viewingCand.skills },
                    { label: 'Notes', value: viewingCand.notes, span: 2 },
                  ],
                },
              ]
            : []
        }
      />

      <RecordDetailDialog
        open={Boolean(viewingJob)}
        onOpenChange={(o) => !o && setViewingJob(null)}
        title={viewingJob?.title ?? 'Job Opening'}
        subtitle={viewingJob ? `Code: ${viewingJob.jobCode}` : undefined}
        sections={
          viewingJob
            ? [
                {
                  title: 'Requisition Details',
                  fields: [
                    { label: 'Job Code', value: viewingJob.jobCode },
                    { label: 'Status', value: viewingJob.status },
                    { label: 'Department', value: viewingJob.departmentName },
                    { label: 'Openings', value: String(viewingJob.openingsCount) },
                    { label: 'Required Experience', value: viewingJob.requiredExperience },
                    { label: 'Required Skills', value: viewingJob.requiredSkills },
                    { label: 'Description', value: viewingJob.description, span: 2 },
                  ],
                },
              ]
            : []
        }
      />

      <RecordDetailDialog
        open={Boolean(viewingInt)}
        onOpenChange={(o) => !o && setViewingInt(null)}
        title={viewingInt ? `Interview — ${viewingInt.candidateName}` : 'Interview Details'}
        subtitle={viewingInt?.jobTitle}
        sections={
          viewingInt
            ? [
                {
                  title: 'Interview Details',
                  fields: [
                    { label: 'Scheduled At', value: viewingInt.scheduledAt.slice(0, 16).replace('T', ' ') },
                    { label: 'Mode', value: viewingInt.mode },
                    { label: 'Interviewer', value: viewingInt.interviewerName },
                    { label: 'Status', value: viewingInt.status },
                    { label: 'Rating', value: viewingInt.rating ? `${viewingInt.rating}/5` : '—' },
                    { label: 'Feedback', value: viewingInt.feedback, span: 2 },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteCandState.target)}
        onOpenChange={(o) => !o && deleteCandState.setTarget(null)}
        entityName="candidate"
        recordLabel={deleteCandState.target?.candidateName}
        isLoading={deleteCandState.isDeleting}
        onConfirm={deleteCandState.confirm}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteJobState.target)}
        onOpenChange={(o) => !o && deleteJobState.setTarget(null)}
        entityName="job opening"
        recordLabel={deleteJobState.target?.title}
        isLoading={deleteJobState.isDeleting}
        onConfirm={deleteJobState.confirm}
      />
    </div>
  );
}
