import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  RECURRENCE_FREQUENCIES,
  TASK_CATEGORIES,
  TASK_TYPES,
  type ChecklistTemplateDto,
  type CustomerItem,
  type EmployeeItem,
  type FieldTeamDto,
  type RecurringTaskRuleDto,
  type SiteItem,
  type TaskCustomTypeDto,
  type TaskPerformanceAnalyticsItem,
  type TaskReportResult,
} from '@revotek/shared';
import { Download, Play, Plus, RefreshCw } from 'lucide-react';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { exportRowsToCsv, exportRowsToExcel } from '@/lib/export/table-export';

export function RecurringTasksView() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [title, setTitle] = React.useState('');
  const [taskType, setTaskType] = React.useState('amc_service');
  const [frequency, setFrequency] = React.useState('monthly');
  const [startDate, setStartDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [customerId, setCustomerId] = React.useState('');
  const [siteId, setSiteId] = React.useState('');

  const rulesQuery = useQuery({
    queryKey: ['tasks', 'recurring-rules'],
    queryFn: () => apiGet<RecurringTaskRuleDto[]>('/tasks/recurring-rules'),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });
  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites', 'lookup'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites'),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiPost('/tasks/recurring-rules', {
        title,
        taskCategory: taskType === 'amc_service' ? 'field_service' : 'office',
        taskType,
        priority: 'normal',
        frequency,
        startDate,
        customerId: customerId || null,
        siteId: siteId || null,
      }),
    onSuccess: () => {
      toast.success('Recurring rule created');
      setTitle('');
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'recurring-rules'] });
    },
    onError: (e) => toast.error('Rule failed', e.message),
  });

  const runMut = useMutation({
    mutationFn: () => apiPost<{ generatedCount: number }>('/tasks/recurring-rules/run', {}),
    onSuccess: (res) => {
      toast.success('AMC & Recurring Tasks Synced', `${res.data.generatedCount} task(s) generated.`);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'recurring-rules'] });
    },
    onError: (e) => toast.error('Generation failed', e.message),
  });

  return (
    <div className="space-y-4">
      {hasPermission('tasks.recurring.manage') ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-sm">
              <span>Create Recurring / AMC Task Rule</span>
              <Button type="button" size="sm" onClick={() => runMut.mutate()} disabled={runMut.isPending}>
                <Play className="h-3.5 w-3.5" /> Generate Due AMC &amp; Recurring Tasks
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-6">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Rule title *" className="h-8 text-xs sm:col-span-2" />
            <select value={taskType} onChange={(e) => setTaskType(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-xs">
              {TASK_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ').toUpperCase()}</option>)}
            </select>
            <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-xs">
              {RECURRENCE_FREQUENCIES.map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}
            </select>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-8 text-xs" />
            <Button type="button" size="sm" disabled={!title.trim()} onClick={() => createMut.mutate()}>
              <Plus className="h-3.5 w-3.5" /> Add Rule
            </Button>
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-xs sm:col-span-3">
              <option value="">Customer (Optional)</option>
              {(customersQuery.data?.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
            </select>
            <select value={siteId} onChange={(e) => setSiteId(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-xs sm:col-span-3">
              <option value="">Site (Optional)</option>
              {(sitesQuery.data?.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.siteName}</option>)}
            </select>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="p-0">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0B2545] text-white uppercase text-[11px]">
              <tr>
                <th className="px-3 py-2.5">Rule Title</th>
                <th className="px-3 py-2.5">Frequency</th>
                <th className="px-3 py-2.5">Customer / Site</th>
                <th className="px-3 py-2.5">Next Run</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(rulesQuery.data?.data ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-medium">{r.title}</td>
                  <td className="px-3 py-2">{r.frequency.toUpperCase()}</td>
                  <td className="px-3 py-2">{r.customerName ?? '-'} / {r.siteName ?? '-'}</td>
                  <td className="px-3 py-2 font-mono">{r.nextRunDate}</td>
                  <td className="px-3 py-2">
                    <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'ACTIVE' : 'PAUSED'}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

export function TaskChecklistsView() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [name, setName] = React.useState('');
  const [taskType, setTaskType] = React.useState('inspection');
  const [itemsText, setItemsText] = React.useState('Visual Inspection\nSafety Verification\nFinal Sign-off');

  const tplQuery = useQuery({
    queryKey: ['tasks', 'checklist-templates'],
    queryFn: () => apiGet<ChecklistTemplateDto[]>('/tasks/checklist-templates'),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiPost('/tasks/checklist-templates', {
        name,
        taskType,
        isDefault: false,
        items: itemsText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .map((title) => ({ title, isRequired: true, requiresPhoto: false })),
      }),
    onSuccess: () => {
      toast.success('Checklist template created');
      setName('');
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'checklist-templates'] });
    },
    onError: (e) => toast.error('Creation failed', e.message),
  });

  return (
    <div className="space-y-4">
      {hasPermission('tasks.checklists.manage') ? (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">New Checklist Template</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Template Name" className="h-8 text-xs" />
              <select value={taskType} onChange={(e) => setTaskType(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-xs">
                {TASK_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ').toUpperCase()}</option>)}
              </select>
            </div>
            <textarea
              value={itemsText}
              onChange={(e) => setItemsText(e.target.value)}
              rows={3}
              className="w-full rounded-md border border-input bg-background p-2 text-xs"
              placeholder="One checklist step per line"
            />
            <Button type="button" size="sm" disabled={!name.trim()} onClick={() => createMut.mutate()}>
              <Plus className="h-3.5 w-3.5" /> Save Checklist Template
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {(tplQuery.data?.data ?? []).map((tpl) => (
          <Card key={tpl.id}>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-sm">
                <span>{tpl.name}</span>
                <Badge variant="outline">{tpl.taskType.replace(/_/g, ' ').toUpperCase()}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs space-y-1">
              <p className="text-muted-foreground">{tpl.items.length} inspection checkpoints</p>
              <ul className="list-disc pl-4 max-h-40 overflow-y-auto space-y-0.5">
                {tpl.items.map((i) => <li key={i.id}>{i.title}</li>)}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

const REPORT_TYPES = [
  'monthly', 'daily', 'weekly', 'employee_wise', 'department_wise', 'pending', 'overdue',
  'completed', 'field_work', 'technician_visits', 'amc_visits', 'emergency_breakdowns',
  'material_consumption', 'customer_confirmations', 'response_time', 'resolution_time',
] as const;

export function TaskReportsAndAnalyticsView() {
  const [reportType, setReportType] = React.useState<(typeof REPORT_TYPES)[number]>('monthly');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');

  const reportQuery = useQuery({
    queryKey: ['tasks', 'reports', reportType, fromDate, toDate],
    queryFn: () =>
      apiGet<TaskReportResult>('/tasks/reports/summary', {
        reportType,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }),
  });
  const perfQuery = useQuery({
    queryKey: ['tasks', 'analytics', 'performance'],
    queryFn: () => apiGet<TaskPerformanceAnalyticsItem[]>('/tasks/analytics/performance'),
  });

  const rep = reportQuery.data?.data;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm">Task &amp; Field Service Operational Reports</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as (typeof REPORT_TYPES)[number])}
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              >
                {REPORT_TYPES.map((rt) => (
                  <option key={rt} value={rt}>{rt.replace(/_/g, ' ').toUpperCase()}</option>
                ))}
              </select>
              <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-8 w-36 text-xs" />
              <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-8 w-36 text-xs" />
              <Button type="button" size="sm" variant="outline" onClick={() => void reportQuery.refetch()}>
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
              {rep ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      exportRowsToCsv<Record<string, string | number | boolean | null>>(
                        `revotek-task-${reportType}`,
                        rep.columns.map((c) => ({ key: c.key, header: c.header, getValue: (r) => r[c.key] })),
                        rep.rows,
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" /> CSV
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      void exportRowsToExcel<Record<string, string | number | boolean | null>>(
                        `revotek-task-${reportType}`,
                        reportType,
                        rep.columns.map((c) => ({ key: c.key, header: c.header, getValue: (r) => r[c.key] })),
                        rep.rows,
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" /> Excel
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {rep ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B2545] text-white uppercase text-[11px]">
                  <tr>
                    {rep.columns.map((c) => <th key={c.key} className="px-3 py-2.5">{c.header}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rep.rows.length === 0 ? (
                    <tr><td colSpan={rep.columns.length} className="px-3 py-6 text-center text-muted-foreground">No records for selected criteria.</td></tr>
                  ) : (
                    rep.rows.slice(0, 100).map((row, idx) => (
                      <tr key={idx} className="hover:bg-muted/30">
                        {rep.columns.map((c) => <td key={c.key} className="px-3 py-2">{String(row[c.key] ?? '-')}</td>)}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Employee Performance &amp; Blocker-Adjusted Analytics</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B2545] text-white uppercase text-[11px]">
                <tr>
                  <th className="px-3 py-2.5">Employee</th>
                  <th className="px-3 py-2.5">Dept</th>
                  <th className="px-3 py-2.5 text-right">Assigned</th>
                  <th className="px-3 py-2.5 text-right">Done</th>
                  <th className="px-3 py-2.5 text-right">Overdue</th>
                  <th className="px-3 py-2.5 text-right">Field Visits</th>
                  <th className="px-3 py-2.5 text-right">AMC Done</th>
                  <th className="px-3 py-2.5 text-right">Rating</th>
                  <th className="px-3 py-2.5 text-right">External Blockers</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(perfQuery.data?.data ?? []).map((p) => (
                  <tr key={p.employeeId}>
                    <td className="px-3 py-2 font-medium">{p.employeeCode} — {p.employeeName}</td>
                    <td className="px-3 py-2">{p.departmentName}</td>
                    <td className="px-3 py-2 text-right">{p.totalAssigned}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{p.completed}</td>
                    <td className="px-3 py-2 text-right text-red-600">{p.overdue}</td>
                    <td className="px-3 py-2 text-right">{p.fieldVisitsCompleted}</td>
                    <td className="px-3 py-2 text-right">{p.amcVisitsCompleted}</td>
                    <td className="px-3 py-2 text-right">{p.avgCustomerRating ?? '-'}</td>
                    <td className="px-3 py-2 text-right text-amber-700">{p.externalBlockerDelays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function TaskSettingsAndTeamsView() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [teamName, setTeamName] = React.useState('');
  const [typeName, setTypeName] = React.useState('');
  const [typeCategory, setTypeCategory] = React.useState<(typeof TASK_CATEGORIES)[number]>('field_service');
  const [leaderId, setLeaderId] = React.useState('');

  const teamsQuery = useQuery({
    queryKey: ['tasks', 'teams'],
    queryFn: () => apiGet<FieldTeamDto[]>('/tasks/teams'),
  });
  const typesQuery = useQuery({
    queryKey: ['tasks', 'custom-types'],
    queryFn: () => apiGet<TaskCustomTypeDto[]>('/tasks/custom-types'),
  });
  const empsQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const addTeamMut = useMutation({
    mutationFn: () =>
      apiPost('/tasks/teams', {
        name: teamName,
        teamLeaderEmployeeId: leaderId || null,
        memberEmployeeIds: leaderId ? [leaderId] : [],
      }),
    onSuccess: () => {
      toast.success('Field team created');
      setTeamName('');
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'teams'] });
    },
    onError: (e) => toast.error('Team creation failed', e.message),
  });

  const addTypeMut = useMutation({
    mutationFn: () =>
      apiPost('/tasks/custom-types', {
        name: typeName,
        category: typeCategory,
      }),
    onSuccess: () => {
      toast.success('Custom task type added');
      setTypeName('');
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'custom-types'] });
    },
    onError: (e) => toast.error('Creation failed', e.message),
  });

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">Field Service Teams</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Team name (e.g., Ahmedabad AMC Squad)" className="h-8 text-xs" />
            <select value={leaderId} onChange={(e) => setLeaderId(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-xs">
              <option value="">Team Leader</option>
              {(empsQuery.data?.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </select>
            <Button type="button" size="sm" disabled={!teamName.trim()} onClick={() => addTeamMut.mutate()}>Add</Button>
          </div>
          {(teamsQuery.data?.data ?? []).map((t) => (
            <div key={t.id} className="rounded-md border p-2 text-xs flex justify-between">
              <span><strong>{t.name}</strong> ({t.teamLeaderName ?? 'No Leader'})</span>
              <Badge variant="outline">{t.members.length} members</Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">Custom Task Types</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input value={typeName} onChange={(e) => setTypeName(e.target.value)} placeholder="Custom Task Type Name" className="h-8 text-xs" />
            <select value={typeCategory} onChange={(e) => setTypeCategory(e.target.value as (typeof TASK_CATEGORIES)[number])} className="h-8 rounded-md border border-input bg-background px-2 text-xs">
              {TASK_CATEGORIES.map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
            </select>
            <Button type="button" size="sm" disabled={!typeName.trim()} onClick={() => addTypeMut.mutate()}>Add</Button>
          </div>
          {(typesQuery.data?.data ?? []).map((ct) => (
            <div key={ct.id} className="rounded-md border p-2 text-xs flex justify-between">
              <span><strong>{ct.name}</strong></span>
              <Badge variant="outline">{ct.category.toUpperCase()}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
