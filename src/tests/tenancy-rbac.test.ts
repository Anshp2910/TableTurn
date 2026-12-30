/**
 * Multi-tenant isolation + RBAC integration tests.
 *
 * Runs the real Prisma migrations against a throwaway SQLite database, starts
 * the real Express app (createApp) on an ephemeral port, and exercises the
 * tenant API over HTTP with `x-staff-id` authentication.
 */

import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { createApp } from "../index";
import { createPrismaClient } from "../db/prisma";
import type { PrismaClient, StaffRole } from "../generated/prisma/client";
import {
  ALL_PERMISSIONS,
  ROLE_PERMISSIONS,
  type Permission,
} from "../services/access-control.service";

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

let server!: Server;
let prisma!: PrismaClient;
let baseUrl = "";
let tempDir = "";

interface SeedIds {
  companyAId: string;
  companyBId: string;
  outletA1Id: string;
  outletA2Id: string;
  outletB1Id: string;
  stationA1Id: string;
  stationA2Id: string;
  stationB1Id: string;
  ownerAId: string;
  managerAId: string;
  staffAId: string;
  staffA2Id: string;
  unassignedStaffAId: string;
  ownerBId: string;
  managerBId: string;
  staffBId: string;
}

let seed!: SeedIds;

function findProjectRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    if (existsSync(path.join(dir, "prisma", "schema.prisma"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error("Could not locate the TableTurn project root");
}

function runMigrateDeploy(databaseUrl: string, projectRoot: string): void {
  const prismaCli = path.join(
    projectRoot,
    "node_modules",
    "prisma",
    "build",
    "index.js"
  );
  try {
    execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], {
      cwd: projectRoot,
      env: {
        ...process.env,
        TABLETURN_DATABASE_URL: databaseUrl,
        PRISMA_HIDE_UPDATE_MESSAGE: "1",
      },
      stdio: "pipe",
    });
  } catch (err) {
    const failure = err as { stdout?: unknown; stderr?: unknown };
    throw new Error(
      `prisma migrate deploy failed:\n${String(failure.stdout ?? "")}\n${String(
        failure.stderr ?? ""
      )}`
    );
  }
}

interface ApiOptions {
  staffId?: string;
  body?: unknown;
  rawBody?: string;
}

interface ApiResponse {
  status: number;
  body: unknown;
}

async function api(
  method: string,
  routePath: string,
  options: ApiOptions = {}
): Promise<ApiResponse> {
  const headers: Record<string, string> = {};
  if (options.staffId !== undefined) headers["x-staff-id"] = options.staffId;

  let payload: string | undefined;
  if (options.rawBody !== undefined) {
    payload = options.rawBody;
    headers["content-type"] = "application/json";
  } else if (options.body !== undefined) {
    payload = JSON.stringify(options.body);
    headers["content-type"] = "application/json";
  }

  const init: RequestInit = { method, headers };
  if (payload !== undefined) init.body = payload;

  const response = await fetch(`${baseUrl}${routePath}`, init);
  const text = await response.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, body: parsed };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function errorOf(body: unknown): string {
  const value = asRecord(body)["error"];
  return typeof value === "string" ? value : "";
}

function namesOf(value: unknown): string[] {
  return asArray(value).map((item) => String(asRecord(item)["name"]));
}

function emailsOf(value: unknown): string[] {
  return asArray(value).map((item) => String(asRecord(item)["email"]));
}

async function resetAndSeed(): Promise<void> {
  // Delete orders and menu records before deleting staff and companies.
await prisma.orderItem.deleteMany();
await prisma.order.deleteMany();
await prisma.menuItemOutletPrice.deleteMany();
await prisma.menuItem.deleteMany();

await prisma.staff.deleteMany();
await prisma.station.deleteMany();
await prisma.outlet.deleteMany();
await prisma.company.deleteMany();

  const companyA = await prisma.company.create({
    data: { name: "Sunset Shacks LLP" },
  });
  const companyB = await prisma.company.create({
    data: { name: "Rival Restaurants Inc" },
  });

  const outletA1 = await prisma.outlet.create({
    data: { companyId: companyA.id, name: "Sunset Main" },
  });
  const outletA2 = await prisma.outlet.create({
    data: { companyId: companyA.id, name: "Sunset Annex" },
  });
  const outletB1 = await prisma.outlet.create({
    data: { companyId: companyB.id, name: "Rival Bistro" },
  });

  const stationA1 = await prisma.station.create({
    data: {
      companyId: companyA.id,
      outletId: outletA1.id,
      name: "Tandoor",
    },
  });
  const stationA2 = await prisma.station.create({
    data: {
      companyId: companyA.id,
      outletId: outletA2.id,
      name: "Patio Bar",
    },
  });
  const stationB1 = await prisma.station.create({
    data: {
      companyId: companyB.id,
      outletId: outletB1.id,
      name: "Rival Grill",
    },
  });

  const ownerA = await prisma.staff.create({
    data: {
      companyId: companyA.id,
      email: "owner.a@sunset.test",
      role: "OWNER",
    },
  });
  const managerA = await prisma.staff.create({
    data: {
      companyId: companyA.id,
      email: "manager.a@sunset.test",
      role: "MANAGER",
    },
  });
  const staffA = await prisma.staff.create({
    data: {
      companyId: companyA.id,
      outletId: outletA1.id,
      email: "staff.a1@sunset.test",
      role: "STAFF",
    },
  });
  const staffA2 = await prisma.staff.create({
    data: {
      companyId: companyA.id,
      outletId: outletA2.id,
      email: "staff.a2@sunset.test",
      role: "STAFF",
    },
  });
  // Possible through seed data or ON DELETE SET NULL, not through the API.
  const unassignedStaffA = await prisma.staff.create({
    data: {
      companyId: companyA.id,
      outletId: null,
      email: "staff.unassigned@sunset.test",
      role: "STAFF",
    },
  });

  const ownerB = await prisma.staff.create({
    data: {
      companyId: companyB.id,
      email: "owner.b@rival.test",
      role: "OWNER",
    },
  });
  const managerB = await prisma.staff.create({
    data: {
      companyId: companyB.id,
      email: "manager.b@rival.test",
      role: "MANAGER",
    },
  });
  const staffB = await prisma.staff.create({
    data: {
      companyId: companyB.id,
      outletId: outletB1.id,
      email: "staff.b1@rival.test",
      role: "STAFF",
    },
  });

  seed = {
    companyAId: companyA.id,
    companyBId: companyB.id,
    outletA1Id: outletA1.id,
    outletA2Id: outletA2.id,
    outletB1Id: outletB1.id,
    stationA1Id: stationA1.id,
    stationA2Id: stationA2.id,
    stationB1Id: stationB1.id,
    ownerAId: ownerA.id,
    managerAId: managerA.id,
    staffAId: staffA.id,
    staffA2Id: staffA2.id,
    unassignedStaffAId: unassignedStaffA.id,
    ownerBId: ownerB.id,
    managerBId: managerB.id,
    staffBId: staffB.id,
  };
}

