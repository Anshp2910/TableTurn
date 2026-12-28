/**
 * Tenant-scoped data access for outlets, stations, and staff.
 *
 * Every lookup and mutation filters on BOTH the record id and the caller's
 * authenticated companyId. A record that does not exist in the caller's
 * company is always reported as 404 Not Found, never 403, so callers cannot
 * probe for records that belong to another company.
 *
 * Role checks are enforced here as well as on the routes (defense in depth).
 */

import {
  Prisma,
  type PrismaClient,
  type StaffRole,
} from "../generated/prisma/client";
import type { AuthContext } from "../auth/context";
import { HttpError, notFound } from "../http/errors";
import { assertPermission, isStaffRole } from "./access-control.service";

const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

const OUTLET_INCLUDE = {
  stations: { orderBy: { name: "asc" } },
} satisfies Prisma.OutletInclude;

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

function asBody(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new HttpError(400, "Request body must be a JSON object");
  }
  return raw as Record<string, unknown>;
}

function parseName(value: unknown, label = "name"): string {
  if (typeof value !== "string") {
    throw new HttpError(400, `${label} must be a non-empty string`);
  }
  const name = value.trim();
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) {
    throw new HttpError(
      400,
      `${label} must be between 1 and ${MAX_NAME_LENGTH} characters`
    );
  }
  return name;
}

function parseEmail(value: unknown): string {
  if (typeof value !== "string") {
    throw new HttpError(400, "email must be a valid email address");
  }
  const email = value.trim().toLowerCase();
  if (
    email.length === 0 ||
    email.length > MAX_EMAIL_LENGTH ||
    !EMAIL_PATTERN.test(email)
  ) {
    throw new HttpError(400, "email must be a valid email address");
  }
  return email;
}

function parseRole(value: unknown): StaffRole {
  if (!isStaffRole(value)) {
    throw new HttpError(400, "role must be one of OWNER, MANAGER, STAFF");
  }
  return value;
}

/** Parses a required, non-empty string id field (e.g. outletId on a station). */
function parseRequiredId(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new HttpError(400, `${label} must be a non-empty string`);
  }
  return value.trim();
}

