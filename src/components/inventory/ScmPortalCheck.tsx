"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { useTranslation } from "@/lib/i18n/useTranslation";

export interface DealerScmStatus {
  fpsId: string;
  dealerName: string;
  active: boolean;
  /** When this month's SCM allotment was last fetched and saved; null when it never was. */
  scmSyncedAt: string | null;
}

type Result = { ok: true; changed: number; portalEmpty: boolean } | { ok: false; error: string };

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * Admin's check that the saved SCM stock is current. The screens only ever
 * show what is saved in our database; this fetches each dealer's month from
 * the government portal, saves any difference, and says which dealers were
 * already up to date. A dealer whose fetch fails keeps what was saved.
 * Render with a key of the month shown, so a result never outlives its month.
 */
export function ScmPortalCheck({
  dealers, year, month, onChecked,
}: {
  dealers: DealerScmStatus[];
  year: string;
  month: string;
  /** Reload the saved figures. */
  onChecked: () => void;
}) {
  const { t } = useTranslation();
  const [results, setResults] = useState<Record<string, Result>>({});
  const [checking, setChecking] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function check() {
    setResults({});
    // One dealer at a time: the portal is slow and drops parallel requests.
    for (const d of dealers.filter((x) => x.active)) {
      if (!mounted.current) return;
      setChecking(d.fpsId);
      let result: Result;
      try {
        const res = await apiFetch("/api/inventory/scm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ year, month, viewFpsId: d.fpsId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        result = { ok: true, changed: data.changed ?? 0, portalEmpty: !!data.portalEmpty };
      } catch (e) {
        result = { ok: false, error: e instanceof Error ? e.message : "Unknown error" };
      }
      if (!mounted.current) return;
      setResults((prev) => ({ ...prev, [d.fpsId]: result }));
    }
    setChecking(null);
    onChecked();
  }

  return (
    <div className="card p-5">
      <div className="flex justify-between items-start gap-3 flex-wrap mb-3">
        <div>
          <h3 className="text-sm font-semibold">🏛️ {t("inventory.scmCheckTitle")}</h3>
          <p className="text-xs text-gray-500 mt-1">{t("inventory.scmCheckSub")}</p>
        </div>
        <button onClick={check} disabled={checking !== null} className="btn-secondary text-xs disabled:opacity-50 whitespace-nowrap">
          {checking !== null ? t("inventory.scmChecking") : `🔍 ${t("inventory.scmCheckButton")}`}
        </button>
      </div>
      <ul className="space-y-1 text-xs">
        {dealers.map((d) => {
          const r = results[d.fpsId];
          return (
            <li key={d.fpsId} className="flex flex-wrap gap-x-2">
              <span className="font-medium text-gray-800">{d.dealerName}</span>
              <span className="font-mono text-gray-400">{d.fpsId}</span>
              <span className="text-gray-500">
                {d.scmSyncedAt ? t("inventory.scmSavedAt", { time: when(d.scmSyncedAt) }) : t("inventory.scmNeverSaved")}
              </span>
              {checking === d.fpsId && <span>⏳</span>}
              {r && (r.ok && r.portalEmpty ? (
                <span className="text-amber-700">ℹ️ {t("inventory.scmPortalEmpty")}</span>
              ) : r.ok ? (
                <span className="text-emerald-700">
                  ✅ {r.changed === 0 ? t("inventory.scmUpToDate") : t("inventory.scmUpdated", { count: r.changed })}
                </span>
              ) : (
                <span className="text-red-600">❌ {t("inventory.scmCheckFailed")} {r.error}</span>
              ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