beforeAll(async () => {
  const projectRoot = findProjectRoot();
  tempDir = mkdtempSync(path.join(tmpdir(), "tableturn-tenancy-"));
  const dbPath = path.join(tempDir, "test.db");
  const databaseUrl = `file:${dbPath.replace(/\\/g, "/")}`;

  runMigrateDeploy(databaseUrl, projectRoot);
  prisma = createPrismaClient(databaseUrl);

  const app = createApp({ prisma });
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
}, 60_000);

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  await prisma.$disconnect();
  rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

beforeEach(async () => {
  await resetAndSeed();
});

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

describe("authentication (x-staff-id)", () => {
  it("rejects tenant routes without a staff header", async () => {
    const endpoints: Array<[string, string, unknown?]> = [
      ["GET", "/me"],
      ["GET", "/outlets"],
      ["POST", "/outlets", { name: "Blocked" }],
      ["GET", "/stations"],
      ["GET", "/staff"],
      ["POST", "/staff", { email: "blocked@sunset.test", role: "MANAGER" }],
    ];
    for (const [method, routePath, body] of endpoints) {
      const res = await api(method, routePath, {
        ...(body !== undefined ? { body } : {}),
      });
      expect(res.status, `${method} ${routePath}`).toBe(401);
      expect(errorOf(res.body)).toBe("Authentication required");
    }
  });

  it("rejects an unknown or blank staff id", async () => {
    const unknown = await api("GET", "/outlets", { staffId: "not-a-staff-id" });
    expect(unknown.status).toBe(401);
    expect(errorOf(unknown.body)).toBe("Invalid staff credentials");

    const blank = await api("GET", "/outlets", { staffId: "   " });
    expect(blank.status).toBe(401);
  });

  it("GET /me returns the persisted identity and company", async () => {
    const owner = await api("GET", "/me", { staffId: seed.ownerAId });
    expect(owner.status).toBe(200);
    expect(owner.body).toEqual({
      staffId: seed.ownerAId,
      companyId: seed.companyAId,
      outletId: null,
      role: "OWNER",
      email: "owner.a@sunset.test",
    });

    const staff = await api("GET", "/me", { staffId: seed.staffAId });
    expect(staff.status).toBe(200);
    expect(asRecord(staff.body)["outletId"]).toBe(seed.outletA1Id);
    expect(asRecord(staff.body)["role"]).toBe("STAFF");
  });

  it("keeps existing non-tenant routes working and unknown routes at 404", async () => {
    const health = await api("GET", "/health");
    expect(health.status).toBe(200);

    const missing = await api("GET", "/definitely-not-a-route");
    expect(missing.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Multi-tenant isolation
// ---------------------------------------------------------------------------

describe("multi-tenant isolation (Company A vs Company B)", () => {
  it("list endpoints only return records from the caller's company", async () => {
    const outlets = await api("GET", "/outlets", { staffId: seed.ownerAId });
    expect(outlets.status).toBe(200);
    expect(namesOf(outlets.body)).toEqual(["Sunset Annex", "Sunset Main"]);

    const stations = await api("GET", "/stations", { staffId: seed.ownerAId });
    expect(stations.status).toBe(200);
    expect(namesOf(stations.body)).toEqual(["Patio Bar", "Tandoor"]);

    const staff = await api("GET", "/staff", { staffId: seed.ownerAId });
    expect(staff.status).toBe(200);
    expect(emailsOf(staff.body)).not.toContain("owner.b@rival.test");
    expect(emailsOf(staff.body)).toContain("owner.a@sunset.test");

    // And from Company B's side.
    const outletsB = await api("GET", "/outlets", { staffId: seed.ownerBId });
    expect(namesOf(outletsB.body)).toEqual(["Rival Bistro"]);
    const staffB = await api("GET", "/staff", { staffId: seed.ownerBId });
    expect(emailsOf(staffB.body)).toEqual([
      "owner.b@rival.test",
      "manager.b@rival.test",
      "staff.b1@rival.test",
    ]);
  });

  it("GET by id returns 404 for another company's outlet, station, or staff", async () => {
    const outlet = await api("GET", `/outlets/${seed.outletB1Id}`, {
      staffId: seed.ownerAId,
    });
    expect(outlet.status).toBe(404);
    expect(errorOf(outlet.body)).toBe("Outlet not found");

    const station = await api("GET", `/stations/${seed.stationB1Id}`, {
      staffId: seed.ownerAId,
    });
    expect(station.status).toBe(404);
    expect(errorOf(station.body)).toBe("Not found");

    const staff = await api("GET", `/staff/${seed.staffBId}`, {
      staffId: seed.ownerAId,
    });
    expect(staff.status).toBe(404);
    expect(errorOf(staff.body)).toBe("Not found");

    const filtered = await api(
      "GET",
      `/stations?outletId=${seed.outletB1Id}`,
      { staffId: seed.ownerAId }
    );
    expect(filtered.status).toBe(404);
    expect(errorOf(filtered.body)).toBe("Outlet not found");
  });

  it("mutations against another company's records return 404 and change nothing", async () => {
    const patchOutlet = await api("PATCH", `/outlets/${seed.outletB1Id}`, {
      staffId: seed.ownerAId,
      body: { name: "Hijacked" },
    });
    expect(patchOutlet.status).toBe(404);
    expect(errorOf(patchOutlet.body)).toBe("Outlet not found");

    const deleteOutlet = await api("DELETE", `/outlets/${seed.outletB1Id}`, {
      staffId: seed.ownerAId,
    });
    expect(deleteOutlet.status).toBe(404);

    const patchStation = await api("PATCH", `/stations/${seed.stationB1Id}`, {
      staffId: seed.ownerAId,
      body: { name: "Hijacked" },
    });
    expect(patchStation.status).toBe(404);
    expect(errorOf(patchStation.body)).toBe("Not found");

    const deleteStation = await api("DELETE", `/stations/${seed.stationB1Id}`, {
      staffId: seed.ownerAId,
    });
    expect(deleteStation.status).toBe(404);

    const patchStaff = await api("PATCH", `/staff/${seed.ownerBId}`, {
      staffId: seed.ownerAId,
      body: { role: "MANAGER" },
    });
    expect(patchStaff.status).toBe(404);
    expect(errorOf(patchStaff.body)).toBe("Not found");

    const deleteStaff = await api("DELETE", `/staff/${seed.ownerBId}`, {
      staffId: seed.ownerAId,
    });
    expect(deleteStaff.status).toBe(404);

    // Company B's data is untouched as observed by Company B's owner.
    const bOutlet = await api("GET", `/outlets/${seed.outletB1Id}`, {
      staffId: seed.ownerBId,
    });
    expect(bOutlet.status).toBe(200);
    expect(asRecord(bOutlet.body)["name"]).toBe("Rival Bistro");

    const bStation = await api("GET", `/stations/${seed.stationB1Id}`, {
      staffId: seed.ownerBId,
    });
    expect(bStation.status).toBe(200);
    expect(asRecord(bStation.body)["name"]).toBe("Rival Grill");

    const bOwner = await api("GET", "/me", { staffId: seed.ownerBId });
    expect(bOwner.status).toBe(200);
    expect(asRecord(bOwner.body)["role"]).toBe("OWNER");
  });

  it("cannot create or move records into another company's outlet", async () => {
    const createStation = await api("POST", "/stations", {
      staffId: seed.ownerAId,
      body: { name: "Ghost Station", outletId: seed.outletB1Id },
    });
    expect(createStation.status).toBe(404);
    expect(errorOf(createStation.body)).toBe("Outlet not found");
    expect(await prisma.station.count({ where: { name: "Ghost Station" } })).toBe(0);

    const moveStation = await api("PATCH", `/stations/${seed.stationA1Id}`, {
      staffId: seed.ownerAId,
      body: { name: "Moved Station", outletId: seed.outletB1Id },
    });
    expect(moveStation.status).toBe(404);
    expect(errorOf(moveStation.body)).toBe("Outlet not found");
    const stationA1 = await prisma.station.findUnique({
      where: { id: seed.stationA1Id },
    });
    expect(stationA1?.outletId).toBe(seed.outletA1Id);
    expect(stationA1?.name).toBe("Tandoor");

    const createStaff = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: {
        email: "ghost@sunset.test",
        role: "STAFF",
        outletId: seed.outletB1Id,
      },
    });
    expect(createStaff.status).toBe(404);
    expect(errorOf(createStaff.body)).toBe("Outlet not found");
    expect(await prisma.staff.count({ where: { email: "ghost@sunset.test" } })).toBe(0);

    const moveStaff = await api("PATCH", `/staff/${seed.staffA2Id}`, {
      staffId: seed.ownerAId,
      body: { outletId: seed.outletB1Id },
    });
    expect(moveStaff.status).toBe(404);
    expect(errorOf(moveStaff.body)).toBe("Outlet not found");
    const staffA2 = await prisma.staff.findUnique({
      where: { id: seed.staffA2Id },
    });
    expect(staffA2?.outletId).toBe(seed.outletA2Id);
  });

  it("always uses the caller's companyId from the database, ignoring body companyId", async () => {
    const outlet = await api("POST", "/outlets", {
      staffId: seed.ownerAId,
      body: { name: "Sneaky Outlet", companyId: seed.companyBId },
    });
    expect(outlet.status).toBe(201);
    expect(asRecord(outlet.body)["companyId"]).toBe(seed.companyAId);

    const staff = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: {
        email: "sneaky@sunset.test",
        role: "MANAGER",
        companyId: seed.companyBId,
      },
    });
    expect(staff.status).toBe(201);
    expect(asRecord(staff.body)["companyId"]).toBe(seed.companyAId);

    // Company B never sees them.
    const bOutlets = await api("GET", "/outlets", { staffId: seed.ownerBId });
    expect(namesOf(bOutlets.body)).toEqual(["Rival Bistro"]);
    const bStaff = await api("GET", "/staff", { staffId: seed.ownerBId });
    expect(emailsOf(bStaff.body)).not.toContain("sneaky@sunset.test");
  });

  it("returns 404 rather than 403 when the action is allowed but the record is in another company", async () => {
    // A MANAGER may manage non-owner staff, so the only reason to refuse
    // Company B's manager is company scoping -> 404.
    const managerGetsB = await api("GET", `/staff/${seed.managerBId}`, {
      staffId: seed.managerAId,
    });
    expect(managerGetsB.status).toBe(404);

    const managerPatchesB = await api("PATCH", `/staff/${seed.managerBId}`, {
      staffId: seed.managerAId,
      body: { email: "changed@rival.test" },
    });
    expect(managerPatchesB.status).toBe(404);

    const managerDeletesB = await api("DELETE", `/staff/${seed.staffBId}`, {
      staffId: seed.managerAId,
    });
    expect(managerDeletesB.status).toBe(404);

    // MANAGER may read any non-owner staff; Company B's OWNER must still be 404
    // (scoping is checked before the owner-protection rule).
    const managerGetsBOwner = await api("GET", `/staff/${seed.ownerBId}`, {
      staffId: seed.managerAId,
    });
    expect(managerGetsBOwner.status).toBe(404);

    // STAFF may read outlets/stations, so a foreign id is 404 (not 403).
    const staffGetsBOutlet = await api("GET", `/outlets/${seed.outletB1Id}`, {
      staffId: seed.staffAId,
    });
    expect(staffGetsBOutlet.status).toBe(404);
    const staffGetsBStation = await api("GET", `/stations/${seed.stationB1Id}`, {
      staffId: seed.staffAId,
    });
    expect(staffGetsBStation.status).toBe(404);
    const staffFiltersBOutlet = await api(
      "GET",
      `/stations?outletId=${seed.outletB1Id}`,
      { staffId: seed.staffAId }
    );
    expect(staffFiltersBOutlet.status).toBe(404);
  });

  it("role-level denials look identical for own and foreign ids (no existence oracle)", async () => {
    const own = await api("DELETE", `/outlets/${seed.outletA1Id}`, {
      staffId: seed.staffAId,
    });
    const foreign = await api("DELETE", `/outlets/${seed.outletB1Id}`, {
      staffId: seed.staffAId,
    });
    expect(own.status).toBe(403);
    expect(foreign.status).toBe(403);
    expect(own.body).toEqual(foreign.body);

    const ownStaff = await api("GET", `/staff/${seed.staffA2Id}`, {
      staffId: seed.staffAId,
    });
    const foreignStaff = await api("GET", `/staff/${seed.staffBId}`, {
      staffId: seed.staffAId,
    });
    expect(ownStaff.status).toBe(403);
    expect(foreignStaff.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// RBAC matrix (route permissions)
// ---------------------------------------------------------------------------

const EXPECTED_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  // OWNER and MANAGER share the route-permission set; the extra rule that
  // MANAGER cannot manage an OWNER account is enforced in the service layer
  // and covered in the "MANAGER restrictions" block below.
  OWNER: ALL_PERMISSIONS,
  MANAGER: ALL_PERMISSIONS,
  STAFF: [
  "outlet:read",
  "station:read",
  "order:read",
  "order:create",
  "order:update-status",
],
};

const ROLE_ACTORS: Record<StaffRole, keyof SeedIds> = {
  OWNER: "ownerAId",
  MANAGER: "managerAId",
  STAFF: "staffAId",
};

interface MatrixCase {
  permission: Permission;
  method: string;
  allowedStatus: number;
  build: () => Promise<{ path: string; body?: unknown }>;
}

let matrixEmailCounter = 0;
function uniqueMatrixEmail(): string {
  matrixEmailCounter += 1;
  return `matrix-${matrixEmailCounter}-${randomUUID().slice(0, 8)}@sunset.test`;
}

const matrixCases: MatrixCase[] = [
  {
    permission: "outlet:read",
    method: "GET",
    allowedStatus: 200,
    build: async () => ({ path: `/outlets/${seed.outletA1Id}` }),
  },
  {
    permission: "outlet:create",
    method: "POST",
    allowedStatus: 201,
    build: async () => ({
      path: "/outlets",
      body: { name: "Matrix Outlet" },
    }),
  },
  {
    permission: "outlet:update",
    method: "PATCH",
    allowedStatus: 200,
    build: async () => ({
      path: `/outlets/${seed.outletA2Id}`,
      body: { name: "Annex Renovated" },
    }),
  },
  {
    permission: "outlet:delete",
    method: "DELETE",
    allowedStatus: 204,
    build: async () => {
      const outlet = await prisma.outlet.create({
        data: { companyId: seed.companyAId, name: "Disposable Outlet" },
      });
      return { path: `/outlets/${outlet.id}` };
    },
  },
  {
    permission: "station:read",
    method: "GET",
    allowedStatus: 200,
    build: async () => ({ path: `/stations/${seed.stationA1Id}` }),
  },
  {
    permission: "station:create",
    method: "POST",
    allowedStatus: 201,
    build: async () => ({
      path: "/stations",
      body: { name: "Matrix Station", outletId: seed.outletA1Id },
    }),
  },
  {
    permission: "station:update",
    method: "PATCH",
    allowedStatus: 200,
    build: async () => ({
      path: `/stations/${seed.stationA1Id}`,
      body: { name: "Tandoor Renovated" },
    }),
  },
  {
    permission: "station:delete",
    method: "DELETE",
    allowedStatus: 204,
    build: async () => {
      const station = await prisma.station.create({
        data: {
          companyId: seed.companyAId,
          outletId: seed.outletA1Id,
          name: "Disposable Station",
        },
      });
      return { path: `/stations/${station.id}` };
    },
  },
  {
    permission: "staff:read",
    method: "GET",
    allowedStatus: 200,
    build: async () => ({ path: `/staff/${seed.staffA2Id}` }),
  },
  {
    permission: "staff:create",
    method: "POST",
    allowedStatus: 201,
    build: async () => ({
      path: "/staff",
      body: {
        email: uniqueMatrixEmail(),
        role: "STAFF",
        outletId: seed.outletA1Id,
      },
    }),
  },
  {
    permission: "staff:update",
    method: "PATCH",
    allowedStatus: 200,
    build: async () => ({
      path: `/staff/${seed.staffA2Id}`,
      body: { outletId: seed.outletA1Id },
    }),
  },
  {
    permission: "staff:delete",
    method: "DELETE",
    allowedStatus: 204,
    build: async () => {
      const staff = await prisma.staff.create({
        data: {
          companyId: seed.companyAId,
          outletId: seed.outletA1Id,
          email: uniqueMatrixEmail(),
          role: "STAFF",
        },
      });
      return { path: `/staff/${staff.id}` };
    },
  },
    {
    permission: "order:read",
    method: "GET",
    allowedStatus: 200,
    build: async () => ({ path: "/orders" }),
  },
  {
    permission: "order:create",
    method: "POST",
    allowedStatus: 400,
    build: async () => ({
      path: "/orders",
      body: { source: "COUNTER", items: [] },
    }),
  },
  {
    permission: "order:update-status",
    method: "PATCH",
    allowedStatus: 404,
    build: async () => ({
      path: "/orders/missing-order/status",
      body: { status: "PREPARING" },
    }),
  },
];

describe("RBAC permission matrix", () => {
  it("covers every permission with a matrix case and matches the declared role sets", () => {
    const covered = new Set(matrixCases.map((c) => c.permission));
    expect(covered.size).toBe(ALL_PERMISSIONS.length);
    for (const permission of ALL_PERMISSIONS) {
      expect(covered.has(permission), permission).toBe(true);
    }

    for (const role of ["OWNER", "MANAGER", "STAFF"] as const) {
      const actual = [...ROLE_PERMISSIONS[role]].sort();
      const expected = [...EXPECTED_PERMISSIONS[role]].sort();
      expect(actual, `${role} permission set`).toEqual(expected);
    }
  });

  for (const role of ["OWNER", "MANAGER", "STAFF"] as const) {
    it(`${role}: allowed actions succeed and disallowed actions return 403`, async () => {
      const staffId = seed[ROLE_ACTORS[role]];

      for (const testCase of matrixCases) {
        const allowed = EXPECTED_PERMISSIONS[role].includes(
          testCase.permission
        );
        const { path: routePath, body } = await testCase.build();
        const res = await api(testCase.method, routePath, {
          staffId,
          ...(body !== undefined ? { body } : {}),
        });
        const label = `${role} ${testCase.method} ${routePath} (${testCase.permission})`;

        if (allowed) {
          expect(res.status, label).toBe(testCase.allowedStatus);
        } else {
          expect(res.status, label).toBe(403);
          expect(errorOf(res.body), label).toContain("Forbidden");
        }
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Role-specific behaviour
// ---------------------------------------------------------------------------

describe("OWNER", () => {
  it("has full CRUD over outlets, stations, and staff in their company", async () => {
    const outletRes = await api("POST", "/outlets", {
      staffId: seed.ownerAId,
      body: { name: "Sunset Rooftop" },
    });
    expect(outletRes.status).toBe(201);
    const outlet = asRecord(outletRes.body);
    expect(outlet["name"]).toBe("Sunset Rooftop");
    expect(outlet["companyId"]).toBe(seed.companyAId);
    expect(outlet["stations"]).toEqual([]);
    const outletId = String(outlet["id"]);

    const renamed = await api("PATCH", `/outlets/${outletId}`, {
      staffId: seed.ownerAId,
      body: { name: "Sunset Rooftop Bar" },
    });
    expect(renamed.status).toBe(200);
    expect(asRecord(renamed.body)["name"]).toBe("Sunset Rooftop Bar");

    const stationRes = await api("POST", "/stations", {
      staffId: seed.ownerAId,
      body: { name: "Sky Grill", outletId },
    });
    expect(stationRes.status).toBe(201);
    const station = asRecord(stationRes.body);
    expect(station["companyId"]).toBe(seed.companyAId);
    expect(station["outletId"]).toBe(outletId);
    const stationId = String(station["id"]);

    // Outlet detail embeds its stations.
    const outletDetail = await api("GET", `/outlets/${outletId}`, {
      staffId: seed.ownerAId,
    });
    expect(outletDetail.status).toBe(200);
    const embedded = asArray(asRecord(outletDetail.body)["stations"]);
    expect(embedded.map((s) => asRecord(s)["name"])).toEqual(["Sky Grill"]);

    const ownStaff = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: {
        email: "second.owner@sunset.test",
        role: "OWNER",
      },
    });
    expect(ownStaff.status).toBe(201);
    expect(asRecord(ownStaff.body)["role"]).toBe("OWNER");
    const secondOwnerId = String(asRecord(ownStaff.body)["id"]);

    const promoted = await api("PATCH", `/staff/${seed.staffA2Id}`, {
      staffId: seed.ownerAId,
      body: { role: "MANAGER" },
    });
    expect(promoted.status).toBe(200);
    expect(asRecord(promoted.body)["role"]).toBe("MANAGER");

    const deleteStaff = await api("DELETE", `/staff/${secondOwnerId}`, {
      staffId: seed.ownerAId,
    });
    expect(deleteStaff.status).toBe(204);

    const deleteStation = await api("DELETE", `/stations/${stationId}`, {
      staffId: seed.ownerAId,
    });
    expect(deleteStation.status).toBe(204);

    const deleteOutlet = await api("DELETE", `/outlets/${outletId}`, {
      staffId: seed.ownerAId,
    });
    expect(deleteOutlet.status).toBe(204);
    expect(
      (await api("GET", `/outlets/${outletId}`, { staffId: seed.ownerAId }))
        .status
    ).toBe(404);
  });

  it("sees every staff member in their own company, including OWNERs", async () => {
    const res = await api("GET", "/staff", { staffId: seed.ownerAId });
    expect(res.status).toBe(200);
    expect(emailsOf(res.body).sort()).toEqual(
      [
        "manager.a@sunset.test",
        "owner.a@sunset.test",
        "staff.a1@sunset.test",
        "staff.a2@sunset.test",
        "staff.unassigned@sunset.test",
      ].sort()
    );
  });
});

describe("MANAGER", () => {
  it("manages outlets and stations and non-owner staff in their company", async () => {
    const outlet = await api("POST", "/outlets", {
      staffId: seed.managerAId,
      body: { name: "Manager Outlet" },
    });
    expect(outlet.status).toBe(201);
    const outletId = String(asRecord(outlet.body)["id"]);

    const station = await api("POST", "/stations", {
      staffId: seed.managerAId,
      body: { name: "Manager Station", outletId },
    });
    expect(station.status).toBe(201);

    const hired = await api("POST", "/staff", {
      staffId: seed.managerAId,
      body: {
        email: "hired.manager@sunset.test",
        role: "MANAGER",
      },
    });
    expect(hired.status).toBe(201);
    expect(asRecord(hired.body)["role"]).toBe("MANAGER");

    const hiredStaff = await api("POST", "/staff", {
      staffId: seed.managerAId,
      body: {
        email: "hired.staff@sunset.test",
        role: "STAFF",
        outletId,
      },
    });
    expect(hiredStaff.status).toBe(201);
    const hiredStaffId = String(asRecord(hiredStaff.body)["id"]);

    const updated = await api("PATCH", `/staff/${hiredStaffId}`, {
      staffId: seed.managerAId,
      body: { role: "MANAGER" },
    });
    expect(updated.status).toBe(200);
    expect(asRecord(updated.body)["role"]).toBe("MANAGER");

    const removed = await api("DELETE", `/staff/${hiredStaffId}`, {
      staffId: seed.managerAId,
    });
    expect(removed.status).toBe(204);
  });

  it("lists non-owner staff only, excluding OWNERs from their company", async () => {
    const res = await api("GET", "/staff", { staffId: seed.managerAId });
    expect(res.status).toBe(200);
    const emails = emailsOf(res.body);
    expect(emails).not.toContain("owner.a@sunset.test");
    expect(emails).not.toContain("owner.b@rival.test");
    expect(emails.sort()).toEqual(
      [
        "manager.a@sunset.test",
        "staff.a1@sunset.test",
        "staff.a2@sunset.test",
        "staff.unassigned@sunset.test",
      ].sort()
    );
  });

  it("cannot create an OWNER", async () => {
    const res = await api("POST", "/staff", {
      staffId: seed.managerAId,
      body: { email: "rogue.owner@sunset.test", role: "OWNER" },
    });
    expect(res.status).toBe(403);
    expect(errorOf(res.body)).toContain("Forbidden");
    expect(
      await prisma.staff.count({ where: { email: "rogue.owner@sunset.test" } })
    ).toBe(0);
  });

  it("cannot read, update, delete, or promote an OWNER in their own company", async () => {
    const read = await api("GET", `/staff/${seed.ownerAId}`, {
      staffId: seed.managerAId,
    });
    expect(read.status).toBe(403);

    const update = await api("PATCH", `/staff/${seed.ownerAId}`, {
      staffId: seed.managerAId,
      body: { email: "demoted@sunset.test" },
    });
    expect(update.status).toBe(403);

    const remove = await api("DELETE", `/staff/${seed.ownerAId}`, {
      staffId: seed.managerAId,
    });
    expect(remove.status).toBe(403);

    const promote = await api("PATCH", `/staff/${seed.staffA2Id}`, {
      staffId: seed.managerAId,
      body: { role: "OWNER" },
    });
    expect(promote.status).toBe(403);

    // Nothing changed in the database.
    const owner = await prisma.staff.findUnique({
      where: { id: seed.ownerAId },
    });
    expect(owner?.email).toBe("owner.a@sunset.test");
    expect(owner?.role).toBe("OWNER");
    const staffA2 = await prisma.staff.findUnique({
      where: { id: seed.staffA2Id },
    });
    expect(staffA2?.role).toBe("STAFF");
  });
});

describe("STAFF", () => {
  it("reads only the outlet and stations they are assigned to", async () => {
    const outlets = await api("GET", "/outlets", { staffId: seed.staffAId });
    expect(outlets.status).toBe(200);
    expect(namesOf(outlets.body)).toEqual(["Sunset Main"]);

    const stations = await api("GET", "/stations", { staffId: seed.staffAId });
    expect(stations.status).toBe(200);
    expect(namesOf(stations.body)).toEqual(["Tandoor"]);

    const filtered = await api(
      "GET",
      `/stations?outletId=${seed.outletA1Id}`,
      { staffId: seed.staffAId }
    );
    expect(filtered.status).toBe(200);
    expect(namesOf(filtered.body)).toEqual(["Tandoor"]);

    const ownOutlet = await api("GET", `/outlets/${seed.outletA1Id}`, {
      staffId: seed.staffAId,
    });
    expect(ownOutlet.status).toBe(200);

    const ownStation = await api("GET", `/stations/${seed.stationA1Id}`, {
      staffId: seed.staffAId,
    });
    expect(ownStation.status).toBe(200);
  });

  it("gets 403 for another outlet or station in the same company", async () => {
    const otherOutlet = await api("GET", `/outlets/${seed.outletA2Id}`, {
      staffId: seed.staffAId,
    });
    expect(otherOutlet.status).toBe(403);
    expect(errorOf(otherOutlet.body)).toContain("Forbidden");

    const otherOutletStations = await api(
      "GET",
      `/stations?outletId=${seed.outletA2Id}`,
      { staffId: seed.staffAId }
    );
    expect(otherOutletStations.status).toBe(403);

    const otherStation = await api("GET", `/stations/${seed.stationA2Id}`, {
      staffId: seed.staffAId,
    });
    expect(otherStation.status).toBe(403);
  });

  it("cannot create, update, or delete outlets or stations", async () => {
    const attempts: Array<[string, string, unknown?]> = [
      ["POST", "/outlets", { name: "Staff Outlet" }],
      ["PATCH", `/outlets/${seed.outletA1Id}`, { name: "Renamed" }],
      ["DELETE", `/outlets/${seed.outletA1Id}`],
      ["POST", "/stations", { name: "Staff Station", outletId: seed.outletA1Id }],
      ["PATCH", `/stations/${seed.stationA1Id}`, { name: "Renamed" }],
      ["DELETE", `/stations/${seed.stationA1Id}`],
    ];
    for (const [method, routePath, body] of attempts) {
      const res = await api(method, routePath, {
        staffId: seed.staffAId,
        ...(body !== undefined ? { body } : {}),
      });
      expect(res.status, `${method} ${routePath}`).toBe(403);
      expect(errorOf(res.body)).toContain("Forbidden");
    }

    const outlet = await prisma.outlet.findUnique({
      where: { id: seed.outletA1Id },
    });
    expect(outlet?.name).toBe("Sunset Main");
    const station = await prisma.station.findUnique({
      where: { id: seed.stationA1Id },
    });
    expect(station?.name).toBe("Tandoor");
  });

  it("cannot read or manage staff", async () => {
    const attempts: Array<[string, string, unknown?]> = [
      ["GET", "/staff"],
      ["POST", "/staff", { email: "new@sunset.test", role: "STAFF", outletId: seed.outletA1Id }],
      ["GET", `/staff/${seed.staffA2Id}`],
      ["GET", `/staff/${seed.ownerAId}`],
      ["PATCH", `/staff/${seed.staffA2Id}`, { role: "MANAGER" }],
      ["DELETE", `/staff/${seed.staffA2Id}`],
    ];
    for (const [method, routePath, body] of attempts) {
      const res = await api(method, routePath, {
        staffId: seed.staffAId,
        ...(body !== undefined ? { body } : {}),
      });
      expect(res.status, `${method} ${routePath}`).toBe(403);
      expect(errorOf(res.body)).toContain("Forbidden");
    }
  });

  it("unassigned STAFF sees empty lists and gets 403 on same-company records", async () => {
    const outlets = await api("GET", "/outlets", {
      staffId: seed.unassignedStaffAId,
    });
    expect(outlets.status).toBe(200);
    expect(outlets.body).toEqual([]);

    const stations = await api("GET", "/stations", {
      staffId: seed.unassignedStaffAId,
    });
    expect(stations.status).toBe(200);
    expect(stations.body).toEqual([]);

    const outlet = await api("GET", `/outlets/${seed.outletA1Id}`, {
      staffId: seed.unassignedStaffAId,
    });
    expect(outlet.status).toBe(403);

    const station = await api("GET", `/stations/${seed.stationA1Id}`, {
      staffId: seed.unassignedStaffAId,
    });
    expect(station.status).toBe(403);

    // Cross-company still 404.
    const foreign = await api("GET", `/outlets/${seed.outletB1Id}`, {
      staffId: seed.unassignedStaffAId,
    });
    expect(foreign.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Validation and conflicts
// ---------------------------------------------------------------------------

describe("input validation and conflicts", () => {
  it("validates outlet payloads", async () => {
    const empty = await api("POST", "/outlets", {
      staffId: seed.ownerAId,
      body: {},
    });
    expect(empty.status).toBe(400);

    const blank = await api("POST", "/outlets", {
      staffId: seed.ownerAId,
      body: { name: "   " },
    });
    expect(blank.status).toBe(400);

    const tooLong = await api("POST", "/outlets", {
      staffId: seed.ownerAId,
      body: { name: "x".repeat(101) },
    });
    expect(tooLong.status).toBe(400);

    const patchEmpty = await api("PATCH", `/outlets/${seed.outletA1Id}`, {
      staffId: seed.ownerAId,
      body: {},
    });
    expect(patchEmpty.status).toBe(400);

    const wrongType = await api("PATCH", `/outlets/${seed.outletA1Id}`, {
      staffId: seed.ownerAId,
      body: { name: 42 },
    });
    expect(wrongType.status).toBe(400);

    const arrayBody = await api("POST", "/outlets", {
      staffId: seed.ownerAId,
      body: ["not", "an", "object"],
    });
    expect(arrayBody.status).toBe(400);

    const malformed = await api("POST", "/outlets", {
      staffId: seed.ownerAId,
      rawBody: '{"name": ',
    });
    expect(malformed.status).toBe(400);
    expect(errorOf(malformed.body)).toBe("Invalid request body");
  });

  it("validates station payloads", async () => {
    const noOutlet = await api("POST", "/stations", {
      staffId: seed.ownerAId,
      body: { name: "Grill" },
    });
    expect(noOutlet.status).toBe(400);

    const blankName = await api("POST", "/stations", {
      staffId: seed.ownerAId,
      body: { name: "  ", outletId: seed.outletA1Id },
    });
    expect(blankName.status).toBe(400);

    const emptyOutlet = await api("POST", "/stations", {
      staffId: seed.ownerAId,
      body: { name: "Grill", outletId: "" },
    });
    expect(emptyOutlet.status).toBe(400);

    const patchEmpty = await api("PATCH", `/stations/${seed.stationA1Id}`, {
      staffId: seed.ownerAId,
      body: {},
    });
    expect(patchEmpty.status).toBe(400);

    const nullOutlet = await api("PATCH", `/stations/${seed.stationA1Id}`, {
      staffId: seed.ownerAId,
      body: { outletId: null },
    });
    expect(nullOutlet.status).toBe(400);

    const missingOutlet = await api("POST", "/stations", {
      staffId: seed.ownerAId,
      body: { name: "Grill", outletId: "no-such-outlet" },
    });
    expect(missingOutlet.status).toBe(404);
    expect(errorOf(missingOutlet.body)).toBe("Outlet not found");
  });

  it("validates staff payloads and enforces STAFF outlet assignment", async () => {
    const invalidEmail = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: { email: "not-an-email", role: "MANAGER" },
    });
    expect(invalidEmail.status).toBe(400);

    const invalidRole = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: { email: "someone@sunset.test", role: "ADMIN" },
    });
    expect(invalidRole.status).toBe(400);

    const staffWithoutOutlet = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: { email: "floating@sunset.test", role: "STAFF" },
    });
    expect(staffWithoutOutlet.status).toBe(400);
    expect(errorOf(staffWithoutOutlet.body)).toBe(
      "STAFF must be assigned to an outlet"
    );

    const staffWithNullOutlet = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: { email: "floating@sunset.test", role: "STAFF", outletId: null },
    });
    expect(staffWithNullOutlet.status).toBe(400);

    // Removing the outlet from a STAFF member is rejected...
    const unassign = await api("PATCH", `/staff/${seed.staffA2Id}`, {
      staffId: seed.ownerAId,
      body: { outletId: null },
    });
    expect(unassign.status).toBe(400);
    expect(errorOf(unassign.body)).toBe("STAFF must be assigned to an outlet");

    // ...and so is demoting an unassigned MANAGER to STAFF.
    const demote = await api("PATCH", `/staff/${seed.managerAId}`, {
      staffId: seed.ownerAId,
      body: { role: "STAFF" },
    });
    expect(demote.status).toBe(400);
    expect(errorOf(demote.body)).toBe("STAFF must be assigned to an outlet");

    // Promoting an unassigned STAFF to MANAGER without an outlet is allowed.
    const promote = await api("PATCH", `/staff/${seed.staffA2Id}`, {
      staffId: seed.ownerAId,
      body: { role: "MANAGER", outletId: null },
    });
    expect(promote.status).toBe(200);
    expect(asRecord(promote.body)["role"]).toBe("MANAGER");
    expect(asRecord(promote.body)["outletId"]).toBeNull();

    const emptyPatch = await api("PATCH", `/staff/${seed.staffAId}`, {
      staffId: seed.ownerAId,
      body: {},
    });
    expect(emptyPatch.status).toBe(400);
  });

  it("normalizes emails and rejects duplicates with 409", async () => {
    const duplicate = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: { email: "owner.a@sunset.test", role: "MANAGER" },
    });
    expect(duplicate.status).toBe(409);

    const duplicateMixedCase = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: { email: "  OWNER.A@Sunset.Test  ", role: "MANAGER" },
    });
    expect(duplicateMixedCase.status).toBe(409);

    const updateDuplicate = await api("PATCH", `/staff/${seed.staffA2Id}`, {
      staffId: seed.ownerAId,
      body: { email: "owner.a@sunset.test" },
    });
    expect(updateDuplicate.status).toBe(409);

    const created = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: {
        email: "  New.Hire@Sunset.Test ",
        role: "STAFF",
        outletId: seed.outletA1Id,
      },
    });
    expect(created.status).toBe(201);
    const body = asRecord(created.body);
    expect(body["email"]).toBe("new.hire@sunset.test");
    expect(body["companyId"]).toBe(seed.companyAId);
    expect(body["outletId"]).toBe(seed.outletA1Id);

    const persisted = await prisma.staff.findUnique({
      where: { id: String(body["id"]) },
    });
    expect(persisted?.email).toBe("new.hire@sunset.test");
    expect(persisted?.role).toBe("STAFF");
  });
});

