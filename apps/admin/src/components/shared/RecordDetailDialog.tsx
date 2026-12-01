import * as React from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface RecordDetailField {
  label: string;
  value: React.ReactNode;
  span?: 1 | 2;
}

export interface RecordDetailSection {
  title: string;
  fields: RecordDetailField[];
}

export interface RecordDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  sections: RecordDetailSection[];
  children?: React.ReactNode;
  maxWidthClassName?: string;
}

export function RecordDetailDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  badge,
  sections,
  children,
  maxWidthClassName = 'sm:max-w-2xl',
}: RecordDetailDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`${maxWidthClassName} max-h-[85vh] overflow-y-auto`}>
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle>{title}</DialogTitle>
              {subtitle ? <DialogDescription className="mt-1">{subtitle}</DialogDescription> : null}
            </div>
            {badge ?? null}
          </div>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {sections.map((section) => (
            <div key={section.title} className="rounded-lg border border-border bg-muted/20 p-4">
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {section.title}
              </h4>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                {section.fields.map((field) => (
                  <div key={field.label} className={field.span === 2 ? 'sm:col-span-2' : undefined}>
                    <dt className="text-xs font-medium text-muted-foreground">{field.label}</dt>
                    <dd className="mt-0.5 text-sm text-foreground break-words">
                      {field.value === null || field.value === undefined || field.value === ''
                        ? '—'
                        : field.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
          {children}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
