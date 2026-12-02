import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ALLOWED_TASK_TRANSITIONS,
  REMARK_REQUIRED_TASK_STATUSES,
  TASK_ATTACHMENT_CATEGORIES,
  type ChecklistTemplateDto,
  type EmployeeItem,
  type InventoryItemRecord,
  type MediaSignedUrlResponse,
  type TaskDetailItem,
  type TaskStatus,
  type WarehouseItem,
} from '@revotek/shared';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  MapPin,
  MessageSquare,
  Package,
  Pencil,
  Play,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { FileUploadField } from '@/components/shared/FormFields';
import { useToast } from '@/components/shared/ToastProvider';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { uploadFileViaSignedCloudinary } from '@/lib/media/cloudinary-upload';
import { formatTaskLabel, TaskPriorityBadge, TaskStatusBadge } from './TaskBadges';

export function TaskDetailDrawerModal({
  taskId,
  onClose,
  onEditTask,
  onCreateSubtask,
}: {
  taskId: string | null;
  onClose: () => void;
  onEditTask?: (task: TaskDetailItem) => void;
  onCreateSubtask?: (parentTaskId: string) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const handleRecordDownload = useRecordDownload();

  const [tab, setTab] = React.useState('overview');
  const [transitionRemarks, setTransitionRemarks] = React.useState('');
  const [escalateReason, setEscalateReason] = React.useState('');
  const [depTaskId, setDepTaskId] = React.useState('');

  // Assignment state
  const [assignIds, setAssignIds] = React.useState<string[]>([]);
  const [assignReason, setAssignReason] = React.useState('');
  const [overrideConflict, setOverrideConflict] = React.useState(false);
  const [respondRemarks, setRespondRemarks] = React.useState('');

  // Schedule / Dispatch state
  const [schedDate, setSchedDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [schedStart, setSchedStart] = React.useState('10:00');
  const [schedEmpId, setSchedEmpId] = React.useState('');
  const [schedRemarks, setSchedRemarks] = React.useState('');

  // Field execution state
  const [gpsLat, setGpsLat] = React.useState('');
  const [gpsLng, setGpsLng] = React.useState('');
  const [checkInRemarks, setCheckInRemarks] = React.useState('');
  const [initialCondition, setInitialCondition] = React.useState('');
  const [problemObserved, setProblemObserved] = React.useState('');
  const [workPerformed, setWorkPerformed] = React.useState('');
  const [testingResults, setTestingResults] = React.useState('');
  const [finalCondition, setFinalCondition] = React.useState('');
  const [completionRemarks, setCompletionRemarks] = React.useState('');

  // Progress state
  const [progDesc, setProgDesc] = React.useState('');
  const [progPercent, setProgPercent] = React.useState('50');
  const [progProblems, setProgProblems] = React.useState('');
  const [progParts, setProgParts] = React.useState('');

  // Checklist attach
  const [tplId, setTplId] = React.useState('');

  // Materials
  const [matItemId, setMatItemId] = React.useState('');
  const [matWarehouseId, setMatWarehouseId] = React.useState('');
  const [matQty, setMatQty] = React.useState('1');
  const [matRemarks, setMatRemarks] = React.useState('');

  // Attachments
  const [attFile, setAttFile] = React.useState<File | null>(null);
  const [attCategory, setAttCategory] =
    React.useState<(typeof TASK_ATTACHMENT_CATEGORIES)[number]>('during_work');
  const [attMediaCategory, setAttMediaCategory] = React.useState<'task_photo' | 'task_document'>('task_photo');
  const [attCaption, setAttCaption] = React.useState('');
  const [uploadingAtt, setUploadingAtt] = React.useState(false);

  // Customer confirmation
  const [custName, setCustName] = React.useState('');
  const [custContact, setCustContact] = React.useState('');
  const [custConfirmed, setCustConfirmed] = React.useState(true);
  const [custRating, setCustRating] = React.useState('5');
  const [custFeedback, setCustFeedback] = React.useState('');
  const [custRefusalReason, setCustRefusalReason] = React.useState('');

  // Comments & Approvals
  const [commentText, setCommentText] = React.useState('');
  const [commentInternal, setCommentInternal] = React.useState(true);
  const [approvalRemarks, setApprovalRemarks] = React.useState('');

  const detailQuery = useQuery({
    queryKey: ['tasks', 'detail', taskId],
    enabled: Boolean(taskId),
    queryFn: () => apiGet<TaskDetailItem>(`/tasks/${taskId}`),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    enabled: Boolean(taskId),
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });
  const templatesQuery = useQuery({
    queryKey: ['tasks', 'checklist-templates'],
    enabled: Boolean(taskId),
    queryFn: () => apiGet<ChecklistTemplateDto[]>('/tasks/checklist-templates'),
  });
  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items', 'lookup'],
    enabled: Boolean(taskId),
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items'),
  });
  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses', 'lookup'],
    enabled: Boolean(taskId),
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });
  const auditQuery = useQuery({
    queryKey: ['tasks', 'audit-logs', taskId],
    enabled: Boolean(taskId) && tab === 'history',
    queryFn: () =>
      apiGet<
        Array<{
          id: string;
          action: string;
          actorName: string | null;
          reason: string | null;
          createdAt: string;
        }>
      >(`/tasks/${taskId}/audit-logs`),
  });

  const detail = detailQuery.data?.data;

  React.useEffect(() => {
    if (detail) {
      setAssignIds(detail.assignees.map((a) => a.employeeId));
      setCustName(detail.contactPerson ?? '');
      setCustContact(detail.contactPhone ?? '');
      if (detail.scheduledVisitDate) setSchedDate(detail.scheduledVisitDate);
    }
  }, [detail]);

  const refreshDetail = () => {
    void queryClient.invalidateQueries({ queryKey: ['tasks', 'detail', taskId] });
    void queryClient.invalidateQueries({ queryKey: ['tasks'] });
  };

  const statusMut = useMutation({
    mutationFn: ({ status }: { status: TaskStatus }) =>
      apiPost<TaskDetailItem>(`/tasks/${taskId}/status`, {
        status,
        remarks: transitionRemarks,
      }),
    onSuccess: () => {
      toast.success('Status updated');
      setTransitionRemarks('');
      refreshDetail();
    },
    onError: (e) => toast.error('Status update failed', e.message),
  });

  const assignMut = useMutation({
    mutationFn: () =>
      apiPost<TaskDetailItem>(`/tasks/${taskId}/assign`, {
        assigneeIds: assignIds,
        reason: assignReason,
        overrideConflict,
      }),
    onSuccess: () => {
      toast.success('Assignment updated');
      setAssignReason('');
      refreshDetail();
    },
    onError: (e) => toast.error('Assignment failed', e.message),
  });

  const respondMut = useMutation({
    mutationFn: (decision: 'accepted' | 'rejected' | 'clarification_requested' | 'reassignment_requested') =>
      apiPost<TaskDetailItem>(`/tasks/${taskId}/respond`, {
        decision,
        remarks: respondRemarks,
      }),
    onSuccess: () => {
      toast.success('Response recorded');
      setRespondRemarks('');
      refreshDetail();
    },
    onError: (e) => toast.error('Response failed', e.message),
  });

  const scheduleMut = useMutation({
    mutationFn: (dispatchNow: boolean) =>
      apiPost(`/tasks/${taskId}/schedule`, {
        scheduledDate: schedDate,
        startTime: schedStart,
        employeeId: schedEmpId || detail?.assignees[0]?.employeeId || null,
        dispatchNow,
        remarks: schedRemarks,
      }),
    onSuccess: () => {
      toast.success('Visit schedule saved');
      setSchedRemarks('');
      refreshDetail();
    },
    onError: (e) => toast.error('Schedule failed', e.message),
  });

  const dispatchMut = useMutation({
    mutationFn: () =>
      apiPost(`/tasks/${taskId}/dispatch`, {
        scheduledDate: schedDate,
        expectedArrivalTime: schedStart,
        remarks: schedRemarks || 'Dispatched to site',
      }),
    onSuccess: () => {
      toast.success('Technician dispatched');
      refreshDetail();
    },
    onError: (e) => toast.error('Dispatch failed', e.message),
  });

  const checkInMut = useMutation({
    mutationFn: () =>
      apiPost(`/tasks/${taskId}/site-check-in`, {
        latitude: gpsLat ? Number(gpsLat) : null,
        longitude: gpsLng ? Number(gpsLng) : null,
        remarks: checkInRemarks,
      }),
    onSuccess: () => {
      toast.success('Site check-in recorded');
      setCheckInRemarks('');
      refreshDetail();
    },
    onError: (e) => toast.error('Check-in failed', e.message),
  });

  const startWorkMut = useMutation({
    mutationFn: () =>
      apiPost(`/tasks/${taskId}/start-work`, {
        initialElevatorCondition: initialCondition,
        problemObserved,
        safetyInspectionPassed: true,
      }),
    onSuccess: () => {
      toast.success('Work started');
      refreshDetail();
    },
    onError: (e) => toast.error('Start work failed', e.message),
  });

  const completeWorkMut = useMutation({
    mutationFn: (submitForReview: boolean) =>
      apiPost(`/tasks/${taskId}/complete-work`, {
        workPerformed,
        testingResults,
        elevatorFinalCondition: finalCondition,
        completionRemarks,
        submitForReview,
      }),
    onSuccess: () => {
      toast.success('Work completion saved');
      refreshDetail();
    },
    onError: (e) => toast.error('Complete work failed', e.message),
  });

  const checkOutMut = useMutation({
    mutationFn: () =>
      apiPost(`/tasks/${taskId}/site-check-out`, {
        latitude: gpsLat ? Number(gpsLat) : null,
        longitude: gpsLng ? Number(gpsLng) : null,
        workSummary: workPerformed,
      }),
    onSuccess: () => {
      toast.success('Site check-out recorded');
      refreshDetail();
    },
    onError: (e) => toast.error('Check-out failed', e.message),
  });

  const progressMut = useMutation({
    mutationFn: () =>
      apiPost(`/tasks/${taskId}/progress`, {
        workDescription: progDesc,
        progressPercent: Number(progPercent) || 0,
        problemsFound: progProblems,
        partsRequiredNotes: progParts,
      }),
    onSuccess: () => {
      toast.success('Progress logged');
      setProgDesc('');
      setProgProblems('');
      setProgParts('');
      refreshDetail();
    },
    onError: (e) => toast.error('Progress update failed', e.message),
  });

  const checklistItemMut = useMutation({
    mutationFn: ({ itemId, status }: { itemId: string; status: 'pending' | 'completed' | 'not_applicable' | 'failed' }) =>
      apiPatch(`/tasks/checklist-items/${itemId}`, { status }),
    onSuccess: () => refreshDetail(),
    onError: (e) => toast.error('Checklist update failed', e.message),
  });

  const attachChecklistMut = useMutation({
    mutationFn: () => apiPost(`/tasks/${taskId}/checklists`, { templateId: tplId }),
    onSuccess: () => {
      toast.success('Checklist attached');
      refreshDetail();
    },
    onError: (e) => toast.error('Failed to attach checklist', e.message),
  });

  const requestMatMut = useMutation({
    mutationFn: () =>
      apiPost(`/tasks/${taskId}/materials/request`, {
        itemId: matItemId,
        warehouseId: matWarehouseId,
        requestedQty: Number(matQty),
        remarks: matRemarks,
      }),
    onSuccess: () => {
      toast.success('Material request created');
      setMatRemarks('');
      refreshDetail();
    },
    onError: (e) => toast.error('Material request failed', e.message),
  });

  const reviewMatMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiPost(`/tasks/materials/${id}/review`, { decision }),
    onSuccess: () => refreshDetail(),
    onError: (e) => toast.error('Material review failed', e.message),
  });

  const issueMatMut = useMutation({
    mutationFn: (id: string) => apiPost(`/tasks/materials/${id}/issue`, {}),
    onSuccess: () => {
      toast.success('Stock issued to task');
      refreshDetail();
    },
    onError: (e) => toast.error('Issue failed', e.message),
  });

  const consumeMatMut = useMutation({
    mutationFn: ({ id, consumedQty, returnedQty }: { id: string; consumedQty: number; returnedQty: number }) =>
      apiPost(`/tasks/materials/${id}/consume-return`, { consumedQty, returnedQty, damagedQty: 0 }),
    onSuccess: () => {
      toast.success('Material usage & return recorded');
      refreshDetail();
    },
    onError: (e) => toast.error('Usage update failed', e.message),
  });

  const confMut = useMutation({
    mutationFn: () =>
      apiPost(`/tasks/${taskId}/customer-confirmation`, {
        customerName: custName,
        customerContact: custContact,
        confirmed: custConfirmed,
        rating: custConfirmed ? Number(custRating) : null,
        feedback: custFeedback,
        unavailableOrRefusedReason: custConfirmed ? '' : custRefusalReason,
        submitForSupervisorReview: true,
      }),
    onSuccess: () => {
      toast.success('Customer confirmation recorded');
      refreshDetail();
    },
    onError: (e) => toast.error('Confirmation failed', e.message),
  });

  const commentMut = useMutation({
    mutationFn: () =>
      apiPost(`/tasks/${taskId}/comments`, {
        comment: commentText,
        isInternal: commentInternal,
      }),
    onSuccess: () => {
      toast.success('Comment posted');
      setCommentText('');
      refreshDetail();
    },
    onError: (e) => toast.error('Comment failed', e.message),
  });

  const reviewMut = useMutation({
    mutationFn: (decision: 'approved' | 'reopened') =>
      apiPost(`/tasks/${taskId}/review`, {
        decision,
        remarks: approvalRemarks,
      }),
    onSuccess: () => {
      toast.success('Review decision saved');
      setApprovalRemarks('');
      refreshDetail();
    },
    onError: (e) => toast.error('Review failed', e.message),
  });

  const escalateMut = useMutation({
    mutationFn: () =>
      apiPost(`/tasks/${taskId}/escalate`, {
        reason: escalateReason || 'SLA escalation triggered by supervisor',
      }),
    onSuccess: () => {
      toast.success('Task escalated as Emergency');
      setEscalateReason('');
      refreshDetail();
    },
    onError: (e) => toast.error('Escalation failed', e.message),
  });

  const handleUploadAttachment = async () => {
    if (!taskId || !attFile) return;
    setUploadingAtt(true);
    try {
      const asset = await uploadFileViaSignedCloudinary({
        file: attFile,
        category: attMediaCategory,
        relatedEntityType: 'task',
        relatedEntityId: taskId,
      });
      await apiPost(`/tasks/${taskId}/attachments`, {
        mediaAssetId: asset.id,
        attachmentCategory: attCategory,
        caption: attCaption || attFile.name,
      });
      toast.success('Attachment uploaded');
      setAttFile(null);
      setAttCaption('');
      refreshDetail();
    } catch (err) {
      toast.error('Upload failed', err instanceof Error ? err.message : 'Unable to upload file');
    } finally {
      setUploadingAtt(false);
    }
  };

  const handleDownloadSignedAsset = async (mediaAssetId: string) => {
    try {
      const res = await apiGet<MediaSignedUrlResponse>(`/media/${mediaAssetId}/signed-url`);
      if (res.data?.signedUrl) {
        window.open(res.data.signedUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      toast.error('Download failed', err instanceof Error ? err.message : 'Access denied');
    }
  };

  const captureBrowserGps = () => {
    if (!navigator.geolocation) {
      toast.info('GPS unavailable', 'Enter coordinates manually if needed.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLat(pos.coords.latitude.toFixed(6));
        setGpsLng(pos.coords.longitude.toFixed(6));
      },
      (err) => toast.info('GPS permission declined', err.message),
    );
  };

  return (
    <Dialog open={Boolean(taskId)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>{detail?.taskNumber ?? 'Task Details'}</span>
            <span>— {detail?.title ?? 'Loading...'}</span>
            {detail?.isEmergency ? <Badge variant="destructive">EMERGENCY</Badge> : null}
          </DialogTitle>
          <DialogDescription>
            {detail?.customerName ? `${detail.customerName} • ` : ''}
            {detail?.siteName ?? 'Internal Operation'}
            {detail?.elevatorCode ? ` • Elevator ${detail.elevatorCode}` : ''}
          </DialogDescription>
        </DialogHeader>

        {detail ? (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <TaskStatusBadge status={detail.status} />
                <TaskPriorityBadge priority={detail.priority} />
                <Badge variant="outline">{formatTaskLabel(detail.taskType)}</Badge>
                <span className="text-xs text-muted-foreground">Due: {detail.dueDate}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {onEditTask && hasPermission('tasks.update') ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => onEditTask(detail)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                ) : null}
                {hasPermission('tasks.read') ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void handleRecordDownload('task', detail.id, 'pdf', `${detail.taskNumber}_Report`)
                    }
                  >
                    <Download className="h-3.5 w-3.5" /> PDF Report
                  </Button>
                ) : null}
              </div>
            </div>

            <Tabs value={tab} onValueChange={setTab}>
              <TabsList className="flex h-auto flex-wrap justify-start gap-1">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="assignment">Assignment</TabsTrigger>
                <TabsTrigger value="schedule">Schedule</TabsTrigger>
                <TabsTrigger value="field">Field Visits</TabsTrigger>
                <TabsTrigger value="progress">Progress</TabsTrigger>
                <TabsTrigger value="checklist">Checklist</TabsTrigger>
                <TabsTrigger value="materials">Materials</TabsTrigger>
                <TabsTrigger value="attachments">Attachments</TabsTrigger>
                <TabsTrigger value="customer">Customer Sign-off</TabsTrigger>
                <TabsTrigger value="comments">Comments</TabsTrigger>
                <TabsTrigger value="history">Activity</TabsTrigger>
                <TabsTrigger value="approvals">Approvals</TabsTrigger>
              </TabsList>

              {/* 1. OVERVIEW */}
              <TabsContent value="overview" className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 rounded-lg border p-3 text-xs">
                  <div><span className="text-muted-foreground">Category:</span> <strong>{formatTaskLabel(detail.taskCategory)}</strong></div>
                  <div><span className="text-muted-foreground">Source:</span> <strong>{formatTaskLabel(detail.source)}</strong></div>
                  <div><span className="text-muted-foreground">Department:</span> <strong>{detail.departmentName ?? '-'}</strong></div>
                  <div><span className="text-muted-foreground">Team:</span> <strong>{detail.teamName ?? '-'}</strong></div>
                  <div><span className="text-muted-foreground">Customer:</span> <strong>{detail.customerName ?? '-'}</strong></div>
                  <div><span className="text-muted-foreground">Site Address:</span> <strong>{detail.siteAddress ?? detail.siteName ?? '-'}</strong></div>
                  <div><span className="text-muted-foreground">Contact:</span> <strong>{detail.contactPerson ?? '-'} {detail.contactPhone ? `(${detail.contactPhone})` : ''}</strong></div>
                  <div><span className="text-muted-foreground">AMC / Complaint:</span> <strong>{detail.amcContractNumber ?? detail.complaintNumber ?? '-'}</strong></div>
                </div>
                {detail.description ? (
                  <p className="rounded-md bg-muted/40 p-3 text-xs">{detail.description}</p>
                ) : null}

                {hasPermission('tasks.update') ? (
                  <div className="space-y-2 rounded-lg border p-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Status Workflow Transitions
                    </p>
                    <Input
                      value={transitionRemarks}
                      onChange={(e) => setTransitionRemarks(e.target.value)}
                      placeholder="Remarks (mandatory for On Hold, Reopened, Cancelled)"
                      className="h-8 text-xs"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {(ALLOWED_TASK_TRANSITIONS[detail.status] ?? []).map((nextStatus) => {
                        const needsRemark = REMARK_REQUIRED_TASK_STATUSES.includes(nextStatus);
                        return (
                          <Button
                            key={nextStatus}
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={statusMut.isPending || (needsRemark && !transitionRemarks.trim())}
                            onClick={() => statusMut.mutate({ status: nextStatus })}
                          >
                            Move to {formatTaskLabel(nextStatus)}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Subtasks & Dependencies */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase text-muted-foreground">
                        Subtasks ({detail.subtasksCompletedCount ?? 0}/{detail.subtaskCount ?? 0})
                      </p>
                      {onCreateSubtask && hasPermission('tasks.create') ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onCreateSubtask(detail.id)}
                        >
                          <Plus className="h-3.5 w-3.5" /> Add Subtask
                        </Button>
                      ) : null}
                    </div>
                    {(detail.subtasks ?? []).length === 0 ? (
                      <p className="text-xs text-muted-foreground">No subtasks added.</p>
                    ) : (
                      (detail.subtasks ?? []).map((st) => (
                        <div key={st.id} className="flex items-center justify-between text-xs border-t pt-1.5">
                          <span>{st.taskNumber} — {st.title}</span>
                          <TaskStatusBadge status={st.status} />
                        </div>
                      ))
                    )}
                  </div>

                  <div className="rounded-lg border p-3 space-y-2">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Task Dependencies (Blockers)
                    </p>
                    <div className="flex gap-2">
                      <Input
                        value={depTaskId}
                        onChange={(e) => setDepTaskId(e.target.value)}
                        placeholder="Prerequisite Task UUID"
                        className="h-8 text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!depTaskId.trim()}
                        onClick={() =>
                          apiPost(`/tasks/${detail.id}/dependencies`, {
                            dependsOnTaskId: depTaskId.trim(),
                            dependencyType: 'blocks',
                          })
                            .then(() => {
                              setDepTaskId('');
                              refreshDetail();
                            })
                            .catch((e) => toast.error('Dependency error', e.message))
                        }
                      >
                        Link
                      </Button>
                    </div>
                    {(detail.dependencies ?? []).map((dep) => (
                      <div key={dep.id} className="flex items-center justify-between text-xs border-t pt-1.5">
                        <span>{dep.dependsOnTaskNumber} — {dep.dependsOnTitle}</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            apiDelete(`/tasks/${detail.id}/dependencies/${dep.id}`).then(refreshDetail)
                          }
                        >
                          <Trash2 className="h-3 w-3 text-destructive" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>

                {hasPermission('tasks.dispatch') ? (
                  <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50/30 p-2.5">
                    <AlertTriangle className="h-4 w-4 text-red-600" />
                    <Input
                      value={escalateReason}
                      onChange={(e) => setEscalateReason(e.target.value)}
                      placeholder="Emergency escalation reason..."
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={escalateMut.isPending}
                      onClick={() => escalateMut.mutate()}
                    >
                      Escalate
                    </Button>
                  </div>
                ) : null}
              </TabsContent>

              {/* 2. ASSIGNMENT */}
              <TabsContent value="assignment" className="space-y-4">
                <div className="rounded-lg border p-3 space-y-2">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    Assigned Team Members &amp; Acceptance
                  </p>
                  {detail.assignees.map((a) => (
                    <div key={a.employeeId} className="flex items-center justify-between border-t pt-2 text-xs">
                      <span>
                        <strong>{a.employeeCode} — {a.fullName}</strong> ({a.role})
                      </span>
                      <Badge variant={a.acceptanceStatus === 'accepted' ? 'success' : a.acceptanceStatus === 'rejected' ? 'destructive' : 'secondary'}>
                        {formatTaskLabel(a.acceptanceStatus ?? 'pending')}
                      </Badge>
                    </div>
                  ))}
                  {hasPermission('tasks.field_execute') ? (
                    <div className="pt-2 border-t space-y-2">
                      <Input
                        value={respondRemarks}
                        onChange={(e) => setRespondRemarks(e.target.value)}
                        placeholder="Remarks (required if rejecting or requesting clarification/reassignment)"
                        className="h-8 text-xs"
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" type="button" onClick={() => respondMut.mutate('accepted')}>
                          Accept Task
                        </Button>
                        <Button size="sm" type="button" variant="outline" onClick={() => respondMut.mutate('clarification_requested')}>
                          Request Clarification
                        </Button>
                        <Button size="sm" type="button" variant="outline" onClick={() => respondMut.mutate('reassignment_requested')}>
                          Request Reassignment
                        </Button>
                        <Button size="sm" type="button" variant="destructive" onClick={() => respondMut.mutate('rejected')}>
                          Reject Task
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>

                {hasPermission('tasks.assign') ? (
                  <div className="rounded-lg border p-3 space-y-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Assign / Reassign Employees
                    </p>
                    <div className="grid max-h-36 gap-2 overflow-y-auto sm:grid-cols-2">
                      {(employeesQuery.data?.data ?? []).map((emp) => (
                        <label key={emp.id} className="flex items-center gap-2 text-xs cursor-pointer">
                          <Checkbox
                            checked={assignIds.includes(emp.id)}
                            onCheckedChange={(chk) =>
                              setAssignIds((prev) =>
                                chk ? [...prev, emp.id] : prev.filter((id) => id !== emp.id),
                              )
                            }
                          />
                          <span>{emp.employeeCode} — {emp.fullName}</span>
                        </label>
                      ))}
                    </div>
                    <Input
                      value={assignReason}
                      onChange={(e) => setAssignReason(e.target.value)}
                      placeholder="Reassignment reason (required when modifying existing assignees)"
                      className="h-8 text-xs"
                    />
                    <label className="flex items-center gap-2 text-xs">
                      <Checkbox checked={overrideConflict} onCheckedChange={(v) => setOverrideConflict(Boolean(v))} />
                      <span>Manager Override Schedule Conflicts</span>
                    </label>
                    <Button type="button" size="sm" disabled={assignIds.length === 0 || assignMut.isPending} onClick={() => assignMut.mutate()}>
                      Save Assignments
                    </Button>
                  </div>
                ) : null}
              </TabsContent>

              {/* 3. SCHEDULE & DISPATCH */}
              <TabsContent value="schedule" className="space-y-4">
                {hasPermission('tasks.dispatch') ? (
                  <div className="rounded-lg border p-3 space-y-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Schedule &amp; Dispatch Visit
                    </p>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Input type="date" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} className="h-8 text-xs" />
                      <Input value={schedStart} onChange={(e) => setSchedStart(e.target.value)} placeholder="10:30" className="h-8 text-xs" />
                      <select
                        value={schedEmpId}
                        onChange={(e) => setSchedEmpId(e.target.value)}
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        <option value="">Lead Assignee</option>
                        {(employeesQuery.data?.data ?? []).map((e) => (
                          <option key={e.id} value={e.id}>{e.employeeCode} - {e.fullName}</option>
                        ))}
                      </select>
                    </div>
                    <Input value={schedRemarks} onChange={(e) => setSchedRemarks(e.target.value)} placeholder="Dispatch instructions / reschedule reason" className="h-8 text-xs" />
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => scheduleMut.mutate(false)}>
                        <Clock className="h-3.5 w-3.5" /> Save Schedule
                      </Button>
                      <Button type="button" size="sm" onClick={() => scheduleMut.mutate(true)}>
                        <Truck className="h-3.5 w-3.5" /> Schedule &amp; Dispatch Now
                      </Button>
                      <Button type="button" size="sm" variant="secondary" onClick={() => dispatchMut.mutate()}>
                        Mark Dispatched
                      </Button>
                    </div>
                  </div>
                ) : null}
                <div className="space-y-2">
                  {(detail.schedules ?? []).map((s) => (
                    <div key={s.id} className="rounded-md border p-2.5 text-xs flex justify-between">
                      <span>{s.scheduledDate} {s.startTime ?? ''} • {s.employeeName ?? 'Team'}</span>
                      <Badge variant="outline">{formatTaskLabel(s.dispatchStatus)}</Badge>
                    </div>
                  ))}
                </div>
              </TabsContent>

              {/* 4. FIELD VISITS */}
              <TabsContent value="field" className="space-y-4">
                {hasPermission('tasks.field_execute') ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">Site Check-In &amp; Work Start</p>
                        <Button type="button" size="sm" variant="ghost" onClick={captureBrowserGps}>
                          <MapPin className="h-3.5 w-3.5" /> GPS
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Input value={gpsLat} onChange={(e) => setGpsLat(e.target.value)} placeholder="Latitude" className="h-8 text-xs" />
                        <Input value={gpsLng} onChange={(e) => setGpsLng(e.target.value)} placeholder="Longitude" className="h-8 text-xs" />
                      </div>
                      <Input value={checkInRemarks} onChange={(e) => setCheckInRemarks(e.target.value)} placeholder="Site arrival remarks" className="h-8 text-xs" />
                      <Button type="button" size="sm" onClick={() => checkInMut.mutate()}>
                        <MapPin className="h-3.5 w-3.5" /> Site Check-In
                      </Button>
                      <div className="border-t pt-2 space-y-2">
                        <Input value={initialCondition} onChange={(e) => setInitialCondition(e.target.value)} placeholder="Initial elevator condition" className="h-8 text-xs" />
                        <Input value={problemObserved} onChange={(e) => setProblemObserved(e.target.value)} placeholder="Problem observed" className="h-8 text-xs" />
                        <Button type="button" size="sm" variant="outline" onClick={() => startWorkMut.mutate()}>
                          <Play className="h-3.5 w-3.5" /> Start Work
                        </Button>
                      </div>
                    </div>

                    <div className="rounded-lg border p-3 space-y-2">
                      <p className="text-xs font-semibold uppercase text-muted-foreground">Complete Work &amp; Site Check-Out</p>
                      <Textarea value={workPerformed} onChange={(e) => setWorkPerformed(e.target.value)} placeholder="Work performed description *" className="min-h-[60px] text-xs" />
                      <Input value={testingResults} onChange={(e) => setTestingResults(e.target.value)} placeholder="Testing results" className="h-8 text-xs" />
                      <Input value={finalCondition} onChange={(e) => setFinalCondition(e.target.value)} placeholder="Final elevator condition" className="h-8 text-xs" />
                      <Input value={completionRemarks} onChange={(e) => setCompletionRemarks(e.target.value)} placeholder="Technician remarks" className="h-8 text-xs" />
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" disabled={!workPerformed.trim()} onClick={() => completeWorkMut.mutate(false)}>
                          Complete Work
                        </Button>
                        <Button type="button" size="sm" variant="secondary" disabled={!workPerformed.trim()} onClick={() => completeWorkMut.mutate(true)}>
                          Complete &amp; Submit Review
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => checkOutMut.mutate()}>
                          Site Check-Out
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2">
                  {(detail.siteVisits ?? []).map((v) => (
                    <div key={v.id} className="rounded-md border p-2.5 text-xs space-y-1">
                      <div className="flex justify-between font-medium">
                        <span>{v.employeeCode} — {v.employeeName}</span>
                        <span>Duration: {v.siteDurationMinutes != null ? `${v.siteDurationMinutes} min` : 'On Site'}</span>
                      </div>
                      <p className="text-muted-foreground">
                        In: {v.checkInAt.slice(0, 16)} {v.checkOutAt ? `• Out: ${v.checkOutAt.slice(0, 16)}` : ''}
                      </p>
                      {v.workPerformed ? <p>Work: {v.workPerformed}</p> : null}
                    </div>
                  ))}
                </div>
              </TabsContent>

              {/* 5. WORK PROGRESS */}
              <TabsContent value="progress" className="space-y-3">
                {hasPermission('tasks.update') ? (
                  <div className="rounded-lg border p-3 space-y-2">
                    <Textarea value={progDesc} onChange={(e) => setProgDesc(e.target.value)} placeholder="Describe activities completed..." className="min-h-[60px] text-xs" />
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Input type="number" min={0} max={100} value={progPercent} onChange={(e) => setProgPercent(e.target.value)} placeholder="% Complete" className="h-8 text-xs" />
                      <Input value={progProblems} onChange={(e) => setProgProblems(e.target.value)} placeholder="Problems found" className="h-8 text-xs" />
                      <Input value={progParts} onChange={(e) => setProgParts(e.target.value)} placeholder="Parts needed" className="h-8 text-xs" />
                    </div>
                    <Button type="button" size="sm" disabled={!progDesc.trim()} onClick={() => progressMut.mutate()}>
                      Log Progress Update
                    </Button>
                  </div>
                ) : null}
                {(detail.progressUpdates ?? []).map((p) => (
                  <div key={p.id} className="rounded-md border p-2.5 text-xs">
                    <div className="flex justify-between font-medium">
                      <span>{p.employeeName ?? 'Technician'} — {p.progressPercent}%</span>
                      <span className="text-muted-foreground">{p.createdAt.slice(0, 16)}</span>
                    </div>
                    <p className="mt-1">{p.workDescription}</p>
                    {p.problemsFound ? <p className="text-amber-700">Issue: {p.problemsFound}</p> : null}
                  </div>
                ))}
              </TabsContent>

              {/* 6. CHECKLIST */}
              <TabsContent value="checklist" className="space-y-3">
                {hasPermission('tasks.update') ? (
                  <div className="flex gap-2">
                    <select
                      value={tplId}
                      onChange={(e) => setTplId(e.target.value)}
                      className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="">Select Checklist Template to Attach</option>
                      {(templatesQuery.data?.data ?? []).map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                    <Button type="button" size="sm" disabled={!tplId} onClick={() => attachChecklistMut.mutate()}>
                      Attach Checklist
                    </Button>
                  </div>
                ) : null}
                {(detail.checklists ?? []).map((cl) => (
                  <div key={cl.id} className="rounded-lg border p-3 space-y-2">
                    <p className="text-xs font-semibold flex items-center gap-1.5">
                      <ClipboardCheck className="h-4 w-4 text-primary" /> {cl.title}
                    </p>
                    {cl.items.map((ci) => (
                      <div key={ci.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs">
                        <span>{ci.title} {ci.isRequired ? <span className="text-destructive">*</span> : null}</span>
                        <div className="flex items-center gap-1">
                          {(['completed', 'not_applicable', 'failed', 'pending'] as const).map((st) => (
                            <Button
                              key={st}
                              type="button"
                              size="sm"
                              variant={ci.status === st ? 'default' : 'outline'}
                              onClick={() => checklistItemMut.mutate({ itemId: ci.id, status: st })}
                              className="h-6 px-2 text-[11px]"
                            >
                              {st === 'not_applicable' ? 'N/A' : st.toUpperCase()}
                            </Button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </TabsContent>

              {/* 7. MATERIALS */}
              <TabsContent value="materials" className="space-y-3">
                {hasPermission('tasks.materials.request') || hasPermission('tasks.update') ? (
                  <div className="rounded-lg border p-3 space-y-2">
                    <p className="text-xs font-semibold uppercase text-muted-foreground flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5" /> Request Spare Parts from Warehouse
                    </p>
                    <div className="grid gap-2 sm:grid-cols-4">
                      <select value={matItemId} onChange={(e) => setMatItemId(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-xs">
                        <option value="">Select Item</option>
                        {(itemsQuery.data?.data ?? []).map((it) => (
                          <option key={it.id} value={it.id}>{it.sku} - {it.name}</option>
                        ))}
                      </select>
                      <select value={matWarehouseId} onChange={(e) => setMatWarehouseId(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-xs">
                        <option value="">Select Warehouse</option>
                        {(warehousesQuery.data?.data ?? []).map((w) => (
                          <option key={w.id} value={w.id}>{w.name}</option>
                        ))}
                      </select>
                      <Input type="number" min="0.1" step="0.5" value={matQty} onChange={(e) => setMatQty(e.target.value)} placeholder="Qty" className="h-8 text-xs" />
                      <Input value={matRemarks} onChange={(e) => setMatRemarks(e.target.value)} placeholder="Remarks" className="h-8 text-xs" />
                    </div>
                    <Button type="button" size="sm" disabled={!matItemId || !matWarehouseId} onClick={() => requestMatMut.mutate()}>
                      Submit Material Request
                    </Button>
                  </div>
                ) : null}

                {(detail.materialRequests ?? []).map((m) => (
                  <div key={m.id} className="rounded-md border p-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium">{m.itemSku} — {m.itemName} ({m.warehouseName})</p>
                      <p className="text-muted-foreground">
                        Req: {m.requestedQty} {m.unitCode} • Issued: {m.issuedQty ?? 0} • Consumed: {m.consumedQty ?? 0} • Returned: {m.returnedQty ?? 0}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">{m.status.toUpperCase()}</Badge>
                      {m.status === 'requested' && hasPermission('tasks.materials.approve') ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => reviewMatMut.mutate({ id: m.id, decision: 'approved' })}>Approve</Button>
                          <Button size="sm" variant="destructive" onClick={() => reviewMatMut.mutate({ id: m.id, decision: 'rejected' })}>Reject</Button>
                        </>
                      ) : null}
                      {['requested', 'approved'].includes(m.status) && hasPermission('tasks.materials.approve') ? (
                        <Button size="sm" onClick={() => issueMatMut.mutate(m.id)}>Issue Stock</Button>
                      ) : null}
                      {m.status === 'issued' ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            consumeMatMut.mutate({
                              id: m.id,
                              consumedQty: Number(m.issuedQty ?? 0),
                              returnedQty: 0,
                            })
                          }
                        >
                          Mark Consumed
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </TabsContent>

              {/* 8. ATTACHMENTS */}
              <TabsContent value="attachments" className="space-y-3">
                {hasPermission('media.upload') ? (
                  <div className="rounded-lg border p-3 space-y-2">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <select
                        value={attMediaCategory}
                        onChange={(e) => setAttMediaCategory(e.target.value as 'task_photo' | 'task_document')}
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        <option value="task_photo">Work Photo (&lt; 500 KB)</option>
                        <option value="task_document">Confidential Report / PDF (&le; 10 MB)</option>
                      </select>
                      <select
                        value={attCategory}
                        onChange={(e) => setAttCategory(e.target.value as (typeof TASK_ATTACHMENT_CATEGORIES)[number])}
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {TASK_ATTACHMENT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>{formatTaskLabel(c)}</option>
                        ))}
                      </select>
                      <Input value={attCaption} onChange={(e) => setAttCaption(e.target.value)} placeholder="Caption" className="h-8 text-xs" />
                    </div>
                    <FileUploadField
                      id="task-attachment-upload"
                      label="Select Photo or Report"
                      accept={attMediaCategory === 'task_photo' ? 'image/jpeg,image/png,image/webp' : '.pdf,.doc,.docx,image/jpeg,image/png'}
                      helperText={attMediaCategory === 'task_photo' ? 'Images must be less than 500 KB' : 'PDF/Doc up to 10 MB; images < 500 KB'}
                      selectedFilename={attFile?.name}
                      onFileSelect={(file) => {
                        if (file && file.type.startsWith('image/') && file.size >= 500 * 1024) {
                          toast.error('Image too large', 'Task photos must be less than 500 KB.');
                          return;
                        }
                        setAttFile(file);
                      }}
                    />
                    <Button type="button" size="sm" disabled={!attFile || uploadingAtt} onClick={() => void handleUploadAttachment()}>
                      <Upload className="h-3.5 w-3.5" /> {uploadingAtt ? 'Uploading...' : 'Upload Attachment'}
                    </Button>
                  </div>
                ) : null}
                <div className="space-y-2">
                  {detail.attachments.map((at) => (
                    <div key={at.id} className="flex items-center justify-between rounded-md border p-2.5 text-xs">
                      <div>
                        <p className="font-medium">{at.originalFilename}</p>
                        <p className="text-muted-foreground">{formatTaskLabel(at.attachmentCategory)} • {at.caption ?? ''}</p>
                      </div>
                      {at.secureUrl ? (
                        <a href={at.secureUrl} target="_blank" rel="noreferrer" className="text-primary underline flex items-center gap-1">
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <Button type="button" size="sm" variant="outline" onClick={() => void handleDownloadSignedAsset(at.mediaAssetId)}>
                          Signed Download
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </TabsContent>

              {/* 9. CUSTOMER CONFIRMATION */}
              <TabsContent value="customer" className="space-y-3">
                {hasPermission('tasks.field_execute') ? (
                  <div className="rounded-lg border p-3 space-y-2">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Input value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="Customer Name *" className="h-8 text-xs" />
                      <Input value={custContact} onChange={(e) => setCustContact(e.target.value)} placeholder="Customer Phone / Email" className="h-8 text-xs" />
                    </div>
                    <label className="flex items-center gap-2 text-xs">
                      <Checkbox checked={custConfirmed} onCheckedChange={(v) => setCustConfirmed(Boolean(v))} />
                      <span>Customer Confirmed Work Completion</span>
                    </label>
                    {custConfirmed ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Input type="number" min={1} max={5} value={custRating} onChange={(e) => setCustRating(e.target.value)} placeholder="Rating 1-5" className="h-8 text-xs" />
                        <Input value={custFeedback} onChange={(e) => setCustFeedback(e.target.value)} placeholder="Customer feedback" className="h-8 text-xs" />
                      </div>
                    ) : (
                      <Input value={custRefusalReason} onChange={(e) => setCustRefusalReason(e.target.value)} placeholder="Reason customer unavailable / refused confirmation *" className="h-8 text-xs" />
                    )}
                    <Button type="button" size="sm" disabled={!custName.trim() || (!custConfirmed && !custRefusalReason.trim())} onClick={() => confMut.mutate()}>
                      Save Customer Confirmation
                    </Button>
                  </div>
                ) : null}
                {(detail.customerConfirmations ?? []).map((c) => (
                  <div key={c.id} className="rounded-md border p-2.5 text-xs">
                    <p className="font-medium">
                      {c.customerName} — {c.confirmed ? 'CONFIRMED' : 'UNAVAILABLE / DECLINED'} {c.rating ? `(${c.rating}/5)` : ''}
                    </p>
                    <p className="text-muted-foreground">{c.feedback || c.unavailableOrRefusedReason || '-'}</p>
                  </div>
                ))}
              </TabsContent>

              {/* 10. COMMENTS */}
              <TabsContent value="comments" className="space-y-3">
                {hasPermission('tasks.update') ? (
                  <div className="space-y-2 rounded-lg border p-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs flex items-center gap-1.5">
                        <MessageSquare className="h-3.5 w-3.5" /> Task Note / Comment
                      </Label>
                      <label className="flex items-center gap-1.5 text-xs">
                        <Checkbox checked={commentInternal} onCheckedChange={(v) => setCommentInternal(Boolean(v))} />
                        <span>Internal Only</span>
                      </label>
                    </div>
                    <div className="flex gap-2">
                      <Input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Write remark or instruction..." className="h-8 text-xs" />
                      <Button type="button" size="sm" disabled={!commentText.trim()} onClick={() => commentMut.mutate()}>
                        <Send className="h-3.5 w-3.5" /> Post
                      </Button>
                    </div>
                  </div>
                ) : null}
                {detail.comments.map((c) => (
                  <div key={c.id} className="rounded-md border p-2.5 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>{c.authorName ?? 'Team Member'} {c.isInternal ? '(Internal)' : '(Customer-Visible)'}</span>
                      <span>{c.createdAt.slice(0, 16)}</span>
                    </div>
                    <p className="mt-1">{c.comment}</p>
                  </div>
                ))}
              </TabsContent>

              {/* 11. ACTIVITY HISTORY */}
              <TabsContent value="history" className="space-y-2">
                {detail.history.map((h) => (
                  <div key={h.id} className="flex items-center justify-between border-b pb-1.5 text-xs">
                    <span>
                      <strong>{h.fromStatus ? `${h.fromStatus} -> ` : ''}{h.toStatus}</strong>
                      {h.changedByName ? ` (${h.changedByName})` : ''} {h.remarks ? `— ${h.remarks}` : ''}
                    </span>
                    <span className="text-muted-foreground">{h.createdAt.slice(0, 16)}</span>
                  </div>
                ))}
                {(auditQuery.data?.data ?? []).map((al) => (
                  <div key={al.id} className="flex items-center justify-between border-b pb-1.5 text-xs text-muted-foreground">
                    <span>[AUDIT] {al.action} {al.actorName ? `by ${al.actorName}` : ''} {al.reason ? `(${al.reason})` : ''}</span>
                    <span>{al.createdAt.slice(0, 16)}</span>
                  </div>
                ))}
              </TabsContent>

              {/* 12. APPROVALS */}
              <TabsContent value="approvals" className="space-y-3">
                {hasPermission('tasks.approve') ? (
                  <div className="rounded-lg border p-3 space-y-2">
                    <p className="text-xs font-semibold uppercase text-muted-foreground flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-primary" /> Supervisor Review &amp; Closure
                    </p>
                    <Input value={approvalRemarks} onChange={(e) => setApprovalRemarks(e.target.value)} placeholder="Review remarks (mandatory if reopening)" className="h-8 text-xs" />
                    <div className="flex gap-2">
                      <Button type="button" size="sm" onClick={() => reviewMut.mutate('approved')}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Close
                      </Button>
                      <Button type="button" size="sm" variant="destructive" disabled={!approvalRemarks.trim()} onClick={() => reviewMut.mutate('reopened')}>
                        Reopen for Rework
                      </Button>
                    </div>
                  </div>
                ) : null}
                {(detail.approvals ?? []).map((ap) => (
                  <div key={ap.id} className="rounded-md border p-2.5 text-xs flex justify-between">
                    <span><strong>{ap.action.toUpperCase()}</strong> by {ap.actorName ?? 'Supervisor'} {ap.remarks ? `— ${ap.remarks}` : ''}</span>
                    <span className="text-muted-foreground">{ap.createdAt.slice(0, 16)}</span>
                  </div>
                ))}
              </TabsContent>
            </Tabs>
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading task details...</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
