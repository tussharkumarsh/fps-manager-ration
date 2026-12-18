"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { withView } from "@/lib/viewParam";
import type { SyncRun } from "@/types";

/** The dealer's recent auto-sync runs from the server (an admin passes the viewed dealer); null while loading. */
export function useSyncRuns(viewFpsId?: string): SyncRun[] | null {
  const [runs, setRuns] = useState<SyncRun[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    setRuns(null);
    apiFetch(withView("/api/sync-runs", viewFpsId))
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setRuns(d.success ? d.runs : []); })
      .catch(() => { if (!cancelled) setRuns([]); });
    return () => { cancelled = true; };
  }, [viewFpsId]);
  return runs;
}
