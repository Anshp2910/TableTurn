/**
 * Role-based access control matrix.
 *
 * OWNER   - full access to every resource in their own company.
 * MANAGER - manage outlets and stations; view and manage non-owner staff.
 * STAFF   - read-only/operational access to the outlet and stations they are
 *           assigned to; cannot create/delete outlets or manage staff.
 *
 * Company scoping is enforced separately in tenancy.service.ts: a record that
 * belongs to another company is always a 404, never a 403.
 */

import type { StaffRole } from "../generated/prisma/client";
import { HttpError } from "../http/errors";

export const STAFF_ROLES: readonly StaffRole[] = ["OWNER", "MANAGER", "STAFF"];

export type Permission =
  | "outlet:read"
  | "outlet:create"
  | "outlet:update"
  | "outlet:delete"
  | "station:read"
  | "station:create"
  | "station:update"
  | "station:delete"
  | "staff:read"
  | "staff:create"
  | "staff:update"
  | "staff:delete"
  | "order:read"
  | "order:create"
  | "order:update-status";

export const ALL_PERMISSIONS: readonly Permission[] = [
  "outlet:read",
  "outlet:create",
  "outlet:update",
  "outlet:delete",
  "station:read",
  "station:create",
  "station:update",
  "station:delete",
  "staff:read",
  "staff:create",
  "staff:update",
  "staff:delete",
  "order:read",
  "order:create",
  "order:update-status",
];

export const ROLE_PERMISSIONS: Record<StaffRole, ReadonlySet<Permission>> = {
  OWNER: new Set<Permission>(ALL_PERMISSIONS),
  MANAGER: new Set<Permission>([
    "outlet:read",
    "outlet:create",
    "outlet:update",
    "outlet:delete",
    "station:read",
    "station:create",
    "station:update",
    "station:delete",
    "staff:read",
    "staff:create",
    "staff:update",
    "staff:delete",
    "order:read",
    "order:create",
    "order:update-status",
  ]),
  STAFF: new Set<Permission>([
  "outlet:read",
  "station:read",
  "order:read",
  "order:create",
  "order:update-status",
]),
};

export function isStaffRole(value: unknown): value is StaffRole {
  return (
    typeof value === "string" &&
    (STAFF_ROLES as readonly string[]).includes(value)
  );
}

export function hasPermission(role: StaffRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function assertPermission(role: StaffRole, permission: Permission): void {
  if (!hasPermission(role, permission)) {
    throw new HttpError(
      403,
      `Forbidden: ${role} cannot perform ${permission}`
    );
  }
}
