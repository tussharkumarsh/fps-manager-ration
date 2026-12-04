import { NextResponse } from "next/server";
import { apiRoute } from "@/server/route";
import { backendFetch } from "@/server/backendClient";
import { resolveEffectiveDealer } from "@/server/resolveEffectiveDealer";
import type { StockFigure } from "@/types";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/**
 * Saved stock per commodity for a ration month (?year=&month=) or over all
 * of them (?month=ALL): the dealer's own, or for an admin the dealer in
 * ?viewFpsId=, or every dealer's together without it.
 */
export const GET = apiRoute(async (req, session) => {
  const { searchParams } = new URL(req.url);
  const year = searchParams.get("year") ?? undefined;
  const month = searchParams.get("month");
  if (!month || (month !== "ALL" && !year)) {
    return NextResponse.json({ error: "year and month are required" }, { status: 400 });
  }
  const viewFpsId = searchParams.get("viewFpsId");
  const allDealers = session.role === "admin" && !viewFpsId;
  const fpsId = allDealers ? undefined : (await resolveEffectiveDealer(session, viewFpsId)).fpsId;
  const data = await backendFetch<{ stock: StockFigure[] }>("/inventory/stock", { query: { fpsId, year, month } });
  return NextResponse.json({ success: true, stock: data.stock });
});
