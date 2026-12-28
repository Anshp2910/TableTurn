# TableTurn

Restaurant POS API for **Sunset Shacks LLP** (four beach shacks in North Goa),
built with TypeScript and Express 5. It contains two parts:

- **Slice 1 POS flows** (in-memory): menu import and normalization, order-time
  Happy Hour pricing, tabs with part payments, GST calculation, bill formatting,
  and the client decision log.
- **Multi-tenant core** (Prisma + SQLite): companies, outlets, stations, and
  staff persisted to a database, with company isolation and role-based access
  control (`OWNER`, `MANAGER`, `STAFF`).

The Slice 1 endpoints (`/health`, `/menu/import`, `/tab/*`, `/bill/format`,
`/decision-log`, `/gst-rates`) are kept as-is and still use in-memory stores;
their data resets when the server restarts. The tenant-scoped API (`/me`,
`/outlets`, `/stations`, `/staff`) is persisted to the database and enforces
both company isolation and role permissions.

## Tech stack

- Node.js 22+ (verified on Node 26), TypeScript, Express 5
- Prisma 7 with SQLite (`@prisma/adapter-better-sqlite3`)
- Vitest for tests
- Docker (`node:22-bookworm-slim`) for containerized runs

## Setup

```bash
npm install            # also generates Prisma Client (postinstall)
npm run prisma:migrate # applies prisma/migrations to the database
npm run dev            # ts-node src/index.ts
```

The API listens on `http://localhost:3000` by default. A quick check:

```bash
curl http://localhost:3000/health
# {"status":"success","message":"API is healthy"}
```

Other scripts:

| Script | Purpose |
| --- | --- |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server (`dist/index.js`) |
| `npm test` | Run all Vitest suites, including tenancy/RBAC integration tests |
| `npm run prisma:generate` | Regenerate Prisma Client into `src/generated/prisma` |
| `npm run prisma:migrate` | Apply pending migrations (`prisma migrate deploy`) |

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `TABLETURN_DATABASE_URL` | `file:./prisma/dev.db` | SQLite database used by the app and by Prisma CLI commands |
| `PORT` | `3000` | HTTP port for `npm run dev` and `npm start` |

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

The schema defines `Company`, `Outlet`, `Station`, and `Staff` (with the
`StaffRole` enum: `OWNER`, `MANAGER`, `STAFF`).

There is no signup/bootstrap endpoint yet. To create the first company and
`OWNER` staff row, use Prisma Client or Prisma Studio against the same database.

### Docker

The image applies pending migrations on start and then runs the compiled server.

```bash
docker build -t tableturn .
docker run --rm -p 3000:3000 \
  -v tableturn-data:/data \
  -e TABLETURN_DATABASE_URL=file:/data/tableturn.db \
  tableturn
```

Mount a volume at `/data` and point `TABLETURN_DATABASE_URL` at it to keep data
across container restarts; without it, the default SQLite file lives inside the
container and is discarded with the container.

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

Only the tenant-scoped routes below use this header. Slice 1 routes are not
authenticated and not tenant-scoped.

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

## Slice 1 API (in-memory)

These endpoints implement the approved Slice 1 design and client business rules
(see `docs/design-document.md` and `DECISION_LOG.md`). They are not
tenant-scoped, do not require `x-staff-id`, and store data in memory per server
process.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/` | API banner (`TableTurn API`) |
| `GET` | `/health` | Health check |
| `POST` | `/menu/import` | Import an array of menu rows; normalizes outlets/stations, flags `MRP`/blank prices, computes Happy Hour prices, and returns normalized items plus Markdown/CSV reports |
| `POST` | `/tab/create` | Create a tab (`{ locationId, tableOrBedRef }`) |
| `POST` | `/tab/items` | Add items (`{ tabId, items: [{ menuItemId, quantity, orderedAt }] }`); Happy Hour eligibility is locked per item at `orderedAt` |
| `POST` | `/tab/pay` | Record a partial or full card payment (`{ tabId, amount }`); part payments keep the tab `OPEN` with a balance due |
| `GET` | `/tab/:tabId` | Tab details with items, totals, the single combined GST line, and the internal GST breakdown |
| `GET` | `/decision-log` | Client decision log (`D-001` to `D-010`) |
| `GET` | `/gst-rates` | Configured GST rates (food 5%, bar 18%, beach rentals 18%) |
| `POST` | `/bill/format` | Format the GST line for a list of items (`{ items, billLayout? }`) |

## Testing

```bash
npm test
```

The suite has 121 tests across 4 test files:

- `src/tests/tenancy-rbac.test.ts` — 36 HTTP integration tests that start the
  Express app on an ephemeral port against a temporary SQLite database (created
  with `prisma migrate deploy`). They cover cross-company isolation, the full
  role × permission matrix, MANAGER/OWNER restrictions, STAFF outlet assignment,
  validation, and foreign-key behaviour. The developer database is not touched.
- `src/tests/menu-import.test.ts`, `src/tests/tax-calculation.test.ts`, and
  `src/tests/slice1.test.ts` — service-level tests for menu import
  normalization, GST/Happy Hour calculations, tabs, and payments.

## Project structure

```
src/
  index.ts                     createApp(), Slice 1 routes, error handler
  auth/                        x-staff-id authentication stub and permission guard
  db/prisma.ts                 Prisma client factory (better-sqlite3 adapter)
  http/errors.ts               HttpError and Express error handler
  routes/tenant.routes.ts      /me, /outlets, /stations, /staff
  services/
    access-control.service.ts  role-to-permission map
    tenancy.service.ts         tenant-scoped queries and validation
    menu-import.service.ts     Slice 1 menu normalization and reports
    tax-calculation.service.ts GST calculation and bill formatting
    tab.service.ts             Slice 1 tabs, orders, payments
  models/                      Slice 1 domain types
  tests/                       Vitest suites
prisma/
  schema.prisma                Company, Outlet, Station, Staff
  migrations/                  SQL migrations
prisma7.config.ts              Prisma CLI configuration
Dockerfile
```

## Documentation

- `docs/design-document.md` — approved Slice 1 design, data model, and business rules
- `DECISION_LOG.md` — client decisions and working assumptions (`D-001` to `D-010`)
- `docs/week-1-completion.md` — Week 1 requirements and design approval summary
- `docs/menu-import-report.md` / `.csv` — sample menu import report
- `docs/sample-tab-bill.md` / `.html` — sample formatted tab bill

## Known limitations

- Authentication is the `x-staff-id` development stub described above; there is
  no login, session, or token flow yet.
- Slice 1 endpoints use in-memory stores that are shared by all callers, reset
  on restart, and are not tenant-scoped.
- There is no signup/bootstrap endpoint for creating the first company and owner.
- SQLite is intended for local and single-instance use; a production deployment
  would move to a networked database.
