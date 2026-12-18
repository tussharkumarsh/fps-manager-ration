"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { useOtherShops } from "@/store/useOtherShops";
import { useBeneficiaryImports } from "@/hooks/useBeneficiaryImports";
import { relevantShopIds } from "@/lib/shopCards";
import { apiFetch } from "@/lib/apiFetch";
import { getCurrentMonth, cn } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";
import {
  activityKey, monthLeaders, monthSpan, needsFetch, recentMonths, recordMonth, type MonthSpan,
} from "@/lib/shopActivity";
import type { ShopMonthActivity } from "@/types";

const MONTH_COUNTS = [3, 6, 12];
/** Portal calls made at once. */
const PARALLEL = 3;

/** "2026-11-06" -> "06 Nov". */
const dayMonth = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

/** "2026-11" -> "Nov 2026". */
const monthHead = (ym: string) =>
  new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" });

/**
 * Reports → Shop Activity: one row per shop (the dealer's own and every
 * related other shop), one column per ration month, showing the first and
 * last day the shop sold in that month — from the portal's public day-wise
 * report, stored once fetched.
 */
export function ShopActivityTab({ aggregateMode, readOnly }: {
  aggregateMode: boolean;
  /** An admin views a dealer's shops: only the stored months, no portal fetch. */
  readOnly: boolean;
}) {
  const { t } = useTranslation();
  const { data: session } = useSession();
  const { settings, viewingDealer } = useStore();
  const { shops, seen, directory, profiles, loadProfiles } = useOtherShops();
  const ownFps = viewingDealer?.fpsId ?? settings.fpsId;
  const { imports } = useBeneficiaryImports(viewingDealer?.fpsId, !aggregateMode);

  const [count, setCount] = useState(6);
  const months = useMemo(() => recentMonths(getCurrentMonth(), count), [count]);

  const relevant = useMemo(
    () => relevantShopIds({
      seen: seen.map((x) => x.shopFpsId),
      saved: shops.map((x) => x.shopFpsId),
      ownFps,
      importSources: imports.map((i) => i.sourceFpsId),
    }),
    [seen, shops, ownFps, imports]
  );
  // Own shop first, then the others by FPS number.
  const shopIds = useMemo(() => {
    const others = Array.from(relevant).filter((id) => id !== ownFps).sort();
    return ownFps ? [ownFps, ...others] : others;
  }, [relevant, ownFps]);
  const idsKey = shopIds.join(",");

  useEffect(() => {
    if (!aggregateMode && shopIds.length > 0) loadProfiles(shopIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aggregateMode, idsKey]);

  const nameOf = (id: string) => {
    if (id === ownFps) return viewingDealer?.displayName || session?.displayName || "";
    const upload = imports.find((i) => i.sourceFpsId === id);
    return (
      shops.find((s) => s.shopFpsId === id)?.shopName ||
      profiles.get(id)?.dealerName ||
      directory.get(id)?.ownerName ||
      upload?.sourceFpsName ||
      ""
    );
  };

  const [records, setRecords] = useState<Map<string, ShopMonthActivity>>(new Map());
  const [loadedKey, setLoadedKey] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState<{ count: number; detail: string } | null>(null);
  const running = useRef(false);

  // Stored months for these shops.
  useEffect(() => {
    if (aggregateMode || !idsKey) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`/api/other-shops/activity?ids=${encodeURIComponent(idsKey)}`);
        const data = await res.json();
        if (cancelled || !res.ok || !data.success) return;
        const map = new Map<string, ShopMonthActivity>();
        for (const r of data.records as ShopMonthActivity[]) map.set(activityKey(r.shopFpsId, recordMonth(r)), r);
        setRecords(map);
      } finally {
        if (!cancelled) setLoadedKey(idsKey);
      }
    })();
    return () => { cancelled = true; };
  }, [aggregateMode, idsKey]);

  const fetchMonths = useCallback(async (force: boolean) => {
    if (running.current || readOnly) return;
    const today = new Date().toISOString().slice(0, 10);
    const jobs: { id: string; ym: string }[] = [];
    for (const id of shopIds) {
      for (const ym of months) {
        if (needsFetch(ym, records.get(activityKey(id, ym)), today, force)) jobs.push({ id, ym });
      }
    }
    if (jobs.length === 0) return;
    running.current = true;
    setFailed(null);
    setProgress({ done: 0, total: jobs.length });
    let done = 0;
    let errors = 0;
    let detail = "";
    const queue = [...jobs];
    const worker = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const [year, month] = job.ym.split("-");
        try {
          const res = await apiFetch("/api/other-shops/activity/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ shopFpsId: job.id, year, month: String(Number(month)) }),
          });
          const data = await res.json();
          if (!res.ok || !data.success) throw new Error(data.error || `status ${res.status}`);
          const rec = data.record as ShopMonthActivity;
          setRecords((prev) => new Map(prev).set(activityKey(rec.shopFpsId, recordMonth(rec)), rec));
        } catch (err) {
          errors++;
          detail = err instanceof Error ? err.message : String(err);
        }
        done++;
        setProgress({ done, total: jobs.length });
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, worker));
    setProgress(null);
    if (errors > 0) setFailed({ count: errors, detail });
    running.current = false;
  }, [shopIds, months, records, readOnly]);

  // Once the stored months are in, fetch what's missing or out of date. The
  // shop list can grow while a fetch runs (transactions and uploads load
  // late): this runs again when that fetch ends.
  const autoKey = `${loadedKey}|${months.join(",")}`;
  const autoDone = useRef("");
  const busy = progress !== null;
  useEffect(() => {
    if (aggregateMode || readOnly || busy || !loadedKey || loadedKey !== idsKey || autoDone.current === autoKey) return;
    autoDone.current = autoKey;
    fetchMonths(false);
  }, [aggregateMode, readOnly, busy, loadedKey, idsKey, autoKey, fetchMonths]);

  const spans = useMemo(() => {
    const map = new Map<string, MonthSpan | null>();
    for (const [key, r] of records) map.set(key, monthSpan(r.days));
    return map;
  }, [records]);
  const { earliest, latest } = useMemo(() => monthLeaders(spans, shopIds, months, getCurrentMonth()), [spans, shopIds, months]);

  if (aggregateMode) {
    return <div className="card p-10 text-center text-sm text-gray-400">{t("reports.activityAdminHint")}</div>;
  }

  return (
    <div className="card p-6">
      <div className="no-print flex flex-wrap items-center gap-3 mb-4">
        <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="input-field w-40 text-xs"
          aria-label={t("reports.activityMonths")}>
          {MONTH_COUNTS.map((n) => (
            <option key={n} value={n}>{t("reports.activityLastN", { n })}</option>
          ))}
        </select>
        {!readOnly && (
          <button onClick={() => fetchMonths(true)} disabled={!!progress} className="btn-secondary">
            {progress ? t("reports.activityFetching", progress) : t("reports.activityRefresh")}
          </button>
        )}
        <button onClick={() => window.print()} className="btn-secondary">{t("reports.printReport")}</button>
        {failed && (
          <span className="text-xs text-amber-700" title={failed.detail}>
            ⚠ {t("reports.activityFailed", { count: failed.count })}
          </span>
        )}
      </div>

      <h3 className="text-base font-bold text-center text-brand-700 mb-1">{t("reports.shopActivity")}</h3>
      <p className="text-xs text-center text-gray-500 mb-4">{t("reports.activityNote")}</p>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="table-head">
              <th className="px-2 py-1.5 text-left font-semibold">{t("reports.srNo")}</th>
              <th className="px-2 py-1.5 text-left font-semibold">{t("reports.activityShop")}</th>
              {months.map((ym) => (
                <th key={ym} className="px-2 py-1.5 text-left font-semibold whitespace-nowrap">{monthHead(ym)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shopIds.map((id, i) => (
              <tr key={id} className={cn("border-b border-gray-100 align-top", i % 2 === 0 ? "bg-white" : "bg-gray-50")}>
                <td className="px-2 py-2 font-mono">{i + 1}</td>
                <td className="px-2 py-2 min-w-[12rem]">
                  <div className="font-medium text-gray-900">
                    {nameOf(id) || "—"}
                    {id === ownFps && (
                      <span className="ml-1.5 rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                        {t("otherShops.yourShop")}
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-xs text-gray-500">{id}</div>
                </td>
                {months.map((ym) => {
                  const key = activityKey(id, ym);
                  const rec = records.get(key);
                  const span = spans.get(key);
                  const first = earliest.get(ym)?.has(id);
                  const last = latest.get(ym)?.has(id);
                  return (
                    <td key={ym} className="px-2 py-2 whitespace-nowrap"
                      title={rec?.days.map((d) => `${dayMonth(d.date)}: ${d.cards} (${d.lastTime.slice(0, 5)})`).join("\n")}>
                      {span ? (
                        <>
                          <div className="font-mono">
                            <span className={cn(first && "rounded bg-emerald-100 px-1 text-emerald-800")}
                              title={first ? t("reports.activityEarliest") : undefined}>
                              {dayMonth(span.first)}
                            </span>
                            <span className="text-gray-400"> → </span>
                            <span className={cn(last && "rounded bg-amber-100 px-1 text-amber-800")}
                              title={last ? t("reports.activityLatest") : undefined}>
                              {dayMonth(span.last)}
                            </span>
                          </div>
                          <div className="text-[11px] text-gray-500">
                            {span.activeDays === 1
                              ? t("reports.activityOneDay", { cards: span.cards })
                              : t("reports.activityDays", { days: span.activeDays, cards: span.cards })}
                            {span.lastTime && ` · ${t("reports.activityLastAt", { time: span.lastTime })}`}
                          </div>
                        </>
                      ) : rec ? (
                        <span className="text-xs text-gray-400">{t("reports.activityNoSales")}</span>
                      ) : (
                        <span className="text-xs text-gray-300">{progress ? "…" : t("reports.activityNotFetched")}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-gray-500">
        <span><span className="rounded bg-emerald-100 px-1 text-emerald-800">06 Nov</span> {t("reports.activityEarliest")}</span>
        <span><span className="rounded bg-amber-100 px-1 text-amber-800">28 Nov</span> {t("reports.activityLatest")}</span>
      </div>
    </div>
  );
}
