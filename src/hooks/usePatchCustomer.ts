"use client";

import { useCallback } from "react";
import { useStore } from "@/store/useStore";
import { apiFetch } from "@/lib/apiFetch";
import type { Customer } from "@/types";

/** Saves a change to one Customer Master card, then applies it to the local store. */
export function usePatchCustomer() {
  const updateCustomer = useStore((s) => s.updateCustomer);
  return useCallback(
    async (srcNo: string, patch: Partial<Customer>) => {
      try {
        const res = await apiFetch("/api/customers", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ srcNo, ...patch }),
        });
        if (!res.ok) return;
        updateCustomer(srcNo, patch);
      } catch {
        // Non-fatal — local state stays unchanged, matching what's actually stored.
      }
    },
    [updateCustomer]
  );
}
