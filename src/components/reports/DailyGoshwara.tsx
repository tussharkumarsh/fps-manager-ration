"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { withView } from "@/lib/viewParam";
import { formatNumber } from "@/lib/utils";
import { govStockByCommodity } from "@/lib/govStock";
import { buildDailyGoshwara } from "@/lib/dailyGoshwara";
import { itemKey, itemLabel, itemUnit } from "@/lib/commodities";
import { draftEntries, startStockDraft, type StockDraft } from "@/lib/goshwaraStart";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { Customer, GoshwaraStartStock, GovStockRegisterEntry, Transaction } from "@/types";

/** "2025-03-05" -> "05-Mar", as on the paper goshwara. */
const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }).replace(" ", "-");

/**
 * Reports → Goshwara: the day-wise stock register (date, PHH units, cards,
 * opening, online given, remain stock) for one shop and one month. The month's
 * opening and received come from the government stock register and can be
 * corrected and saved here (the saved figures then win over the register);
 * the day-wise figures come from the transactions. Its item
 * columns are whatever the register and the transactions hold that month.
 */
export function DailyGoshwara({
  transactions, customers, monthFilter, monthLabel, scopeLabel, aggregateMode, readOnly, viewFpsId, printHidden, onPrint,
}: {
  transactions: Transaction[];
  /** Cards whose memberCount gives the PHH units. */
  customers: Customer[];
  /** "YYYY-MM" or "ALL". */
  monthFilter: string;
  monthLabel: string;
  scopeLabel: string;
  aggregateMode: boolean;
  /** An admin views a dealer's goshwara: no saving. */
  readOnly: boolean;
  viewFpsId?: string;
  printHidden: boolean;
  onPrint: () => void;
}) {
  const { t } = useTranslation();
  const enabled = monthFilter !== "ALL" && !aggregateMode;
  const [draft, setDraft] = useState<StockDraft>({});
  // null while the register and the saved figures load (set either way when done).
  const [registerFound, setRegisterFound] = useState<boolean | null>(null);
  // The register's own figures, to go back to when the saved ones are dropped.
  const [registerDraft, setRegisterDraft] = useState<StockDraft>({});
  const [saved, setSaved] = useState<GoshwaraStartStock | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const [year, month] = monthFilter.split("-");
    setDraft({});
    setRegisterDraft({});
    setSaved(null);
    setDirty(false);
    setSaveState({ busy: false, error: "" });
    setRegisterFound(null);
    const json = (res: Response) => (res.ok ? res.json() : null);
    Promise.all([
      apiFetch(withView(`/api/inventory/gov-stock?year=${year}&month=${month}`, viewFpsId)).then(json),
      apiFetch(withView(`/api/goshwara/start?year=${year}&month=${month}`, viewFpsId)).then(json).catch(() => null),
    ])
      .then(([data, start]: [{ entries?: GovStockRegisterEntry[] } | null, { start?: GoshwaraStartStock | null } | null]) => {
        if (cancelled) return;
        const entries = data?.entries ?? [];
        // Learn the register's names and units for items without a column.
        for (const e of entries) itemKey(e.commodity, e.unit);
        const figures = govStockByCommodity(entries);
        // Only items allotted, received or issued that month get a column; one
        // merely holding old stock (opening only) stays out.
        const withStock = Array.from(figures.entries()).filter(([, f]) => f.allotted || f.received || f.issued);
        setRegisterFound(withStock.length > 0);
        const register = Object.fromEntries(withStock.map(([key, f]) => [key, { opening: f.opening, received: f.received }]));
        const savedStart = start?.start ?? null;
        setRegisterDraft(startStockDraft(register, null));
        setSaved(savedStart);
        setDraft(startStockDraft(register, savedStart?.entries ?? null));
      })
      .catch(() => { if (!cancelled) setRegisterFound(false); });
    return () => { cancelled = true; };
  }, [enabled, monthFilter, viewFpsId]);

  const memberCountBySrc = useMemo(
    () => new Map(customers.filter((c) => c.memberCount).map((c) => [c.srcNo, c.memberCount!])),
    [customers]
  );

  const goshwara = useMemo(() => {
    const stock = Object.fromEntries(Object.entries(draft).map(([g, d]) => [
      g, { opening: Number(d.opening) || 0, received: Number(d.received) || 0 },
    ]));
    return buildDailyGoshwara(transactions, memberCountBySrc, stock);
  }, [transactions, memberCountBySrc, draft]);

  // Only the items with stock or issued that month get columns (an item the
  // month has nothing of, e.g. jowar some months, stays out; a new one comes in).
  const grains = goshwara.items;
  const grainLabel = (g: string) => {
    const unit = itemUnit(g);
    return unit && unit !== "Kg" ? `${itemLabel(g, t)} (${unit})` : itemLabel(g, t);
  };
  const kg = (n: number) => formatNumber(n);

  // A field emptied while typing keeps its column: it stays in the draft as "".
  // Until both are in, a figure typed would be overwritten by the load.
  const loading = enabled && registerFound === null;
  const setStock = (g: string, field: "opening" | "received", value: string) => {
    if (loading) return;
    setDirty(true);
    setDraft((prev) => ({ ...prev, [g]: { opening: prev[g]?.opening ?? "", received: prev[g]?.received ?? "", [field]: value } }));
  };

  const [year, month] = monthFilter.split("-");
  /** Saves the table's figures for this month; they win over the register from now on. */
  const saveStart = async () => {
    setSaveState({ busy: true, error: "" });
    try {
      const res = await apiFetch("/api/goshwara/start", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year, month, entries: draftEntries(draft) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to save");
      setSaved(data.start);
      setDirty(false);
      setSaveState({ busy: false, error: "" });
    } catch (err) {
      setSaveState({ busy: false, error: err instanceof Error ? err.message : "Failed to save" });
    }
  };
  /** Drops the saved figures (after a confirm) and refills the table from the register. */
  const restoreRegister = async () => {
    if (saved && !confirm(t("reports.startConfirmUseRegister"))) return;
    setSaveState({ busy: true, error: "" });
    try {
      if (saved) {
        const res = await apiFetch(`/api/goshwara/start?year=${year}&month=${month}`, { method: "DELETE" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || "Failed");
      }
      setSaved(null);
      setDraft(registerDraft);
      setDirty(false);
      setSaveState({ busy: false, error: "" });
    } catch (err) {
      setSaveState({ busy: false, error: err instanceof Error ? err.message : "Failed" });
    }
  };
  const savedAt = saved?.updatedAt
    ? new Date(saved.updatedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "";

  const th = "border border-gray-300 px-2 py-1.5 font-semibold text-center";
  const td = "border border-gray-200 px-2 py-1.5 text-right font-mono";

  return (
    <div className={`card p-4 sm:p-6 ${printHidden ? "print:hidden" : ""} ${enabled ? "" : "no-print"}`}>
      <h3 className="text-base font-bold text-center text-brand-700 mb-1">
        गोषवारा — {t("reports.dailyGoshwara")} ({monthLabel})
      </h3>
      <p className="text-xs text-center text-gray-500 mb-5">{scopeLabel} · {t("reports.dailyGoshwaraSub")}</p>

      {!enabled ? (
        <p className="text-sm text-center text-gray-500 py-8">
          {aggregateMode ? t("reports.adminDailyHint") : t("reports.selectMonthForDaily")}
        </p>
      ) : (
        <>
          <h4 className="text-sm font-semibold mb-2">{t("reports.stockStart")}</h4>
          <div className="overflow-x-auto mb-2">
            <table className="border-collapse text-sm">
              <thead>
                <tr className="table-head">
                  <th className={`${th} text-left`}></th>
                  {grains.map((g) => <th key={g} className={th}>{grainLabel(g)}</th>)}
                </tr>
              </thead>
              <tbody>
                {(["opening", "received"] as const).map((field) => (
                  <tr key={field}>
                    <td className="border border-gray-200 px-2 py-1.5 font-medium">
                      {field === "opening" ? t("reports.lastMonthBalance") : t("reports.monthReceived")}
                    </td>
                    {grains.map((g) => (
                      <td key={g} className={td}>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          inputMode="decimal"
                          value={draft[g]?.[field] ?? ""}
                          onChange={(e) => setStock(g, field, e.target.value)}
                          readOnly={readOnly || loading}
                          placeholder="0"
                          aria-label={`${grainLabel(g)} ${field}`}
                          className="input-field w-28 ml-auto text-right font-mono py-1 print:hidden"
                        />
                        <span className="hidden print:inline">{kg(goshwara.start[g][field])}</span>
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="font-bold bg-gray-50">
                  <td className="border border-gray-200 px-2 py-1.5">{t("reports.totalAvailable")}</td>
                  {grains.map((g) => <td key={g} className={td}>{kg(goshwara.start[g].total)}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
          <div className="no-print mb-5 flex flex-wrap items-center gap-x-3 gap-y-2">
            {saved ? (
              <p className="text-xs text-emerald-700">✓ {t("reports.startSavedAt", { time: savedAt })}</p>
            ) : registerFound !== null && (
              <p className={`text-xs ${registerFound ? "text-gray-500" : "text-amber-700"}`}>
                {registerFound ? (readOnly ? t("reports.fromRegisterReadOnly") : t("reports.fromRegister")) : t("reports.noRegister")}
              </p>
            )}
            {!readOnly && grains.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {dirty && <span className="text-xs text-amber-700">{t("reports.startUnsaved")}</span>}
                {(saved || dirty) && registerFound && (
                  <button onClick={restoreRegister} disabled={saveState.busy} className="btn-secondary text-xs px-3 py-1.5">
                    {t("reports.startUseRegister")}
                  </button>
                )}
                <button onClick={saveStart} disabled={loading || saveState.busy || !dirty} className="btn-primary text-xs px-3 py-1.5">
                  {saveState.busy ? t("common.loading") : t("common.save")}
                </button>
              </div>
            )}
            {saveState.error && <span className="text-xs text-red-700">✕ {saveState.error}</span>}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="table-head">
                  <th rowSpan={2} className={th}>{t("transactions.date")}</th>
                  <th rowSpan={2} className={th}>{t("transactions.scheme")}</th>
                  <th rowSpan={2} className={th}>{t("reports.unitPhh")}</th>
                  <th rowSpan={2} className={th}>{t("reports.cardQty")}</th>
                  <th colSpan={grains.length} className={th}>{t("reports.stockOpening")}</th>
                  <th colSpan={grains.length} className={th}>{t("reports.onlineGiven")}</th>
                  <th colSpan={grains.length} className={th}>{t("reports.remainStock")}</th>
                </tr>
                <tr className="table-head">
                  {[0, 1, 2].flatMap((block) => grains.map((g) => (
                    <th key={`${block}-${g}`} className={th}>{grainLabel(g)}</th>
                  )))}
                </tr>
              </thead>
              <tbody>
                {goshwara.rows.map((row, i) => (
                  <tr key={row.date} className={i % 2 === 0 ? "bg-white" : "bg-gray-50"}>
                    <td className="border border-gray-200 px-2 py-1.5 whitespace-nowrap">{dayLabel(row.date)}</td>
                    <td className="border border-gray-200 px-2 py-1.5 whitespace-nowrap">PHH/AAY</td>
                    <td className={td}>{formatNumber(row.units)}</td>
                    <td className={td}>{formatNumber(row.cards)}</td>
                    {grains.map((g) => <td key={`o-${g}`} className={td}>{kg(row.opening[g])}</td>)}
                    {grains.map((g) => <td key={`g-${g}`} className={td}>{kg(row.given[g])}</td>)}
                    {grains.map((g) => <td key={`c-${g}`} className={td}>{kg(row.closing[g])}</td>)}
                  </tr>
                ))}
                <tr className="font-bold bg-gray-100">
                  <td colSpan={2} className="border border-gray-300 px-2 py-1.5">{t("reports.total")}</td>
                  <td className={td}>{formatNumber(goshwara.totals.units)}</td>
                  <td className={td}>{formatNumber(goshwara.totals.cards)}</td>
                  {grains.map((g) => <td key={`o-${g}`} className={td}>{kg(goshwara.start[g].total)}</td>)}
                  {grains.map((g) => <td key={`g-${g}`} className={td}>{kg(goshwara.totals.given[g])}</td>)}
                  {grains.map((g) => <td key={`c-${g}`} className={td}>{kg(goshwara.closing[g])}</td>)}
                </tr>
              </tbody>
            </table>
          </div>

          {goshwara.missingUnitCards.length > 0 && (
            <p className="no-print mt-3 text-xs text-amber-700">
              {t("reports.missingUnits", {
                count: goshwara.missingUnitCards.length,
                cards: goshwara.missingUnitCards.join(", "),
              })}
            </p>
          )}

          <div className="no-print mt-4 flex justify-end">
            <button onClick={onPrint} className="btn-secondary">{t("reports.printReport")}</button>
          </div>
        </>
      )}
    </div>
  );
}
