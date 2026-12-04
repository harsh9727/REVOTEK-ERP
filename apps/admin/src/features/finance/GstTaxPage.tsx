import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Info, Plus } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatInr, hasAnyPerm } from './finance-helpers';

interface GstTaxRate {
  id: string;
  hsnSacCode: string;
  description: string;
  gstRatePercent: string;
  cgstPercent: string;
  sgstPercent: string;
  igstPercent: string;
  effectiveFrom: string;
}

interface GstSummaryResp {
  filingNotice: string;
  summary: {
    outputTaxable: number;
    outputCgst: number;
    outputSgst: number;
    outputIgst: number;
    outputGstTotal: number;
    inputTaxable: number;
    inputGstTotal: number;
    netGstPayable: number;
  };
  gstr1SalesRows: Array<{ documentNumber: string; issueDate: string; customerName: string; customerGstin: string | null; subtotalAmount: string; cgstAmount: string; sgstAmount: string; igstAmount: string; totalAmount: string }>;
  gstr3bPurchaseRows: Array<{ invoiceNumber: string; invoiceDate: string; supplierName: string; supplierGstin: string | null; subtotalAmount: string; taxAmount: string; totalAmount: string }>;
}

export function GstTaxPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openRate, setOpenRate] = React.useState(false);
  const [hsn, setHsn] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [rate, setRate] = React.useState('18');
  const [tab, setTab] = React.useState<'gstr1' | 'gstr3b' | 'rates'>('gstr1');

  const summaryQuery = useQuery({
    queryKey: ['finance', 'gst', 'summary'],
    queryFn: () => apiGet<GstSummaryResp>('/finance/gst/summary'),
  });
  const ratesQuery = useQuery({
    queryKey: ['finance', 'gst', 'rates'],
    queryFn: () => apiGet<GstTaxRate[]>('/finance/gst/rates'),
  });

  const createRateMutation = useMutation({
    mutationFn: () =>
      apiPost('/finance/gst/rates', {
        hsnSacCode: hsn,
        description: desc,
        gstRatePercent: Number(rate),
        effectiveFrom: new Date().toISOString().slice(0, 10),
      }),
    onSuccess: () => {
      toast.success('HSN/SAC GST rate saved');
      setOpenRate(false);
      setHsn('');
      setDesc('');
      void queryClient.invalidateQueries({ queryKey: ['finance', 'gst'] });
    },
    onError: (err) => toast.error('Failed to add GST rate', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['finance.gst.manage', 'expenses.approve']);
  const s = summaryQuery.data?.data?.summary;

  const rateCols: DataTableColumn<GstTaxRate>[] = [
    { key: 'hsnSacCode', header: 'HSN / SAC', exportValue: (r) => r.hsnSacCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.hsnSacCode}</span> },
    { key: 'description', header: 'Supply Description', exportValue: (r) => r.description, render: (r) => r.description },
    { key: 'gstRatePercent', header: 'GST %', exportValue: (r) => r.gstRatePercent, render: (r) => <span className="font-mono text-xs">{r.gstRatePercent}%</span> },
    { key: 'cgstPercent', header: 'CGST / SGST / IGST', exportValue: (r) => `${r.cgstPercent}/${r.sgstPercent}/${r.igstPercent}`, render: (r) => <span className="font-mono text-xs">{r.cgstPercent}% + {r.sgstPercent}% | {r.igstPercent}%</span> },
    { key: 'effectiveFrom', header: 'Effective From', exportValue: (r) => r.effectiveFrom, render: (r) => <span className="font-mono text-xs">{r.effectiveFrom}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="GST & Tax Management"
        description="Output GST (Sales Invoices), Input GST Credit (Supplier Bills), HSN/SAC rate masters, and GSTR-1 / GSTR-3B reconciliation data preparation."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setOpenRate(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Add HSN / SAC Rate
            </Button>
          ) : null
        }
      />

      {summaryQuery.data?.data?.filingNotice && (
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
            <Info className="h-4 w-4 text-primary" />
            <span>{summaryQuery.data.data.filingNotice}</span>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Output GST (Sales)</p><p className="font-mono text-lg font-bold">{formatInr(s?.outputGstTotal ?? 0)}</p><p className="text-[11px] text-muted-foreground">Taxable: {formatInr(s?.outputTaxable ?? 0)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Input Tax Credit (Purchases)</p><p className="font-mono text-lg font-bold">{formatInr(s?.inputGstTotal ?? 0)}</p><p className="text-[11px] text-muted-foreground">Taxable: {formatInr(s?.inputTaxable ?? 0)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">CGST / SGST / IGST Out</p><p className="font-mono text-xs font-semibold">{formatInr(s?.outputCgst ?? 0)} / {formatInr(s?.outputSgst ?? 0)} / {formatInr(s?.outputIgst ?? 0)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Net GST Liability</p><p className="font-mono text-lg font-bold text-primary">{formatInr(s?.netGstPayable ?? 0)}</p></CardContent></Card>
      </div>

      <div className="flex gap-2">
        <Button type="button" variant={tab === 'gstr1' ? 'default' : 'outline'} onClick={() => setTab('gstr1')}>GSTR-1 Sales Data</Button>
        <Button type="button" variant={tab === 'gstr3b' ? 'default' : 'outline'} onClick={() => setTab('gstr3b')}>GSTR-3B Input Bills</Button>
        <Button type="button" variant={tab === 'rates' ? 'default' : 'outline'} onClick={() => setTab('rates')}>HSN / SAC Rates</Button>
      </div>

      {tab === 'gstr1' && (
        <DataTable
          data={(summaryQuery.data?.data?.gstr1SalesRows ?? []).map((r, i) => ({ ...r, id: r.documentNumber || String(i) }))}
          columns={[
            { key: 'documentNumber', header: 'Invoice #', exportValue: (r) => r.documentNumber, render: (r) => <span className="font-mono text-xs">{r.documentNumber}</span> },
            { key: 'issueDate', header: 'Date', exportValue: (r) => r.issueDate, render: (r) => <span className="font-mono text-xs">{r.issueDate}</span> },
            { key: 'customerName', header: 'Customer', exportValue: (r) => r.customerName, render: (r) => r.customerName },
            { key: 'customerGstin', header: 'Customer GSTIN', exportValue: (r) => r.customerGstin ?? 'Unregistered', render: (r) => r.customerGstin || 'Unregistered' },
            { key: 'subtotalAmount', header: 'Taxable', exportValue: (r) => r.subtotalAmount, render: (r) => <span className="font-mono text-xs">{formatInr(r.subtotalAmount)}</span> },
            { key: 'totalAmount', header: 'Invoice Total', exportValue: (r) => r.totalAmount, render: (r) => <span className="font-mono text-xs font-semibold">{formatInr(r.totalAmount)}</span> },
          ]}
          isLoading={summaryQuery.isLoading}
          exportFilename="revotek-gstr1-preparation"
          emptyTitle="No taxable sales invoices"
        />
      )}

      {tab === 'gstr3b' && (
        <DataTable
          data={(summaryQuery.data?.data?.gstr3bPurchaseRows ?? []).map((r, i) => ({ ...r, id: r.invoiceNumber || String(i) }))}
          columns={[
            { key: 'invoiceNumber', header: 'Bill #', exportValue: (r) => r.invoiceNumber, render: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span> },
            { key: 'invoiceDate', header: 'Date', exportValue: (r) => r.invoiceDate, render: (r) => <span className="font-mono text-xs">{r.invoiceDate}</span> },
            { key: 'supplierName', header: 'Supplier', exportValue: (r) => r.supplierName, render: (r) => r.supplierName },
            { key: 'supplierGstin', header: 'GSTIN', exportValue: (r) => r.supplierGstin ?? '—', render: (r) => r.supplierGstin || '—' },
            { key: 'taxAmount', header: 'Input GST', exportValue: (r) => r.taxAmount, render: (r) => <span className="font-mono text-xs font-semibold">{formatInr(r.taxAmount)}</span> },
          ]}
          isLoading={summaryQuery.isLoading}
          exportFilename="revotek-gstr3b-input-tax"
          emptyTitle="No supplier input GST bills"
        />
      )}

      {tab === 'rates' && (
        <DataTable
          data={ratesQuery.data?.data ?? []}
          columns={rateCols}
          isLoading={ratesQuery.isLoading}
          exportFilename="revotek-gst-hsn-rates"
          emptyTitle="No GST rates defined"
        />
      )}

      <Dialog open={openRate} onOpenChange={setOpenRate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Versioned HSN / SAC Rate</DialogTitle>
            <DialogDescription>CGST, SGST, and IGST splits are calculated automatically.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="HSN / SAC Code (e.g. 9987)" value={hsn} onChange={(e) => setHsn(e.target.value)} />
            <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} />
            <input type="number" className="w-full rounded-md border px-3 py-2 text-sm" placeholder="GST Rate % (e.g. 18)" value={rate} onChange={(e) => setRate(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpenRate(false)}>Cancel</Button>
            <Button type="button" disabled={!hsn.trim() || !desc.trim() || createRateMutation.isPending} onClick={() => createRateMutation.mutate()}>Save Rate</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
