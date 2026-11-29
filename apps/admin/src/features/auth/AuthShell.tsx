import * as React from 'react';
import { Building2, CheckCircle2, ShieldCheck } from 'lucide-react';

interface AuthShellProps {
  children: React.ReactNode;
}

const HIGHLIGHTS = [
  {
    title: 'AMC & Field Service Dispatch',
    description: 'Track scheduled maintenance visits, elevators, and site service history.',
  },
  {
    title: 'Inventory, Purchases & Billing',
    description: 'Manage warehouse stock ledgers, supplier POs, and GST commercial documents.',
  },
  {
    title: 'Role-Based Security & Audit',
    description: 'Granular RBAC permissions, encrypted sessions, and complete activity logs.',
  },
] as const;

export function AuthShell({ children }: AuthShellProps) {
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-12">
      {/* Left corporate brand panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0D2C54] via-[#123B70] to-[#1A4B8C] p-10 text-white lg:col-span-5 lg:flex xl:p-12">
        {/* Subtle architectural grid overlay */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="revotek-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="currentColor" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#revotek-grid)" />
        </svg>

        {/* Soft top-right ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-sky-400/15 blur-3xl"
        />

        {/* Brand header */}
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20 backdrop-blur-sm">
            <Building2 className="h-6 w-6 text-white" aria-hidden="true" />
          </div>
          <div>
            <p className="text-base font-bold tracking-wide text-white">REVOTEK ELEVATORS</p>
            <p className="text-xs font-medium text-sky-100/80">Enterprise Resource Planning</p>
          </div>
        </div>

        {/* Core positioning */}
        <div className="relative z-10 my-auto py-10">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-sky-100">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Admin & Operations Portal
          </span>

          <h1 className="mt-5 text-3xl font-bold leading-tight tracking-tight text-white xl:text-[34px]">
            Precision operations for every site and floor.
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-sky-100/80">
            A unified workspace for Revotek Elevators teams to coordinate service operations,
            commercial workflows, HR, and finance.
          </p>

          <ul className="mt-8 space-y-4">
            {HIGHLIGHTS.map((item) => (
              <li key={item.title} className="flex items-start gap-3">
                <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-sky-100">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-sky-100/75">
                    {item.description}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Quiet footer */}
        <div className="relative z-10 border-t border-white/15 pt-5 text-xs text-sky-100/70">
          <p>&copy; {new Date().getFullYear()} Revotek Elevators. Internal Operations Platform.</p>
        </div>
      </aside>

      {/* Right form panel */}
      <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10 sm:px-8 lg:col-span-7">
        {/* Compact brand bar on mobile/tablet */}
        <div className="mb-6 flex items-center gap-3 lg:hidden">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-foreground">
              Revotek Elevators ERP
            </p>
            <p className="text-xs text-muted-foreground">Admin Web Panel</p>
          </div>
        </div>

        <div className="w-full max-w-[420px]">
          <div className="rounded-xl border border-border bg-card p-7 shadow-[0_8px_30px_rgb(15,23,42,0.06)] sm:p-8">
            {children}
          </div>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Protected by encrypted session cookies &amp; audit logging. Need access? Contact your
            system administrator.
          </p>
        </div>
      </main>
    </div>
  );
}
