import { NextResponse } from "next/server";
import { apiRoute } from "@/server/route";
import { backendFetch } from "@/server/backendClient";
import { resolveEffectiveDealer } from "@/server/resolveEffectiveDealer";
import type { MachineDistribution } from "@/types";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/** Every saved month of the shop's machine distribution summary. */
export const GET = apiRoute(async (req, session) => {
  const { searchParams } = new URL(req.url);
  const dealer = await resolveEffectiveDealer(session, searchParams.get("viewFpsId"));
  const data = await backendFetch<{ records: MachineDistribution[] }>("/machine-distribution", {
    query: { fpsId: dealer.fpsId },
  });
  return NextResponse.json({ success: true, ...data });
});

export const PUT = apiRoute(async (req, session) => {
  // Admins only view a dealer's figures; the dealer enters their own.
  if (session.role === "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { year, month, entries } = await req.json();
  if (!year || !month) {
    return NextResponse.json({ error: "year and month are required" }, { status: 400 });
  }
  const data = await backendFetch<{ record: MachineDistribution }>("/machine-distribution", {
    method: "PUT",
    body: { fpsId: session.fpsId, year, month, entries },
  });
  return NextResponse.json({ success: true, ...data });
});
