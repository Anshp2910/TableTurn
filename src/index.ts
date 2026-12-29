import { createOrderRouter } from "./routes/order.routes";
import express, { Request, Response } from "express";
import {
  processMenuRowWithStores,
  generateMenuImportReport,
  createDefaultSlice1Stores,
  getBillLayout,
  getSPOCName,
} from "./services/menu-import.service";
import {
  calculateTabItems,
  formatBillGSTLine,
  GST_RATES,
} from "./services/tax-calculation.service";
import {
  createSlice1Context,
  createTab,
  addTabItems,
  processPayment,
  getTabDetails,
  formatBillSummary,
} from "./services/tab.service";
import { HappyHourConfigStore, createHappyHourConfigStore, setHappyHourConfig } from "./models/HappyHourConfig";
import { MenuItem } from "./models/MenuItem";
import type { PrismaClient } from "./generated/prisma/client";
import { createPrismaClient } from "./db/prisma";
import { errorHandler } from "./http/errors";
import { createTenantRouter } from "./routes/tenant.routes";

export interface AppDependencies {
  /** Injected Prisma client (tests pass one bound to a temporary database). */
  prisma?: PrismaClient;
}

/**
 * Builds the Express application. Slice 1 in-memory stores are created per
 * app instance so tests stay isolated; tenant-scoped routes (/me, /outlets,
 * /stations, /staff) persist to the Prisma database.
 */
