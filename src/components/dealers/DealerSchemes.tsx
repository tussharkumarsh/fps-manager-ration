"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { latestOwnFileCards } from "@/lib/familySummary";
import { schemeCounts } from "@/lib/schemes";
import { useTranslation } from "@/lib/i18n/useTranslation";
import SchemeChoice from "@/components/schemes/SchemeChoice";
import type { Customer } from "@/types";

/**
 * Dealers → one dealer's scheme choice, set by an admin. The choices are the
 * schemes on that dealer's latest own beneficiary file (else all his cards),
 * as on the dealer's own Profile.
 */
export default function DealerSchemes({ fpsId, name, saved, onSaved }: {
  fpsId: string;
  name: string;
  saved: string[];
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setCustomers(null);
    setError("");
    apiFetch(`/api/customers?viewFpsId=${encodeURIComponent(fpsId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!live) return;
        if (!data.success) throw new Error(data.error || "Failed to load cards");
        setCustomers(data.customers ?? []);
      })
      .catch((err) => live && setError(err instanceof Error ? err.message : "Failed to load cards"));
    return () => { live = false; };
  }, [fpsId]);

  const options = useMemo(() => {
    if (!customers) return [];
    const own = latestOwnFileCards(customers, fpsId);
    return schemeCounts(own && own.length > 0 ? own : customers, saved);
  }, [customers, fpsId, saved]);

  const save = async (schemes: string[]) => {
    const res = await apiFetch(`/api/admin/dealers/${encodeURIComponent(fpsId)}/schemes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ schemes }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || "Failed to save");
    onSaved();
  };

  return (
    <div className="mt-4 rounded-xl border border-gray-200 p-4">
      <div className="text-sm font-medium text-gray-900">{t("dealers.schemesTitle", { name })}</div>
      <div className="text-xs text-gray-500 mt-0.5 mb-3">{t("dealers.schemesSub")}</div>
      {error ? (
        <div className="text-sm text-red-700">✕ {error}</div>
      ) : !customers ? (
        <div className="text-sm text-gray-400">{t("common.loading")}</div>
      ) : (
        <SchemeChoice options={options} saved={saved} onSave={save} compact />
      )}
    </div>
  );
}
