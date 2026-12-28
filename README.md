# TableTurn

Restaurant POS API with a multi-tenant data model (Prisma + SQLite) and
role-based access control.

The original Slice 1 endpoints (`/health`, `/menu/import`, `/tab/*`, `/bill/format`,
`/decision-log`, `/gst-rates`) are kept as-is and still use in-memory stores.
The tenant-scoped API (`/me`, `/outlets`, `/stations`, `/staff`) is persisted to
the database and enforces both company isolation and role permissions.

## Setup

```bash
npm install            # also generates Prisma Client (postinstall)
npm run prisma:migrate # applies prisma/migrations to the database
npm run dev            # ts-node src/index.ts
```

Other scripts:

| Script | Purpose |
| --- | --- |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server (`dist/index.js`) |
| `npm test` | Run all Vitest suites, including tenancy/RBAC integration tests |
| `npm run prisma:generate` | Regenerate Prisma Client into `src/generated/prisma` |
| `npm run prisma:migrate` | Apply pending migrations (`prisma migrate deploy`) |

### Database

The database URL comes from `TABLETURN_DATABASE_URL` and defaults to
`file:./prisma/dev.db` (SQLite). A dedicated variable is used so an unrelated
`DATABASE_URL` in the environment cannot redirect this app to another database.

Prisma is configured in `prisma7.config.ts`; the schema lives in
`prisma/schema.prisma` and migrations in `prisma/migrations/`.

```powershell
# Example: use a different SQLite file
$env:TABLETURN_DATABASE_URL = "file:./prisma/dev.db"
npm run prisma:migrate
```

There is no signup/bootstrap endpoint yet. To create the first company and
`OWNER` staff row, use Prisma Client or Prisma Studio against the same database.

## Authentication (stub)

Send the staff row id in the `x-staff-id` header:

```
x-staff-id: <Staff.id>
```

The header is resolved against the `Staff` table on every request and supplies
`companyId`, `outletId`, and `role`. Missing or unknown ids return `401`.
Role or outlet changes saved in the database take effect on the next request.
This is a development stub; replace it with real login/session tokens before
production use.

## Tenant API

All routes below require `x-staff-id` and only ever see the caller's company.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/me` | Current staff identity (`staffId`, `companyId`, `outletId`, `role`, `email`) |
| `GET` | `/outlets` | List outlets in the caller's company (with their stations) |
| `POST` | `/outlets` | Create an outlet (`{ name }`) |
| `GET` | `/outlets/:id` | Get one outlet (with its stations) |
| `PATCH` | `/outlets/:id` | Rename an outlet (`{ name }`) |
| `DELETE` | `/outlets/:id` | Delete an outlet (stations cascade; assigned staff become unassigned) |
| `GET` | `/stations` | List stations; optional `?outletId=` filter |
| `POST` | `/stations` | Create a station (`{ name, outletId }`) |
| `GET` | `/stations/:id` | Get one station |
| `PATCH` | `/stations/:id` | Update `name` and/or move to another `outletId` |
| `DELETE` | `/stations/:id` | Delete a station |
| `GET` | `/staff` | List staff in the caller's company |
| `POST` | `/staff` | Create staff (`{ email, role, outletId? }`) |
| `GET` | `/staff/:id` | Get one staff member |
| `PATCH` | `/staff/:id` | Update `email`, `role`, and/or `outletId` |
| `DELETE` | `/staff/:id` | Delete a staff member |

### Data isolation

Every query and mutation filters on both the record id and the authenticated
`companyId`. A record that belongs to another company is always reported as
`404 Not Found` (`Outlet not found` / `Not found`), never `403`, so ids from
other tenants cannot be probed. A caller's `companyId` is always taken from the
authenticated staff row; `companyId` values in request bodies are ignored.

### Role-permission matrix

| Action | OWNER | MANAGER | STAFF |
| --- | --- | --- | --- |
| Read outlets / stations | Yes | Yes | Assigned outlet only |
| Create / update / delete outlets | Yes | Yes | No (`403`) |
| Create / update / delete stations | Yes | Yes | No (`403`) |
| List staff | Yes | Yes, excludes `OWNER`s | No (`403`) |
| Read a staff member | Yes | Non-`OWNER` only | No (`403`) |
| Create / update / delete staff | Yes | Non-`OWNER` only | No (`403`) |
| Create or promote to `OWNER` | Yes | No (`403`) | No (`403`) |

Additional rules:

- `STAFF` must be assigned to an outlet; creating one without `outletId`, or
  removing a `STAFF` member's outlet, returns `400`.
- `STAFF` reads are limited to their assigned outlet and its stations. A
  same-company outlet they are not assigned to returns `403`; another company's
  outlet returns `404`.
- Deleting an outlet deletes its stations and sets `Staff.outletId` to `NULL`
  (an unassigned `STAFF` member then sees empty lists and `403` on same-company
  outlets/stations).
- `Staff.email` is unique (normalized to trimmed lowercase); duplicates return
  `409`.
- Invalid payloads return `400`; creates return `201`; deletes return `204`.

The permission sets live in `src/services/access-control.service.ts`, the route
guards in `src/auth/middleware.ts`, the tenant-scoped queries in
`src/services/tenancy.service.ts`, and the routes in `src/routes/tenant.routes.ts`.
