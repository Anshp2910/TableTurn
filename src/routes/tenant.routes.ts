import { Router, type Request } from "express";
import type { PrismaClient } from "../generated/prisma/client";
import { authenticate, getAuth, requirePermission } from "../auth/middleware";
import { HttpError } from "../http/errors";
import * as tenancy from "../services/tenancy.service";

function pathParam(req: Request, name: string): string {
  const value = req.params[name];
  if (typeof value !== "string" || value.length === 0) {
    throw new HttpError(400, `Missing path parameter: ${name}`);
  }
  return value;
}

/**
 * Tenant-scoped API: /me, /outlets, /stations, /staff.
 *
 * Every route requires an authenticated Staff identity (x-staff-id header),
 * which supplies companyId and role. Mutating routes additionally pass a
 * role-permission guard; services re-check permissions and scope every query
 * to the caller's company.
 */
export function createTenantRouter(prisma: PrismaClient): Router {
  const router = Router();

  // Only tenant API paths require authentication, so unknown paths elsewhere
  // keep their normal 404 behaviour instead of turning into 401s.
  router.use(
    ["/me", "/outlets", "/stations", "/staff"],
    authenticate(prisma)
  );

  // -------------------------------------------------------------------------
  // Current identity
  // -------------------------------------------------------------------------
  router.get("/me", (req, res) => {
    res.json(getAuth(req));
  });

  // -------------------------------------------------------------------------
  // Outlets
  // -------------------------------------------------------------------------
  router.get("/outlets", async (req, res) => {
    res.json(await tenancy.listOutlets(prisma, getAuth(req)));
  });

  router.post(
    "/outlets",
    requirePermission("outlet:create"),
    async (req, res) => {
      const outlet = await tenancy.createOutlet(
        prisma,
        getAuth(req),
        req.body
      );
      res.status(201).json(outlet);
    }
  );

  router.get("/outlets/:id", async (req, res) => {
    res.json(
      await tenancy.getOutlet(prisma, getAuth(req), pathParam(req, "id"))
    );
  });

  router.patch(
    "/outlets/:id",
    requirePermission("outlet:update"),
    async (req, res) => {
      res.json(
        await tenancy.updateOutlet(
          prisma,
          getAuth(req),
          pathParam(req, "id"),
          req.body
        )
      );
    }
  );

  router.delete(
    "/outlets/:id",
    requirePermission("outlet:delete"),
    async (req, res) => {
      await tenancy.deleteOutlet(prisma, getAuth(req), pathParam(req, "id"));
      res.status(204).end();
    }
  );

  // -------------------------------------------------------------------------
  // Stations
  // -------------------------------------------------------------------------
  router.get("/stations", async (req, res) => {
    const rawOutletId = req.query["outletId"];
    let outletId: string | undefined;
    if (rawOutletId !== undefined) {
      if (typeof rawOutletId !== "string" || rawOutletId.length === 0) {
        throw new HttpError(
          400,
          "outletId query parameter must be a non-empty string"
        );
      }
      outletId = rawOutletId;
    }
    res.json(await tenancy.listStations(prisma, getAuth(req), outletId));
  });

  router.post(
    "/stations",
    requirePermission("station:create"),
    async (req, res) => {
      const station = await tenancy.createStation(
        prisma,
        getAuth(req),
        req.body
      );
      res.status(201).json(station);
    }
  );

  router.get("/stations/:id", async (req, res) => {
    res.json(
      await tenancy.getStation(prisma, getAuth(req), pathParam(req, "id"))
    );
  });

  router.patch(
    "/stations/:id",
    requirePermission("station:update"),
    async (req, res) => {
      res.json(
        await tenancy.updateStation(
          prisma,
          getAuth(req),
          pathParam(req, "id"),
          req.body
        )
      );
    }
  );

  router.delete(
    "/stations/:id",
    requirePermission("station:delete"),
    async (req, res) => {
      await tenancy.deleteStation(prisma, getAuth(req), pathParam(req, "id"));
      res.status(204).end();
    }
  );

  // -------------------------------------------------------------------------
  // Staff
  // -------------------------------------------------------------------------
  router.get(
    "/staff",
    requirePermission("staff:read"),
    async (req, res) => {
      res.json(await tenancy.listStaff(prisma, getAuth(req)));
    }
  );

  router.post(
    "/staff",
    requirePermission("staff:create"),
    async (req, res) => {
      const staff = await tenancy.createStaff(prisma, getAuth(req), req.body);
      res.status(201).json(staff);
    }
  );

  router.get(
    "/staff/:id",
    requirePermission("staff:read"),
    async (req, res) => {
      res.json(
        await tenancy.getStaff(prisma, getAuth(req), pathParam(req, "id"))
      );
    }
  );

  router.patch(
    "/staff/:id",
    requirePermission("staff:update"),
    async (req, res) => {
      res.json(
        await tenancy.updateStaff(
          prisma,
          getAuth(req),
          pathParam(req, "id"),
          req.body
        )
      );
    }
  );

  router.delete(
    "/staff/:id",
    requirePermission("staff:delete"),
    async (req, res) => {
      await tenancy.deleteStaff(prisma, getAuth(req), pathParam(req, "id"));
      res.status(204).end();
    }
  );

  return router;
}