// ---------------------------------------------------------------------------
// Persistence and immediate enforcement
// ---------------------------------------------------------------------------

describe("roles and assignments persisted in the database", () => {
  it("a new STAFF member can authenticate and read their outlet immediately", async () => {
    const created = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: {
        email: "fresh.staff@sunset.test",
        role: "STAFF",
        outletId: seed.outletA2Id,
      },
    });
    expect(created.status).toBe(201);
    const newStaffId = String(asRecord(created.body)["id"]);

    const outlets = await api("GET", "/outlets", { staffId: newStaffId });
    expect(outlets.status).toBe(200);
    expect(namesOf(outlets.body)).toEqual(["Sunset Annex"]);

    const denied = await api("GET", `/outlets/${seed.outletA1Id}`, {
      staffId: newStaffId,
    });
    expect(denied.status).toBe(403);
  });

  it("a role change persisted via the API takes effect on the next request", async () => {
    // managerA was allowed to create outlets...
    const before = await api("POST", "/outlets", {
      staffId: seed.managerAId,
      body: { name: "Before Demotion" },
    });
    expect(before.status).toBe(201);

    // ...demote them to STAFF (assigned to outlet A1).
    const demoted = await api("PATCH", `/staff/${seed.managerAId}`, {
      staffId: seed.ownerAId,
      body: { role: "STAFF", outletId: seed.outletA1Id },
    });
    expect(demoted.status).toBe(200);
    expect(asRecord(demoted.body)["role"]).toBe("STAFF");

    const persisted = await prisma.staff.findUnique({
      where: { id: seed.managerAId },
    });
    expect(persisted?.role).toBe("STAFF");

    const after = await api("POST", "/outlets", {
      staffId: seed.managerAId,
      body: { name: "After Demotion" },
    });
    expect(after.status).toBe(403);

    const visible = await api("GET", "/outlets", { staffId: seed.managerAId });
    expect(visible.status).toBe(200);
    expect(namesOf(visible.body)).toEqual(["Sunset Main"]);

    const me = await api("GET", "/me", { staffId: seed.managerAId });
    expect(asRecord(me.body)["role"]).toBe("STAFF");
  });

  it("an outlet reassignment takes effect on the next request", async () => {
    const before = await api("GET", "/outlets", { staffId: seed.staffAId });
    expect(namesOf(before.body)).toEqual(["Sunset Main"]);

    const moved = await api("PATCH", `/staff/${seed.staffAId}`, {
      staffId: seed.ownerAId,
      body: { outletId: seed.outletA2Id },
    });
    expect(moved.status).toBe(200);
    expect(asRecord(moved.body)["outletId"]).toBe(seed.outletA2Id);

    const after = await api("GET", "/outlets", { staffId: seed.staffAId });
    expect(namesOf(after.body)).toEqual(["Sunset Annex"]);

    const oldOutlet = await api("GET", `/outlets/${seed.outletA1Id}`, {
      staffId: seed.staffAId,
    });
    expect(oldOutlet.status).toBe(403);

    const newOutletStations = await api("GET", "/stations", {
      staffId: seed.staffAId,
    });
    expect(namesOf(newOutletStations.body)).toEqual(["Patio Bar"]);
  });

  it("a deleted staff member's credentials stop working", async () => {
    const removed = await api("DELETE", `/staff/${seed.staffA2Id}`, {
      staffId: seed.ownerAId,
    });
    expect(removed.status).toBe(204);

    const afterwards = await api("GET", "/outlets", {
      staffId: seed.staffA2Id,
    });
    expect(afterwards.status).toBe(401);

    // The email can be reused after deletion.
    const rehired = await api("POST", "/staff", {
      staffId: seed.ownerAId,
      body: {
        email: "staff.a2@sunset.test",
        role: "STAFF",
        outletId: seed.outletA2Id,
      },
    });
    expect(rehired.status).toBe(201);
  });
});

