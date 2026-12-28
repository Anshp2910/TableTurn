import type { NextFunction, Request, Response } from "express";
import type { PrismaClient } from "../generated/prisma/client";
import { HttpError } from "../http/errors";
import {
  hasPermission,
  type Permission,
} from "../services/access-control.service";
import type { AuthContext } from "./context";

/**
 * Identity header used until a real login/session flow exists. The value is
 * resolved against the Staff table on every request, so role or company
 * changes persisted in the database take effect immediately.
 */
export const STAFF_ID_HEADER = "x-staff-id";

export function getAuth(req: Request): AuthContext {
  if (!req.auth) {
    throw new HttpError(401, "Authentication required");
  }
  return req.auth;
}

export function authenticate(prisma: PrismaClient) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const staffId = req.header(STAFF_ID_HEADER)?.trim();
    if (!staffId) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    const staff = await prisma.staff.findUnique({ where: { id: staffId } });
    if (!staff) {
      res.status(401).json({ error: "Invalid staff credentials" });
      return;
    }

    req.auth = {
      staffId: staff.id,
      companyId: staff.companyId,
      outletId: staff.outletId,
      role: staff.role,
      email: staff.email,
    };
    next();
  };
}

/**
 * Route-level RBAC guard. Runs before the handler so unauthorised roles get a
 * 403 without parsing the body or touching tenant data.
 */
export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    if (!hasPermission(auth.role, permission)) {
      res
        .status(403)
        .json({ error: `Forbidden: ${auth.role} cannot perform ${permission}` });
      return;
    }
    next();
  };
}
