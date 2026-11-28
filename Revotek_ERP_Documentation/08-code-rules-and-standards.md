# 8. Code Rules and Engineering Standards

## 8.1 General
- Use TypeScript in frontend and backend.
- Enable strict TypeScript settings.
- Avoid `any`; use `unknown` and narrow types when necessary.
- Keep functions small and focused.
- Prefer readable code over clever abstractions.
- Do not duplicate business rules across frontend and backend.
- Backend is the source of truth for permissions, calculations and state transitions.

## 8.2 Package management
- Use pnpm only for package installation and scripts.
- Commit `pnpm-lock.yaml`.
- Do not commit `node_modules`.
- Use workspace dependencies consistently.
- Do not mix npm/yarn lockfiles into the repository.

## 8.3 Naming
- Components and React types: `PascalCase`.
- Variables and functions: `camelCase`.
- Constants: `UPPER_SNAKE_CASE` only for true constants.
- Files: follow one consistent convention; recommended `kebab-case` for general files and `PascalCase.tsx` for React components.
- Database tables and columns: `snake_case`.
- API paths: plural resource names, lowercase and kebab-case where needed.

## 8.4 Frontend rules
- Use functional React components and hooks.
- Keep feature code inside its feature folder.
- Use shared UI components for repeated patterns.
- Use Tailwind utility classes and design tokens; avoid arbitrary one-off styling.
- Use shadcn/ui components as the base.
- Use Lucide React for icons.
- Keep server state in a query/cache layer; avoid duplicating it in local component state.
- Use controlled forms with schema validation.
- Never put secrets in Vite environment variables. Variables prefixed with `VITE_` are public to the browser.
- Do not make direct database calls from the frontend.

## 8.5 Backend rules
- Separate routes, controllers, services and data access.
- Validate params, query and body at every external boundary.
- Use Drizzle ORM for database access.
- Use Drizzle Kit for migrations and schema tooling.
- Use transactions for workflows that must be atomic.
- Centralize error handling.
- Do not expose internal errors to clients.
- Add structured logs without passwords, tokens or unnecessary personal data.
- Keep route handlers thin.

## 8.6 Database rules
- Every schema change must have a migration.
- Use foreign keys and constraints.
- Avoid unbounded text fields where a bounded value is appropriate.
- Use numeric types for money.
- Index foreign keys and frequently filtered columns after query review.
- Avoid N+1 queries.
- Use explicit transactions for stock, payroll and financial postings.
- Do not hard-delete ledger history.

## 8.7 Git workflow
- Use short-lived feature branches.
- Suggested branch names: `feat/employee-management`, `fix/task-status-validation`, `chore/api-logging`.
- Use conventional commit style, for example:
  - `feat: add employee profile`
  - `fix: prevent duplicate check-in`
  - `docs: update API standards`
  - `refactor: separate payroll service`
- Pull requests must include summary, screenshots/API notes, migration notes and tests.
- Require at least one review before merging to the protected main branch.

## 8.8 Code quality
- ESLint and Prettier (or one agreed formatter) must run in CI.
- No committed secrets, debug logs or unused code.
- No `console.log` in production code; use the logger.
- Add tests for business-critical logic.
- Do not disable TypeScript or lint rules without documented justification.

## 8.9 Environment configuration
- Maintain `.env.example` with variable names and safe placeholders only.
- Validate required environment variables at startup.
- Separate development, staging and production secrets.
- Never commit real `.env` files.
- Document all required environment variables.
