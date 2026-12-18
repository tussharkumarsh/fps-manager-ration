"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { latestOwnFileCards, schemeChoiceCards } from "@/lib/familySummary";
import { withView } from "@/lib/viewParam";
import { schemeCounts } from "@/lib/schemes";
import { useTranslation } from "@/lib/i18n/useTranslation";
import SchemeChoice from "@/components/schemes/SchemeChoice";
import type { Customer, Transaction } from "@/types";

/**
 * Dealers → one dealer's scheme choice, set by an admin. The choices are the
 * schemes on the cards his Customer Master lists, counted as on his own
 * Profile (schemeChoiceCards). His transactions are loaded only when he has
 * no beneficiary file of his own, as only then do they decide his cards.
 */
export default function DealerSchemes({ fpsId, name, saved, onSaved }: {
  fpsId: string;
  name: string;
  saved: string[];
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  // null while needed and loading; [] when not needed.
  const [transactions, setTransactions] = useState<Transaction[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setCustomers(null);
    setTransactions(null);
    setError("");
    apiFetch(withView("/api/customers", fpsId))
      .then((r) => r.json())
      .then(async (data) => {
        if (!live) return;
        if (!data.success) throw new Error(data.error || "Failed to load cards");
        const cards: Customer[] = data.customers ?? [];
        if (cards.length > 0 && latestOwnFileCards(cards, fpsId) === null) {
          const tx = await apiFetch(withView("/api/transactions/all", fpsId)).then((r) => r.json());
          if (!live) return;
          if (!tx.success) throw new Error(tx.error || "Failed to load transactions");
          setTransactions(tx.transactions ?? []);
        } else {
          setTransactions([]);
        }
        setCustomers(cards);
      })
      .catch((err) => live && setError(err instanceof Error ? err.message : "Failed to load cards"));
    return () => { live = false; };
  }, [fpsId]);

  const options = useMemo(() => {
    if (!customers || !transactions) return [];
    return schemeCounts(schemeChoiceCards(customers, transactions, fpsId), saved);
  }, [customers, transactions, fpsId, saved]);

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
      ) : !customers || !transactions ? (
        <div className="text-sm text-gray-400">{t("common.loading")}</div>
      ) : (
        <SchemeChoice options={options} saved={saved} onSave={save} compact />
      )}
    </div>
  );
}
