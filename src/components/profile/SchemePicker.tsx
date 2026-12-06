"use client";

import { useMemo } from "react";
import { useStore } from "@/store/useStore";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import { myCustomers } from "@/lib/familySummary";
import { schemeCounts } from "@/lib/schemes";
import { useTranslation } from "@/lib/i18n/useTranslation";
import SchemeChoice from "@/components/schemes/SchemeChoice";

/**
 * Profile → which schemes Customer Master, Dashboard, Transactions and Reports show. The choices are the
 * schemes found on the dealer's own uploaded cards (AAY, PHH, NPH, …).
 */
export default function SchemePicker() {
  const { t } = useTranslation();
  const { customers, transactions, settings } = useStore();
  const { schemes: saved, save } = useSchemePrefs();

  const options = useMemo(() => {
    // The same cards Customer Master lists, so the counts match it.
    const own = myCustomers(customers, transactions, settings.fpsId);
    return schemeCounts(own.length > 0 ? own : customers, saved);
  }, [customers, transactions, settings.fpsId, saved]);

  return (
    <div className="card p-5">
      <h3 className="text-sm font-semibold text-gray-900">{t("profile.schemesTitle")}</h3>
      <p className="text-xs text-gray-500 mt-0.5">{t("profile.schemesSub")}</p>
      <SchemeChoice options={options} saved={saved} onSave={save} />
    </div>
  );
}
