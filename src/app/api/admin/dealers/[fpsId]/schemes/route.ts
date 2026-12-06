import { NextResponse } from "next/server";
import { apiRoute } from "@/server/route";
import { backendFetch } from "@/server/backendClient";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/** An admin sets which schemes a dealer's account shows (empty = every scheme). */
export const PUT = apiRoute<{ params: Promise<{ fpsId: string }> }>(async (req, session, { params }) => {
  if (session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { fpsId } = await params;
  const { schemes } = await req.json();
  if (!Array.isArray(schemes) || schemes.some((s) => typeof s !== "string")) {
    return NextResponse.json({ error: "schemes must be a list of names" }, { status: 400 });
  }
  await backendFetch("/auth/profile/schemes", {
    method: "PUT",
    body: { fpsId, schemes },
  });
  return NextResponse.json({ success: true });
});
