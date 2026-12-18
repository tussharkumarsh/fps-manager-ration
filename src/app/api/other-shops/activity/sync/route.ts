import { NextResponse } from "next/server";
import { apiRoute } from "@/server/route";
import { backendFetch, BackendError } from "@/server/backendClient";
import type { ShopMonthActivity } from "@/types";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/**
 * Fetches one shop's day-wise activity for one allocation month from the
 * gov portal and stores it — a live portal call, made from Reports → Shop
 * Activity. Body: { shopFpsId, year: "2026", month: "11" }. Refused for
 * admins: they view a dealer's stored months only, like the other portal fetches.
 */
export const POST = apiRoute(async (req, session) => {
  if (session.role === "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { shopFpsId, year, month } = await req.json();
  if (typeof shopFpsId !== "string" || !/^\d{6,20}$/.test(shopFpsId.trim())) {
    return NextResponse.json({ error: "A numeric FPS number is required" }, { status: 400 });
  }
  if (!/^\d{4}$/.test(String(year)) || !(Number(month) >= 1 && Number(month) <= 12)) {
    return NextResponse.json({ error: "year and month are required" }, { status: 400 });
  }
  try {
    const data = await backendFetch<{ record: ShopMonthActivity }>("/other-shops/activity/sync", {
      method: "POST",
      body: { shopFpsId: shopFpsId.trim(), year: String(year), month: String(Number(month)) },
    });
    return NextResponse.json({ success: true, record: data.record });
  } catch (error: unknown) {
    // The portal being down is a 502 from the backend: pass its message on.
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: error instanceof BackendError ? error.status : 502 });
  }
});
