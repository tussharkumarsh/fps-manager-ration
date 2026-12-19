"use client";

import { useTranslation } from "@/lib/i18n/useTranslation";

/**
 * A note under the stock figures when the government stock register itself
 * shows an item below zero (more given out than came in). The app shows the
 * register as it is, so the dealer is told where the minus comes from.
 */
export function NegativeStockNote({ items }: { items: { label: string; closing: number; source?: string }[] }) {
  const { t } = useTranslation();
  const below = items.filter((i) => i.source === "register" && i.closing < 0).map((i) => i.label);
  if (below.length === 0) return null;
  return (
    <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
      {t("inventory.negativeStockNote", { items: below.join(", ") })}
    </p>
  );
}
