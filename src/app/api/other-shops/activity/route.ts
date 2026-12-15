import { NextResponse } from "next/server";
import { apiRoute } from "@/server/route";
import { backendFetch } from "@/server/backendClient";
import type { ShopMonthActivity } from "@/types";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/**
 * Stored day-wise activity (every saved month) for the given shops
 * (?ids=a,b,c). Public portal data, the same for every dealer.
 */
export const GET = apiRoute(async (req) => {
  const ids = new URL(req.url).searchParams.get("ids") || "";
  const data = await backendFetch<{ records: ShopMonthActivity[] }>("/other-shops/activity", { query: { ids } });
  return NextResponse.json({ success: true, records: data.records });
});
