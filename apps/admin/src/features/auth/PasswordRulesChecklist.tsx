import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export function PasswordRulesChecklist({ password }: { password: string }) {
  const rules = [
    { label: 'At least 8 characters', met: password.length >= 8 },
    { label: 'One uppercase letter', met: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', met: /[a-z]/.test(password) },
    { label: 'One number', met: /[0-9]/.test(password) },
    { label: 'One special character', met: /[^A-Za-z0-9]/.test(password) },
  ];

  return (
    <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-2">
      {rules.map((rule) => (
        <div
          key={rule.label}
          className={cn(
            'flex items-center gap-1.5 text-[11px]',
            rule.met ? 'font-medium text-emerald-700' : 'text-muted-foreground',
          )}
        >
          <Check
            className={cn('h-3 w-3 shrink-0', rule.met ? 'opacity-100' : 'opacity-30')}
            aria-hidden="true"
          />
          <span>{rule.label}</span>
        </div>
      ))}
    </div>
  );
}