/** Parses an optional nullable id field (Staff.outletId). */
function parseOptionalId(
  value: unknown,
  label: string
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return parseRequiredId(value, label);
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

// ---------------------------------------------------------------------------
// Shared guards / lookups
// ---------------------------------------------------------------------------

/**
 * STAFF may only read the outlet they are assigned to. Callers must resolve
 * the record inside the caller's company first so cross-company ids stay 404.
 */
function assertStaffOutletAccess(auth: AuthContext, outletId: string): void {
  if (auth.role === "STAFF" && auth.outletId !== outletId) {
    throw new HttpError(
      403,
      "Forbidden: STAFF is not assigned to this outlet"
    );
  }
}

function assertCanManageRole(auth: AuthContext, targetRole: StaffRole): void {
  if (auth.role === "MANAGER" && targetRole === "OWNER") {
    throw new HttpError(403, "Forbidden: MANAGER cannot manage an OWNER");
  }
}

async function findOutletInCompany(
  prisma: PrismaClient,
  auth: AuthContext,
  outletId: string
) {
  return prisma.outlet.findFirst({
    where: { id: outletId, companyId: auth.companyId },
  });
}

// ---------------------------------------------------------------------------
// Outlets
// ---------------------------------------------------------------------------

export async function listOutlets(prisma: PrismaClient, auth: AuthContext) {
  assertPermission(auth.role, "outlet:read");

  if (auth.role === "STAFF") {
    const assignedOutletId = auth.outletId;
    if (!assignedOutletId) return [];
    return prisma.outlet.findMany({
      where: { id: assignedOutletId, companyId: auth.companyId },
      include: OUTLET_INCLUDE,
      orderBy: { name: "asc" },
    });
  }

  return prisma.outlet.findMany({
    where: { companyId: auth.companyId },
    include: OUTLET_INCLUDE,
    orderBy: { name: "asc" },
  });
}

export async function getOutlet(
  prisma: PrismaClient,
  auth: AuthContext,
  outletId: string
) {
  assertPermission(auth.role, "outlet:read");

  const outlet = await prisma.outlet.findFirst({
    where: { id: outletId, companyId: auth.companyId },
    include: OUTLET_INCLUDE,
  });
  if (!outlet) throw notFound("Outlet");

  assertStaffOutletAccess(auth, outlet.id);
  return outlet;
}

export async function createOutlet(
  prisma: PrismaClient,
  auth: AuthContext,
  rawBody: unknown
) {
  assertPermission(auth.role, "outlet:create");

  const body = asBody(rawBody);
  const name = parseName(body["name"]);

  // companyId always comes from the authenticated context, never the request.
  return prisma.outlet.create({
    data: { companyId: auth.companyId, name },
    include: OUTLET_INCLUDE,
  });
}

export async function updateOutlet(
  prisma: PrismaClient,
  auth: AuthContext,
  outletId: string,
  rawBody: unknown
) {
  assertPermission(auth.role, "outlet:update");

  // Resolve the tenant-scoped record first so another company's id is 404
  // regardless of the payload.
  const existing = await prisma.outlet.findFirst({
    where: { id: outletId, companyId: auth.companyId },
    select: { id: true },
  });
  if (!existing) throw notFound("Outlet");

  const body = asBody(rawBody);
  const name = parseName(body["name"]);

  const result = await prisma.outlet.updateMany({
    where: { id: outletId, companyId: auth.companyId },
    data: { name },
  });
  if (result.count === 0) throw notFound("Outlet");

  return prisma.outlet.findFirstOrThrow({
    where: { id: outletId, companyId: auth.companyId },
    include: OUTLET_INCLUDE,
  });
}

export async function deleteOutlet(
  prisma: PrismaClient,
  auth: AuthContext,
  outletId: string
): Promise<void> {
  assertPermission(auth.role, "outlet:delete");

  const result = await prisma.outlet.deleteMany({
    where: { id: outletId, companyId: auth.companyId },
  });
  if (result.count === 0) throw notFound("Outlet");
}

// ---------------------------------------------------------------------------
// Stations
// ---------------------------------------------------------------------------

export async function listStations(
  prisma: PrismaClient,
  auth: AuthContext,
  outletIdFilter?: string
) {
  assertPermission(auth.role, "station:read");

  let outletId: string | undefined;

  if (outletIdFilter !== undefined) {
    // getOutlet enforces tenant scope (404) and STAFF assignment (403).
    const outlet = await getOutlet(prisma, auth, outletIdFilter);
    outletId = outlet.id;
  } else if (auth.role === "STAFF") {
    if (!auth.outletId) return [];
    outletId = auth.outletId;
  }

  const where: Prisma.StationWhereInput = { companyId: auth.companyId };
  if (outletId !== undefined) where.outletId = outletId;

  return prisma.station.findMany({
    where,
    orderBy: [{ name: "asc" }, { createdAt: "asc" }],
  });
}

export async function getStation(
  prisma: PrismaClient,
  auth: AuthContext,
  stationId: string
) {
  assertPermission(auth.role, "station:read");

  const station = await prisma.station.findFirst({
    where: { id: stationId, companyId: auth.companyId },
  });
  if (!station) throw new HttpError(404, "Not found");

  assertStaffOutletAccess(auth, station.outletId);
  return station;
}

export async function createStation(
  prisma: PrismaClient,
  auth: AuthContext,
  rawBody: unknown
) {
  assertPermission(auth.role, "station:create");

  const body = asBody(rawBody);
  const name = parseName(body["name"]);
  const outletId = parseRequiredId(body["outletId"], "outletId");

  // The parent outlet must belong to the caller's company; a foreign outlet
  // id is indistinguishable from a missing one (404).
  const outlet = await findOutletInCompany(prisma, auth, outletId);
  if (!outlet) throw notFound("Outlet");

  return prisma.station.create({
    data: { companyId: auth.companyId, outletId: outlet.id, name },
  });
}

export async function updateStation(
  prisma: PrismaClient,
  auth: AuthContext,
  stationId: string,
  rawBody: unknown
) {
  assertPermission(auth.role, "station:update");

  const existing = await prisma.station.findFirst({
    where: { id: stationId, companyId: auth.companyId },
    select: { id: true },
  });
  if (!existing) throw new HttpError(404, "Not found");

  const body = asBody(rawBody);
  const data: { name?: string; outletId?: string } = {};

  if (body["name"] !== undefined) {
    data.name = parseName(body["name"]);
  }
  if (body["outletId"] !== undefined) {
    const outletId = parseRequiredId(body["outletId"], "outletId");
    const outlet = await findOutletInCompany(prisma, auth, outletId);
    if (!outlet) throw notFound("Outlet");
    data.outletId = outlet.id;
  }
  if (data.name === undefined && data.outletId === undefined) {
    throw new HttpError(
      400,
      "At least one of name or outletId is required"
    );
  }

  const result = await prisma.station.updateMany({
    where: { id: stationId, companyId: auth.companyId },
    data,
  });
  if (result.count === 0) throw new HttpError(404, "Not found");

  const updated = await prisma.station.findFirst({
    where: { id: stationId, companyId: auth.companyId },
  });
  if (!updated) throw new HttpError(404, "Not found");
  return updated;
}

export async function deleteStation(
  prisma: PrismaClient,
  auth: AuthContext,
  stationId: string
): Promise<void> {
  assertPermission(auth.role, "station:delete");

  const result = await prisma.station.deleteMany({
    where: { id: stationId, companyId: auth.companyId },
  });
  if (result.count === 0) throw new HttpError(404, "Not found");
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

export async function listStaff(prisma: PrismaClient, auth: AuthContext) {
  assertPermission(auth.role, "staff:read");

  const where: Prisma.StaffWhereInput = { companyId: auth.companyId };
  if (auth.role === "MANAGER") {
    // Managers can view/manage non-owner staff only.
    where.role = { not: "OWNER" };
  }

  return prisma.staff.findMany({
    where,
    orderBy: { createdAt: "asc" },
  });
}

export async function getStaff(
  prisma: PrismaClient,
  auth: AuthContext,
  staffId: string
) {
  assertPermission(auth.role, "staff:read");

  const target = await prisma.staff.findFirst({
    where: { id: staffId, companyId: auth.companyId },
  });
  if (!target) throw new HttpError(404, "Not found");

  assertCanManageRole(auth, target.role);
  return target;
}

export async function createStaff(
  prisma: PrismaClient,
  auth: AuthContext,
  rawBody: unknown
) {
  assertPermission(auth.role, "staff:create");

  const body = asBody(rawBody);
  const email = parseEmail(body["email"]);
  const role = parseRole(body["role"]);
  const outletId = parseOptionalId(body["outletId"], "outletId");

  if (auth.role === "MANAGER" && role === "OWNER") {
    throw new HttpError(403, "Forbidden: MANAGER cannot create an OWNER");
  }

  let resolvedOutletId: string | null = null;
  if (outletId !== undefined && outletId !== null) {
    const outlet = await findOutletInCompany(prisma, auth, outletId);
    if (!outlet) throw notFound("Outlet");
    resolvedOutletId = outlet.id;
  }

  if (role === "STAFF" && resolvedOutletId === null) {
    throw new HttpError(400, "STAFF must be assigned to an outlet");
  }

  const duplicate = await prisma.staff.findUnique({
    where: { email },
    select: { id: true },
  });
  if (duplicate) {
    throw new HttpError(
      409,
      "A staff member with this email already exists"
    );
  }

  try {
    return await prisma.staff.create({
      data: {
        companyId: auth.companyId,
        email,
        role,
        outletId: resolvedOutletId,
      },
    });
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new HttpError(
        409,
        "A staff member with this email already exists"
      );
    }
    throw err;
  }
}

export async function updateStaff(
  prisma: PrismaClient,
  auth: AuthContext,
  staffId: string,
  rawBody: unknown
) {
  assertPermission(auth.role, "staff:update");

  // Resolve the tenant-scoped record first: another company's staff id is
  // always 404, even when the caller is a MANAGER.
  const target = await prisma.staff.findFirst({
    where: { id: staffId, companyId: auth.companyId },
  });
  if (!target) throw new HttpError(404, "Not found");

  assertCanManageRole(auth, target.role);

  const body = asBody(rawBody);
  const data: { email?: string; role?: StaffRole; outletId?: string | null } =
    {};

  if (body["email"] !== undefined) {
    data.email = parseEmail(body["email"]);
  }
  if (body["role"] !== undefined) {
    const role = parseRole(body["role"]);
    if (auth.role === "MANAGER" && role === "OWNER") {
      throw new HttpError(
        403,
        "Forbidden: MANAGER cannot promote staff to OWNER"
      );
    }
    data.role = role;
  }
  if (body["outletId"] !== undefined) {
    const outletId = parseOptionalId(body["outletId"], "outletId");
    if (typeof outletId === "string") {
      const outlet = await findOutletInCompany(prisma, auth, outletId);
      if (!outlet) throw notFound("Outlet");
      data.outletId = outlet.id;
    } else {
      data.outletId = null;
    }
  }
  if (
    data.email === undefined &&
    data.role === undefined &&
    data.outletId === undefined
  ) {
    throw new HttpError(
      400,
      "At least one of email, role, or outletId is required"
    );
  }

  const resultingRole = data.role ?? target.role;
  const resultingOutletId =
    data.outletId !== undefined ? data.outletId : target.outletId;
  if (resultingRole === "STAFF" && resultingOutletId === null) {
    throw new HttpError(400, "STAFF must be assigned to an outlet");
  }

  try {
    const result = await prisma.staff.updateMany({
      where: { id: staffId, companyId: auth.companyId },
      data,
    });
    if (result.count === 0) throw new HttpError(404, "Not found");
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new HttpError(
        409,
        "A staff member with this email already exists"
      );
    }
    throw err;
  }

  const updated = await prisma.staff.findFirst({
    where: { id: staffId, companyId: auth.companyId },
  });
  if (!updated) throw new HttpError(404, "Not found");
  return updated;
}

export async function deleteStaff(
  prisma: PrismaClient,
  auth: AuthContext,
  staffId: string
): Promise<void> {
  assertPermission(auth.role, "staff:delete");

  const target = await prisma.staff.findFirst({
    where: { id: staffId, companyId: auth.companyId },
    select: { id: true, role: true },
  });
  if (!target) throw new HttpError(404, "Not found");

  assertCanManageRole(auth, target.role);

  const result = await prisma.staff.deleteMany({
    where: { id: staffId, companyId: auth.companyId },
  });
  if (result.count === 0) throw new HttpError(404, "Not found");
}
