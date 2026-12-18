import { NextResponse } from "next/server";
import { apiRoute } from "@/server/route";
import { backendFetch } from "@/server/backendClient";
import { resolveEffectiveDealer } from "@/server/resolveEffectiveDealer";
import type { GoshwaraStartStock } from "@/types";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/** The daily goshwara's saved start-of-month stock for ?year=&month= (an admin may pass ?viewFpsId=). */
export const GET = apiRoute(async (req, session) => {
  const { searchParams } = new URL(req.url);
  const year = searchParams.get("year");
  const month = searchParams.get("month");
  if (!year || !month) {
    return NextResponse.json({ error: "year and month are required" }, { status: 400 });
  }
  const dealer = await resolveEffectiveDealer(session, searchParams.get("viewFpsId"));
  const data = await backendFetch<{ start: GoshwaraStartStock | null }>("/goshwara/start", {
    query: { fpsId: dealer.fpsId, year, month },
  });
  return NextResponse.json({ success: true, ...data });
});

/** Saves the dealer's own figures. Admins only view a dealer's goshwara. */
export const PUT = apiRoute(async (req, session) => {
  if (session.role === "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { year, month, entries } = await req.json();
  if (!year || !month) {
    return NextResponse.json({ error: "year and month are required" }, { status: 400 });
  }
  const data = await backendFetch<{ start: GoshwaraStartStock }>("/goshwara/start", {
    method: "PUT",
    body: { fpsId: session.fpsId, year, month, entries },
  });
  return NextResponse.json({ success: true, ...data });
});

/** Drops the dealer's saved figures, so the goshwara uses the government register again. */
export const DELETE = apiRoute(async (req, session) => {
  if (session.role === "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const year = searchParams.get("year");
  const month = searchParams.get("month");
  if (!year || !month) {
    return NextResponse.json({ error: "year and month are required" }, { status: 400 });
  }
  await backendFetch("/goshwara/start", { method: "DELETE", query: { fpsId: session.fpsId, year, month } });
  return NextResponse.json({ success: true });
});
