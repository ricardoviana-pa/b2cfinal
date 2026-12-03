import type { Express, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { sql } from "drizzle-orm";
import { visitorRateLimitKey } from "../lib/rate-limit-key";

export function parseBannerMetric(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).length !== 2) return null;
  if (r.event !== "impression" && r.event !== "accept" && r.event !== "essential") return null;
  if (r.device !== "mobile" && r.device !== "desktop") return null;
  return { event: r.event, device: r.device };
}

/** Daily totals only; no individual event rows, IDs, cookies, URL or ad signals. */
export function registerCookieBannerMetricsRoute(app: Express) {
  const limiter = rateLimit({ keyGenerator: visitorRateLimitKey, windowMs: 60_000, max: 30, standardHeaders: false, legacyHeaders: false });
  app.post(["/api/cookie-banner-metrics", "/api/management-cookie-banner-metrics"], limiter, async (req: Request, res: Response) => {
    res.status(204).end();
    const metric = parseBannerMetric(req.body);
    if (!metric) return;
    try {
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return;
      const table = req.path === "/api/management-cookie-banner-metrics"
        ? sql`management_cookie_banner_daily` : sql`cookie_banner_daily`;
      await db.execute(sql`
        INSERT INTO ${table} (day, device, event, total)
        VALUES (UTC_DATE(), ${metric.device}, ${metric.event}, 1)
        ON DUPLICATE KEY UPDATE total = total + 1
      `);
    } catch {
      console.warn("[cookie-banner-metrics] aggregate update failed");
    }
  });
}
