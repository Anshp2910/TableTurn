
import { Router } from "express";
import type { PrismaClient } from "../generated/prisma/client";
import {
  authenticate,
  getAuth,
  requirePermission,
} from "../auth/middleware";
import { HttpError } from "../http/errors";
import {
  createOrder,
  listOrders,
  updateOrderStatus,
} from "../services/order.service";

export function createOrderRouter(prisma: PrismaClient): Router {
  const router = Router();

  router.use(authenticate(prisma));

  // POST /orders - Create an order
  router.post("/", requirePermission("order:create"), async (req, res) => {
    const order = await createOrder(prisma, getAuth(req), req.body);
    res.status(201).json(order);
  });

  // GET /orders - List orders for authenticated company/outlet
  router.get("/", requirePermission("order:read"), async (req, res) => {
    const orders = await listOrders(prisma, getAuth(req));
    res.json(orders);
  });

  // PATCH /orders/:id/status - Update order status
  router.patch(
  "/:id/status",
  requirePermission("order:update-status"),
  async (req, res) => {
    const { status } = req.body;

    const allowedStatuses = [
      "PLACED",
      "PREPARING",
      "READY",
      "SERVED",
      "CANCELLED",
    ];

    if (
      typeof status !== "string" ||
      !allowedStatuses.includes(status)
    ) {
      throw new HttpError(400, "Invalid order status");
    }

    const orderId = req.params.id;

if (typeof orderId !== "string") {
  throw new HttpError(400, "Invalid order ID");
}
const order = await updateOrderStatus(
      prisma,
      getAuth(req),
      orderId,
      status as "PLACED" | "PREPARING" | "READY" | "SERVED" | "CANCELLED"
    );

    res.json(order);
  });

  return router;
}