// ---------------------------------------------------------------------------
// Foreign-key behaviour
// ---------------------------------------------------------------------------

describe("foreign keys", () => {
  it("deleting an outlet cascades its stations and unassigns its staff", async () => {
    const removed = await api("DELETE", `/outlets/${seed.outletA1Id}`, {
      staffId: seed.ownerAId,
    });
    expect(removed.status).toBe(204);

    // Stations of the deleted outlet are gone; other outlets are untouched.
    expect(
      await prisma.station.findUnique({ where: { id: seed.stationA1Id } })
    ).toBeNull();
    expect(
      await prisma.station.findUnique({ where: { id: seed.stationA2Id } })
    ).not.toBeNull();

    // STAFF assigned to the deleted outlet stays, but is unassigned (SetNull).
    const unassigned = await prisma.staff.findUnique({
      where: { id: seed.staffAId },
    });
    expect(unassigned?.outletId).toBeNull();
    expect(
      await prisma.staff.findUnique({ where: { id: seed.staffA2Id } })
    ).not.toBeNull();

    // The now-unassigned STAFF can authenticate but sees no outlet data.
    const me = await api("GET", "/me", { staffId: seed.staffAId });
    expect(me.status).toBe(200);
    expect(asRecord(me.body)["outletId"]).toBeNull();
    const outlets = await api("GET", "/outlets", { staffId: seed.staffAId });
    expect(outlets.body).toEqual([]);
    const otherOutlet = await api("GET", `/outlets/${seed.outletA2Id}`, {
      staffId: seed.staffAId,
    });
    expect(otherOutlet.status).toBe(403);

    // Company B is unaffected.
    const bOutlet = await api("GET", `/outlets/${seed.outletB1Id}`, {
      staffId: seed.ownerBId,
    });
    expect(bOutlet.status).toBe(200);
  });

  it("deleting a company cascades outlets, stations, and staff", async () => {
    await prisma.company.delete({ where: { id: seed.companyBId } });

    expect(
      await prisma.outlet.count({ where: { companyId: seed.companyBId } })
    ).toBe(0);
    expect(
      await prisma.station.count({ where: { companyId: seed.companyBId } })
    ).toBe(0);
    expect(
      await prisma.staff.count({ where: { companyId: seed.companyBId } })
    ).toBe(0);

    // Company B's owner can no longer authenticate.
    const gone = await api("GET", "/outlets", { staffId: seed.ownerBId });
    expect(gone.status).toBe(401);

    // Company A is untouched (2 seeded outlets + 2 seeded stations, plus 5 staff).
    expect(
      await prisma.outlet.count({ where: { companyId: seed.companyAId } })
    ).toBe(2);
    expect(
      await prisma.station.count({ where: { companyId: seed.companyAId } })
    ).toBe(2);
    expect(
      await prisma.staff.count({ where: { companyId: seed.companyAId } })
    ).toBe(5);
  });
});



