import * as React from 'react';
import {
  Controller,
  type Control,
  type FieldPath,
  type FieldValues,
} from 'react-hook-form';
import { Upload } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { validateUploadFile } from '@/lib/media/cloudinary-upload';
import { cn } from '@/lib/utils';

export function useUnsavedChangesWarning(isDirty: boolean) {
  React.useEffect(() => {
    if (!isDirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);
}

export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-lg border border-border bg-card p-6">
      <div className="border-b border-border pb-3">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {description ? <p className="mt-1 text-xs text-muted-foreground">{description}</p> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

interface BaseFieldProps<T extends FieldValues> {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  required?: boolean;
  helperText?: string;
  className?: string;
  disabled?: boolean;
}

export function TextInputField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  helperText,
  className,
  disabled,
  type = 'text',
  placeholder,
}: BaseFieldProps<T> & { type?: string; placeholder?: string }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <div className={cn('relative space-y-1.5', className)}>
          <Label htmlFor={name}>
            {label}
            {required ? <span className="ml-1 text-destructive">*</span> : null}
          </Label>
          <Input
            id={name}
            type={type}
            placeholder={placeholder}
            disabled={disabled}
            aria-invalid={Boolean(fieldState.error)}
            value={field.value ?? ''}
            onChange={(e) => {
              if (type === 'number') {
                const raw = e.target.value;
                field.onChange(raw === '' ? undefined : Number(raw));
              } else {
                field.onChange(e.target.value);
              }
            }}
            onBlur={field.onBlur}
          />
          {fieldState.error ? (
            <p className="text-xs text-destructive">{fieldState.error.message}</p>
          ) : helperText ? (
            <p className="text-xs text-muted-foreground">{helperText}</p>
          ) : null}
        </div>
      )}
    />
  );
}

export function TextareaField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  helperText,
  className,
  disabled,
  placeholder,
}: BaseFieldProps<T> & { placeholder?: string }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <div className={cn('space-y-1.5 sm:col-span-2', className)}>
          <Label htmlFor={name}>
            {label}
            {required ? <span className="ml-1 text-destructive">*</span> : null}
          </Label>
          <Textarea
            id={name}
            placeholder={placeholder}
            disabled={disabled}
            aria-invalid={Boolean(fieldState.error)}
            value={field.value ?? ''}
            onChange={field.onChange}
            onBlur={field.onBlur}
          />
          {fieldState.error ? (
            <p className="text-xs text-destructive">{fieldState.error.message}</p>
          ) : helperText ? (
            <p className="text-xs text-muted-foreground">{helperText}</p>
          ) : null}
        </div>
      )}
    />
  );
}

export function SelectField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  helperText,
  className,
  disabled,
  placeholder = 'Select an option',
  options,
}: BaseFieldProps<T> & {
  placeholder?: string;
  options: Array<{ label: string; value: string }>;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <div className={cn('relative space-y-1.5', className)}>
          <Label htmlFor={name}>
            {label}
            {required ? <span className="ml-1 text-destructive">*</span> : null}
          </Label>
          <Select
            disabled={disabled}
            value={
              field.value === null || field.value === undefined || field.value === ''
                ? options.some((o) => o.value === '' || o.value === '__none__')
                  ? '__none__'
                  : ''
                : String(field.value)
            }
            onValueChange={(value) => field.onChange(value === '__none__' ? null : value)}
          >
            <SelectTrigger id={name} aria-invalid={Boolean(fieldState.error)}>
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              {options.map((opt) => (
                <SelectItem
                  key={opt.value || '__none__'}
                  value={opt.value === '' ? '__none__' : opt.value}
                >
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {fieldState.error ? (
            <p className="text-xs text-destructive">{fieldState.error.message}</p>
          ) : helperText ? (
            <p className="text-xs text-muted-foreground">{helperText}</p>
          ) : null}
        </div>
      )}
    />
  );
}

export function DatePickerField<T extends FieldValues>(props: BaseFieldProps<T>) {
  return <TextInputField {...props} type="date" />;
}

export function CheckboxField<T extends FieldValues>({
  control,
  name,
  label,
  helperText,
  className,
  disabled,
}: Omit<BaseFieldProps<T>, 'required'>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <div className={cn('relative flex items-start gap-2.5 pt-2', className)}>
          <Checkbox
            id={name}
            disabled={disabled}
            checked={Boolean(field.value)}
            onCheckedChange={(checked) => field.onChange(Boolean(checked))}
          />
          <div className="space-y-1 leading-none">
            <Label htmlFor={name}>{label}</Label>
            {fieldState.error ? (
              <p className="text-xs text-destructive">{fieldState.error.message}</p>
            ) : helperText ? (
              <p className="text-xs text-muted-foreground">{helperText}</p>
            ) : null}
          </div>
        </div>
      )}
    />
  );
}

export function FileUploadField({
  id,
  label,
  accept,
  required,
  helperText,
  error,
  onFileSelect,
  selectedFilename,
}: {
  id: string;
  label: string;
  accept?: string;
  required?: boolean;
  helperText?: string;
  error?: string;
  selectedFilename?: string;
  onFileSelect: (file: File | null) => void;
}) {
  const [sizeError, setSizeError] = React.useState<string | null>(null);
  const displayedError = error ?? sizeError;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required ? <span className="ml-1 text-destructive">*</span> : null}
      </Label>
      <label
        htmlFor={id}
        className="flex cursor-pointer items-center justify-between rounded-md border border-dashed border-border bg-background px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
      >
        <span className="flex items-center gap-2 truncate">
          <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{selectedFilename || 'Choose file to upload...'}</span>
        </span>
        <input
          id={id}
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            if (file) {
              const validationError = validateUploadFile(file);
              if (validationError) {
                setSizeError(validationError);
                e.target.value = '';
                onFileSelect(null);
                return;
              }
            }
            setSizeError(null);
            onFileSelect(file);
          }}
        />
      </label>
      {displayedError ? (
        <p className="text-xs text-destructive">{displayedError}</p>
      ) : helperText ? (
        <p className="text-xs text-muted-foreground">{helperText}</p>
      ) : null}
    </div>
  );
}
