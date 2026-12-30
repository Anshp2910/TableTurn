
import type { PrismaClient, OrderSource, OrderStatus } from "../generated/prisma/client";
import type { AuthContext } from "../auth/context";
import { HttpError } from "../http/errors";

const VALID_SOURCES: OrderSource[] = [
  "COUNTER",
  "CAPTAIN",
  "TABLE_QR",
  "ORDER_DESK",
];

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED"],
  READY: ["SERVED"],
  SERVED: [],
  CANCELLED: [],
};

interface CreateOrderInput {
  source: OrderSource;
  items: Array<{
    menuItemId: string;
    quantity: number;
  }>;
}

export async function createOrder(
  prisma: PrismaClient,
  auth: AuthContext,
  input: CreateOrderInput
) {
  if (!VALID_SOURCES.includes(input.source)) {
    throw new HttpError(400, "Invalid order source");
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new HttpError(400, "At least one order item is required");
  }

  if (!auth.outletId) {
    throw new HttpError(400, "Staff member is not assigned to an outlet");
  }

  const menuItemIds = input.items.map((item) => item.menuItemId);

  if (
    input.items.some(
      (item) =>
        typeof item.menuItemId !== "string" ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0
    )
  ) {
    throw new HttpError(400, "Each item needs a valid menuItemId and positive integer quantity");
  }

  if (new Set(menuItemIds).size !== menuItemIds.length) {
    throw new HttpError(400, "Duplicate menu items are not allowed");
  }

  const prices = await prisma.menuItemOutletPrice.findMany({
    where: {
      companyId: auth.companyId,
      outletId: auth.outletId,
      menuItemId: { in: menuItemIds },
      menuItem: {
        companyId: auth.companyId,
        isPriceFlagged: false,
      },
    },
  });

  if (prices.length !== menuItemIds.length) {
    throw new HttpError(400, "One or more menu items are unavailable or have no valid price");
  }

  const priceByMenuItem = new Map(
    prices.map((price) => [price.menuItemId, price.price])
  );

  const orderItems = input.items.map((item) => {
    const unitPrice = priceByMenuItem.get(item.menuItemId)!;
    const lineTotal = unitPrice.mul(item.quantity);

    return {
      menuItemId: item.menuItemId,
      quantity: item.quantity,
      unitPrice,
      lineTotal,
    };
  });

  const totalAmount = orderItems.reduce(
    (total, item) => total.add(item.lineTotal),
    new (await import("../generated/prisma/client")).Prisma.Decimal(0)
  );

  return prisma.order.create({
    data: {
      companyId: auth.companyId,
      outletId: auth.outletId,
      createdByStaffId: auth.staffId,
      source: input.source,
      totalAmount,
      items: {
        create: orderItems,
      },
    },
    include: {
      items: true,
    },
  });
}

export async function updateOrderStatus(
  prisma: PrismaClient,
  auth: AuthContext,
  orderId: string,
  nextStatus: unknown
) {
      const validStatuses: OrderStatus[] = [
    "PLACED",
    "PREPARING",
    "READY",
    "SERVED",
    "CANCELLED",
  ];

  if (
    typeof nextStatus !== "string" ||
    !validStatuses.includes(nextStatus as OrderStatus)
  ) {
    throw new HttpError(400, "Invalid order status");
  }

  const targetStatus = nextStatus as OrderStatus;
      
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      companyId: auth.companyId,
      ...(auth.outletId ? { outletId: auth.outletId } : {}),
    },
  });

  if (!order) {
    throw new HttpError(404, "Order not found");
  }

  if (!ALLOWED_TRANSITIONS[order.status].includes(targetStatus)) {
    throw new HttpError(
      400,
      `Invalid order status transition: ${order.status} -> ${targetStatus}`
    );
  }

  return prisma.order.update({
    where: { id: order.id },
    data: { status: targetStatus },
    include: { items: true },
  });
}

export async function listOrders(
  prisma: PrismaClient,
  auth: AuthContext
) {
    if (!auth.outletId) {
  return [];
}
  return prisma.order.findMany({
    where: {
      companyId: auth.companyId,
      outletId: auth.outletId,
    },
    include: { items: true },
    orderBy: { createdAt: "desc" },
  });
}