describe("Order management", () => {
  async function createPricedMenuItem(name: string, price: number) {
    const menuItem = await prisma.menuItem.create({
      data: {
        companyId: seed.companyAId,
        stationId: seed.stationA1Id,
        name,
        category: "FOOD",
        taxCategory: "FOOD",
      },
    });

    await prisma.menuItemOutletPrice.create({
      data: {
        menuItemId: menuItem.id,
        companyId: seed.companyAId,
        outletId: seed.outletA1Id,
        price,
      },
    });

    return menuItem.id;
  }

  it("creates an order and calculates its total using database prices", async () => {
    const item1 = await createPricedMenuItem("Burger", 100);
    const item2 = await createPricedMenuItem("Pizza", 150);

    const response = await api("POST", "/orders", {
      staffId: seed.staffAId,
      body: {
        source: "COUNTER",
        totalAmount: 1,
        items: [
          { menuItemId: item1, quantity: 2 },
          { menuItemId: item2, quantity: 1 },
        ],
      },
    });

    expect(response.status).toBe(201);

    const order = asRecord(response.body);
    expect(Number(order.totalAmount)).toBe(350);

    const items = asArray(order.items);
    expect(items).toHaveLength(2);
  });

  it("accepts all four supported order sources", async () => {
    const itemId = await createPricedMenuItem("Sandwich", 120);

    const sources = ["COUNTER", "CAPTAIN", "TABLE_QR", "ORDER_DESK"];

    for (const source of sources) {
      const response = await api("POST", "/orders", {
        staffId: seed.staffAId,
        body: {
          source,
          items: [{ menuItemId: itemId, quantity: 1 }],
        },
      });

      expect(response.status).toBe(201);
      expect(asRecord(response.body).source).toBe(source);
    }
  });

  it("rejects invalid status transitions without changing the order", async () => {
    const itemId = await createPricedMenuItem("Pasta", 200);

    const created = await api("POST", "/orders", {
      staffId: seed.staffAId,
      body: {
        source: "COUNTER",
        items: [{ menuItemId: itemId, quantity: 1 }],
      },
    });

    expect(created.status).toBe(201);

    const orderId = String(asRecord(created.body).id);

    const response = await api("PATCH", `/orders/${orderId}/status`, {
      staffId: seed.staffAId,
      body: { status: "SERVED" },
    });

    expect(response.status).toBe(400);

    const savedOrder = await prisma.order.findUnique({
      where: { id: orderId },
    });

    expect(savedOrder?.status).toBe("PLACED");
  });
  it("rejects an order with an invalid quantity", async () => {
    const menuItemId = await createPricedMenuItem("Test Item", 100);

    const response = await api("POST", "/orders", {
      staffId: seed.staffAId,
      body: {
        source: "COUNTER",
        items: [{ menuItemId, quantity: 0 }],
      },
    });

    expect(response.status).toBe(400);

    const orderCount = await prisma.order.count();
    expect(orderCount).toBe(0);
  });
    it("does not allow another company's staff to access an order", async () => {
    const menuItemId = await createPricedMenuItem("Burger", 100);

    const createResponse = await api("POST", "/orders", {
      staffId: seed.staffAId,
      body: {
        source: "COUNTER",
        items: [{ menuItemId, quantity: 1 }],
      },
    });

    expect(createResponse.status).toBe(201);

    const createdOrder = asRecord(createResponse.body);
    const orderId = createdOrder.id as string;

    const response = await api("GET", "/orders", {
      staffId: seed.staffBId,
    });

    expect(response.status).toBe(200);
    expect(asArray(response.body)).toHaveLength(0);

    const statusResponse = await api("PATCH", `/orders/${orderId}/status`, {
      staffId: seed.staffBId,
      body: { status: "PREPARING" },
    });

    expect(statusResponse.status).toBe(404);
  });
});
