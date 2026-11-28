import * as React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastInput {
  variant?: ToastVariant;
  title: string;
  description?: string;
  durationMs?: number;
}

interface ToastItem extends Required<Pick<ToastInput, 'variant' | 'title'>> {
  id: string;
  description?: string;
}

interface ToastContextValue {
  toast: ((input: ToastInput) => void) & {
    success: (title: string, description?: string) => void;
    error: (title: string, description?: string) => void;
    warning: (title: string, description?: string) => void;
    info: (title: string, description?: string) => void;
  };
  dismiss: (id: string) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; icon: React.ComponentType<{ className?: string }>; iconClass: string }
> = {
  success: {
    container: 'border-emerald-200 bg-card text-foreground',
    icon: CheckCircle2,
    iconClass: 'text-emerald-600',
  },
  error: {
    container: 'border-red-200 bg-card text-foreground',
    icon: XCircle,
    iconClass: 'text-red-600',
  },
  warning: {
    container: 'border-amber-200 bg-card text-foreground',
    icon: AlertTriangle,
    iconClass: 'text-amber-600',
  },
  info: {
    container: 'border-sky-200 bg-card text-foreground',
    icon: Info,
    iconClass: 'text-sky-600',
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);

  const dismiss = React.useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = React.useCallback(
    (input: ToastInput) => {
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;
      const item: ToastItem = {
        id,
        variant: input.variant ?? 'info',
        title: input.title,
        description: input.description,
      };
      setToasts((prev) => [...prev.slice(-4), item]);

      const duration = input.durationMs ?? 4500;
      if (duration > 0) {
        window.setTimeout(() => {
          dismiss(id);
        }, duration);
      }
    },
    [dismiss],
  );

  const toast = React.useMemo(() => {
    const fn = (input: ToastInput) => pushToast(input);
    fn.success = (title: string, description?: string) =>
      pushToast({ variant: 'success', title, description });
    fn.error = (title: string, description?: string) =>
      pushToast({ variant: 'error', title, description });
    fn.warning = (title: string, description?: string) =>
      pushToast({ variant: 'warning', title, description });
    fn.info = (title: string, description?: string) =>
      pushToast({ variant: 'info', title, description });
    return fn;
  }, [pushToast]);

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {toasts.map((item) => {
          const style = VARIANT_STYLES[item.variant];
          const Icon = style.icon;
          return (
            <div
              key={item.id}
              role="status"
              className={cn(
                'pointer-events-auto flex items-start gap-3 rounded-lg border p-4 shadow-md transition-all',
                style.container,
              )}
            >
              <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', style.iconClass)} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{item.title}</p>
                {item.description ? (
                  <p className="mt-1 text-xs text-muted-foreground">{item.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="rounded-sm p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = React.useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