export function createApp(deps: AppDependencies = {}): express.Express {
  const app = express();
  app.use(express.json());

  // ============================================================================
  // Slice 1 Context — in-memory stores (pre-seeded with reference data)
  // Per D-010: Happy Hour window is configurable, not hardcoded.
  // ============================================================================
  const { locationStore, stationStore, routingRuleStore } =
    createDefaultSlice1Stores();

  const hhConfigStore: HappyHourConfigStore = createHappyHourConfigStore();
  // Default HH window: 5:00 PM – 8:00 PM (configurable per D-010)
  setHappyHourConfig(hhConfigStore, {
    id: "hh-default",
    locationId: "loc-anjuna",
    startTime: "17:00",
    endTime: "20:00",
    isActive: true,
  });
  setHappyHourConfig(hhConfigStore, {
    id: "hh-morjim",
    locationId: "loc-morjim",
    startTime: "17:00",
    endTime: "20:00",
    isActive: true,
  });

  const menuItemById: Map<string, MenuItem> = new Map();

  const slice1Ctx = createSlice1Context(
    hhConfigStore,
    stationStore,
    menuItemById
  );

  // ============================================================================
  // Legacy in-memory storage (preserved for backward compatibility)
  // ============================================================================
  const tabs: Map<string, any> = new Map();
  let nextTabId = 1;

  // ============================================================================
  // GET /health - Health check
  // ============================================================================
  app.get("/health", (req: Request, res: Response) => {
    res.json({ status: "success", message: "API is healthy" });
  });

  // ============================================================================
  // GET / - Root endpoint
  // ============================================================================
  app.get("/", (req: Request, res: Response) => {
    res.json({ status: "success", message: "TableTurn API" });
  });

  // ============================================================================
  // POST /menu/import - Import and normalize menu rows (Slice 1)
  // ============================================================================
  app.post("/menu/import", (req: Request, res: Response) => {
    const rows = req.body as Array<{
      code: string;
      name: string;
      category: string;
      station: string;
      location?: string;
      price: string | number;
      hhMarked: boolean;
      explicitHHPrice?: number;
    }>;

    if (!rows || !Array.isArray(rows)) {
      return res.status(400).json({
        error: "Invalid request body. Expected array of menu rows.",
      });
    }

    const processed: MenuItem[] = rows.map((row, idx) =>
      processMenuRowWithStores(
        row,
        locationStore,
        stationStore,
        routingRuleStore,
        idx + 1
      )
    );

    // Store imported items for tab ordering
    for (const item of processed) {
      menuItemById.set(item.id, item);
    }

    const { markdown, csv } = generateMenuImportReport(
      processed,
      locationStore,
      stationStore
    );

    return res.json({
      spoc: getSPOCName(),
      billLayout: getBillLayout(),
      totalRows: processed.length,
      flaggedRows: processed.filter(i => i.importStatus === 'FLAGGED').length,
      report: { markdown, csv },
      items: processed,
    });
  });

  // ============================================================================
  // POST /tab/create - Create a new tab/bill (Slice 1)
  // ============================================================================
  app.post("/tab/create", (req: Request, res: Response) => {
    const { locationId, tableOrBedRef } = req.body as {
      locationId?: string;
      tableOrBedRef?: string;
    };

    if (!locationId || !tableOrBedRef) {
      return res.status(400).json({
        error: "locationId and tableOrBedRef are required",
      });
    }

    const tab = createTab(slice1Ctx, locationId, tableOrBedRef);

    // Also keep legacy tabs map for backward compatibility
    const legacyTabId = `tab-${nextTabId++}`;
    tabs.set(legacyTabId, {
      id: legacyTabId,
      items: [],
      amountPaid: 0,
      balanceDue: 0,
      status: "open",
      clientSPOC: getSPOCName(),
      billLayout: getBillLayout(),
    });

    return res.json({
      tabId: tab.id,
      legacyTabId,
      tab: {
        id: tab.id,
        tableOrBedRef: tab.tableOrBedRef,
        status: tab.status,
        currency: tab.currency,
        grandTotalInr: tab.grandTotalInr,
        balanceDueInr: tab.balanceDueInr,
      },
    });
  });

  // ============================================================================
  // POST /tab/items - Add items to a tab with order-time Happy Hour pricing
  // ============================================================================
  app.post("/tab/items", (req: Request, res: Response) => {
    const { tabId, items } = req.body as {
      tabId: string;
      items: Array<{
        menuItemId: string;
        quantity: number;
        orderedAt: string | Date; // required — exact order time
      }>;
    };

    if (!tabId || !items || !Array.isArray(items)) {
      return res.status(400).json({
        error: "tabId and items array are required",
      });
    }

    // Parse orderedAt timestamps
    const parsedItems = items.map((item) => ({
      menuItemId: item.menuItemId,
      quantity: item.quantity,
      orderedAt: typeof item.orderedAt === "string" ? new Date(item.orderedAt) : item.orderedAt,
    }));

    try {
      const result = addTabItems(slice1Ctx, tabId, parsedItems);
      return res.json({
        tabId: result.tabId,
        tabItems: result.tabItems,
        summary: result.summary,
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  // ============================================================================
  // POST /tab/pay - Process partial payment (Slice 1)
  // Per D-007: tab stays OPEN with remaining balance due.
  // Per D-008: card-only, INR only.
  // ============================================================================
  app.post("/tab/pay", (req: Request, res: Response) => {
    const { tabId, amount } = req.body;

    const tab = slice1Ctx.tabStore.byId.get(tabId);
    if (!tab) {
      return res.status(404).json({ error: "Tab not found" });
    }

    if (
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return res.status(400).json({ error: "Payment amount must be positive" });
    }

    const balanceDueInr = Math.round(tab.balanceDueInr * 100) / 100;
    if (amount - balanceDueInr > 1e-9) {
      return res.status(400).json({
        error: "Payment exceeds balance due",
        balanceDue: balanceDueInr,
      });
    }

    try {
      const result = processPayment(slice1Ctx, tabId, amount);
      return res.json({
        tabId: result.tabId,
        amountPaid: result.amountPaidInr,
        balanceDue: result.balanceDueInr,
        status: result.status,
        note: result.note,
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  // ============================================================================
  // GET /tab/:tabId - Get tab details (Slice 1)
  // ============================================================================
  app.get("/tab/:tabId", (req: Request, res: Response) => {
    const tabId = String(req.params.tabId ?? "");

    try {
      const details = getTabDetails(slice1Ctx, tabId);
      const summary = formatBillSummary(details.tab);

      return res.json({
        tabId: details.tab.id,
        tableOrBedRef: details.tab.tableOrBedRef,
        status: details.tab.status,
        currency: details.tab.currency,
        items: details.items.map((item) => ({
          id: item.id,
          menuItemName: item.menuItemName,
          stationName: item.stationName,
          quantity: item.quantity,
          orderedAt: item.orderedAt,
          pricingTier: item.pricingTier,
          unitPriceInr: item.unitPriceInr,
          appliedGstRate: item.appliedGstRate,
          lineTotalInr: item.lineTotalInr,
          lineGstInr: item.lineGstInr,
        })),
        summary,
        gstLine: details.gstLine,
        gstBreakdownInternal: summary.gstBreakdownInternal,
      });
    } catch (err: any) {
      return res.status(404).json({ error: err.message });
    }
  });

  // ============================================================================
  // GET /decision-log - Get the decision log
  // ============================================================================
  app.get("/decision-log", (req: Request, res: Response) => {
    return res.json({
      decisions: [
        {
          id: "D-001",
          date: "2026-12-23",
          topic: "Single Point of Contact (SPOC)",
          status: "Confirmed",
          decision: "Ansh Patel named as single point of contact for Sunset Shacks LLP.",
          source: "Marissa Fernandes (Operations Manager)",
          impact: "All client clarifications and status notes route through Ansh.",
        },
        {
          id: "D-002",
          date: "2026-12-23",
          topic: "Happy hour pricing",
          status: "Confirmed",
          decision:
            'For bar items marked "HH" without a specific price, charge 70% of the normal price, rounded to the nearest ₹10. Food items are excluded from happy hour (ignore "HH" on food items). Happy Hour eligibility is evaluated strictly by each item\'s ordered_at timestamp (locked per item at order time), not by bill-print or tab-close time.',
          source: "Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm; clarified 26 Dec 2026)",
          impact: "Apply during menu import & order-time pricing calculation.",
        },
        {
          id: "D-003",
          date: "2026-12-23",
          topic: "Price formats (MRP / blank)",
          status: "Assumed (Pending)",
          decision: "Do not load a default price. Flag rows marked 'MRP' or blank for Sunset Shacks manual review.",
          source: "Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm)",
          impact: "Surface flagged rows in the menu import report. Track in Friday 6 pm status note.",
        },
        {
          id: "D-004",
          date: "2026-12-23",
          topic: "Duplicate codes & station variants",
          status: "Assumed (Pending)",
          decision:
            'Map "ANJUM" to "Anjuna". Collapse station name variants (e.g., KIT/Kitchen, TAN/Tandoor, PIZ/Pizza) into one canonical station each.',
          source: "Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm)",
          impact: "Revisit once client confirms final naming. Track in Friday 6 pm status note.",
        },
        {
          id: "D-005",
          date: "2026-12-23",
          topic: "Pizza routing at Morjim",
          status: "Assumed (Pending)",
          decision: "Route Morjim pizza items to the Kitchen station for now (no dedicated pizza oven at Morjim).",
          source: "Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm)",
          impact: "Track in Friday 6 pm status note until finalized.",
        },
        {
          id: "D-006",
          date: "2026-12-23",
          topic: "GST rates",
          status: "Confirmed",
          decision: "Food: 5% · Bar: 18% · Beach rentals: 18%.",
          source: "Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm)",
          impact: "Apply per item category during billing/tax calculation.",
        },
        {
          id: "D-007",
          date: "2026-12-23",
          topic: "Part payment",
          status: "Confirmed",
          decision: "Allowed. The tab stays open with the remaining balance due.",
          source: "Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm)",
          impact: "Tab status must support partial settlement and running balance.",
        },
        {
          id: "D-008",
          date: "2026-12-23",
          topic: "Foreign currency",
          status: "Confirmed",
          decision: "Not supported. Cards only; bill displays the INR (₹) amount only.",
          source: "Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm)",
          impact: "No multi-currency conversion or display on bills.",
        },
        {
          id: "D-009",
          date: "2026-12-23",
          topic: "Bill layout (GST display)",
          status: "Assumed (Pending)",
          decision:
            "Display a single GST line on the printed tab bill until Sunset Shacks decides whether to split by tax rate.",
          source: "Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm)",
          impact: "Track in Friday 6 pm status note until finalized.",
        },
        {
          id: "D-010",
          date: "2026-12-26",
          topic: "Happy hour cutoff times",
          status: "Assumed (Pending)",
          decision: "Exact Happy Hour start and end cutoff times stored as configurable settings rather than hardcoded until Sunset Shacks confirms the official window. Applied at order time via each item's ordered_at timestamp.",
          source: "Marissa Fernandes (Email, 26 Dec 2026)",
          impact: "Configure per location; keep configurable so window can change without code change.",
        },
      ],
    });
  });

  // ============================================================================
  // GET /gst-rates - Get configured GST rates
  // ============================================================================
  app.get("/gst-rates", (req: Request, res: Response) => {
    return res.json(GST_RATES);
  });

  // ============================================================================
  // POST /bill/format - Get bill GST line format
  // ============================================================================
  app.post("/bill/format", (req: Request, res: Response) => {
    const { items, billLayout } = req.body;

    if (!items || !Array.isArray(items)) {
      return res.status(400).json({ error: "Items array is required" });
    }

    const tabItems = items.map((item: any) => {
      const category = item.category as keyof typeof GST_RATES;
      return {
        ...item,
        gstRate: item.gstRate ?? GST_RATES[category] ?? 18,
        gstAmount: 0,
        total: 0,
      };
    });

    const calculated = calculateTabItems(tabItems);
    const gstLine = formatBillGSTLine(calculated, billLayout);

    return res.json({ gstLine, billLayout });
  });

  const prisma = deps.prisma ?? createPrismaClient();

  app.use(createTenantRouter(prisma));
  app.use("/orders", createOrderRouter(prisma));

  // Central error handler: HttpError -> status/JSON; malformed JSON -> 400.
  app.use(errorHandler);

  return app;
}

const port = process.env.PORT || 3000;
const app = createApp();

if (require.main === module) {
  app.listen(port, () => {
    console.log(`TableTurn API running at http://localhost:${port}`);
  });
}

export default app;
