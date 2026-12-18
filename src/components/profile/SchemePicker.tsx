"use client";

import { useMemo } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import { customerMasterCards } from "@/lib/familySummary";
import { schemeCounts } from "@/lib/schemes";
import { useTranslation } from "@/lib/i18n/useTranslation";
import SchemeChoice from "@/components/schemes/SchemeChoice";

/**
 * Profile → which schemes Customer Master, Dashboard, Transactions and Reports show. The choices are the
 * schemes found on the cards Customer Master lists (AAY, PHH, NPH, …): the dealer's own, or for
 * the admin those of the dealer being viewed, or of every dealer.
 */
export default function SchemePicker() {
  const { t } = useTranslation();
  const { data: session } = useSession();
  const { customers, transactions, settings, viewingDealer } = useStore();
  const isAdmin = session?.role === "admin";
  // Same choice as Customer Master: the admin with no dealer picked sees every dealer.
  const dealerFpsId = isAdmin && !viewingDealer ? null : viewingDealer?.fpsId ?? settings.fpsId;
  const { schemes: saved, save } = useSchemePrefs();

  const options = useMemo(() => {
    // The same cards Customer Master lists, so the counts match it.
    const own = customerMasterCards(customers, transactions, dealerFpsId);
    return schemeCounts(own.length > 0 ? own : customers, saved);
  }, [customers, transactions, dealerFpsId, saved]);

  return (
    <div className="card p-5">
      <h3 className="text-sm font-semibold text-gray-900">{t("profile.schemesTitle")}</h3>
      <p className="text-xs text-gray-500 mt-0.5">{t("profile.schemesSub")}</p>
      <SchemeChoice options={options} saved={saved} onSave={save} />
    </div>
  );
}
