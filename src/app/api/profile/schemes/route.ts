import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { BackendError, backendFetch } from "@/server/backendClient";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/** Saves which schemes the signed-in user sees in Customer Master. */
export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.fpsId) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const { schemes } = await req.json();
    if (!Array.isArray(schemes) || schemes.some((s) => typeof s !== "string")) {
      return NextResponse.json({ error: "schemes must be a list of names" }, { status: 400 });
    }
    await backendFetch("/auth/profile/schemes", {
      method: "PUT",
      body: { fpsId: session.fpsId, schemes },
    });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    if (error instanceof BackendError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
