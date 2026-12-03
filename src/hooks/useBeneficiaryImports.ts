"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { withView } from "@/lib/viewParam";
import type { BeneficiaryImport } from "@/types";

/** Latest beneficiary-file upload per source FPS; call `reload` after a new upload. */
export function useBeneficiaryImports(viewFpsId: string | undefined, enabled = true) {
  const [imports, setImports] = useState<BeneficiaryImport[]>([]);
  const reload = useCallback(async () => {
    try {
      const res = await apiFetch(withView("/api/customers/imports", viewFpsId));
      const data = await res.json();
      if (res.ok && data.success) setImports(data.imports);
    } catch {
      // Non-fatal — the pages just show without the upload summary.
    }
  }, [viewFpsId]);
  useEffect(() => { if (enabled) reload(); }, [enabled, reload]);
  return { imports, reload };
}
