# 3. System Architecture

## 3.1 Architecture style
Use a modular monolith initially. It keeps deployment and operations manageable for the current business size while allowing modules to be separated later if scale justifies it.

## 3.2 High-level components

```text
[React + Vite Admin / Employee Web]
                |
             HTTPS
                |
       [Node.js + Express API]
                |
      +---------+----------+
      |         |          |
 [Services] [Drizzle ORM] [Cloudinary SDK]
      |         |          |
 [Business] [PostgreSQL] [Media Assets]
 [Rules]       |
      |     [Migrations via Drizzle Kit]
      |
 [Notifications / Integrations]
      |
 [Email / WhatsApp / FCM / Tally - optional]
```

## 3.3 Frontend
- React, Vite and TypeScript.
- shadcn/ui components styled with Tailwind CSS.
- Lucide React icons.
- Feature-based folder structure.
- API client with centralized error handling.
- Zod schemas for client-side form validation; backend remains authoritative.
- Route guards for user experience, never as the sole security control.
- TanStack Query is recommended for server state; React Hook Form is recommended for forms.

## 3.4 Backend
- Node.js + Express.js + TypeScript.
- Route → controller → service → repository/data-access separation.
- Drizzle ORM for typed SQL access.
- Zod validation at request boundaries.
- Central error middleware.
- Authentication and authorization middleware.
- Structured logging and request correlation IDs.
- OpenAPI documentation.

## 3.5 Database
- PostgreSQL as the primary relational database.
- Drizzle schema definitions in source control.
- Drizzle Kit for migration generation and execution.
- Use transactions for multi-step financial, payroll and inventory operations.
- Add indexes based on query patterns and explain plans.
- Use foreign keys and unique constraints for integrity.

## 3.6 Media storage
- Cloudinary stores image and approved media binaries.
- PostgreSQL stores public ID, secure URL, resource type, format, dimensions, byte size, owner and related entity.
- Upload through a backend-generated signed upload flow or server-side upload.
- Never expose Cloudinary API secret to the browser.
- For confidential documents, confirm Cloudinary product/security configuration meets company policy. Use private/authenticated assets or a dedicated private object-storage service if required.

## 3.7 Suggested monorepo

```text
revotek-erp/
  apps/
    web/                 # React + Vite
    api/                 # Express API
  packages/
    shared/              # shared types and validation (optional)
    config/              # shared lint/tsconfig (optional)
  docs/
  pnpm-workspace.yaml
  package.json
  pnpm-lock.yaml
  .gitignore
  README.md
```

## 3.8 Suggested backend structure

```text
apps/api/src/
  config/
  db/
    schema/
    migrations/
    index.ts
  middleware/
  modules/
    auth/
    users/
    employees/
    attendance/
    leave/
    payroll/
    tasks/
    crm/
    customers/
    elevators/
    documents/
    amc/
    inventory/
    purchases/
    expenses/
    notifications/
    reports/
  integrations/
    cloudinary/
    email/
    whatsapp/
    tally/
  shared/
    errors/
    logger/
    validators/
  app.ts
  server.ts
```

Each module may contain `routes.ts`, `controller.ts`, `service.ts`, `repository.ts`, `schema.ts`, `types.ts` and tests as appropriate.

## 3.9 Suggested frontend structure

```text
apps/web/src/
  app/
    router/
    providers/
  components/
    ui/                  # shadcn/ui
    shared/
    layout/
  features/
    dashboard/
    employees/
    attendance/
    payroll/
    tasks/
    crm/
    customers/
    elevators/
    documents/
    amc/
    inventory/
    purchases/
    expenses/
    reports/
    settings/
  hooks/
  lib/
    api/
    auth/
    utils/
  styles/
  types/
```

## 3.10 Request flow
1. User performs an action in the React application.
2. Frontend calls an HTTPS REST endpoint.
3. Express middleware assigns request ID, authenticates the session/token and checks permission.
4. Request schema validates path, query and body.
5. Controller delegates to a module service.
6. Service applies business rules and uses Drizzle repositories.
7. PostgreSQL transaction commits or rolls back.
8. API returns a consistent response.
9. Frontend updates cached data and displays a toast.

## 3.11 Deployment topology
- Web frontend can be hosted on a static hosting platform/CDN.
- Express API runs on a managed Node.js host or container platform.
- PostgreSQL uses a managed database where possible.
- Cloudinary hosts configured media assets.
- Keep production secrets in hosting secret management, not in Git.
- Separate development, staging and production environments.
