"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { EmptyState } from "@/components/ui";
import { CountUp } from "@/components/ui/motion";
import { ScmPortalCheck, type DealerScmStatus } from "@/components/inventory/ScmPortalCheck";
import { NegativeStockNote } from "@/components/inventory/NegativeStockNote";
import { apiFetch } from "@/lib/apiFetch";
import { withView } from "@/lib/viewParam";
import { cn, formatNumber, getMonthName } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { GovStockRegisterEntry, InventoryItem, InventoryLedgerEntry, StockFigure } from "@/types";
import { canonicalCommodity, extraGovCommodities, govStockByCommodity } from "@/lib/govStock";
import { orderedSchemes } from "@/lib/schemes";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import SchemeFilterNote from "@/components/schemes/SchemeFilterNote";

interface AggregateRow extends InventoryLedgerEntry {
  opening: number;
  /** "manual": the dealer's own entry, for items the government doesn't track. */
  source: StockFigure["source"] | "manual";
  dealerName: string;
  itemName: string;
  unit: string;
}

interface ScmSummaryRow {
  scheme: string;
  commodity: string;
  /** Previous month's closing for the same scheme × commodity. */
  openingStock: number;
  receivedQty: number;
  distributedQty: number;
  closingStock: number;
}

/** "PHH 2,358 · AAY 1,155" under an allotment total; PHH and AAY first, other schemes after. */
function SchemeSplit({ split }: { split: Record<string, number> }) {
  const order = ["PHH", "AAY"];
  const parts = Object.entries(split)
    .filter(([, q]) => q)
    .sort(([a], [b]) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
    });
  if (parts.length === 0) return null;
  return (
    <div className="text-xs text-gray-400 whitespace-nowrap">
      {parts.map(([scheme, q]) => `${scheme} ${formatNumber(q)}`).join(" · ")}
    </div>
  );
}

export default function InventoryPage() {
  const { data: session, status } = useSession();
  const { t } = useTranslation();
  const {
    settings,
    inventoryItems,
    inventoryLedger,
    setInventoryItems,
    setInventoryLedger,
    viewingDealer,
  } = useStore();
  const isAdmin = session?.role === "admin";
  const readOnly = isAdmin;
  const aggregateMode = isAdmin && !viewingDealer;
  // Until the session is known an admin looks like a dealer, and the
  // all-dealers answer would be read as one dealer's items: load nothing yet.
  const sessionReady = status !== "loading";

  const [monthFilter, setMonthFilter] = useState(settings.month);
  const [yearFilter, setYearFilter] = useState(settings.year);
  const [loading, setLoading] = useState(true);
  const [receivedDrafts, setReceivedDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [aggregateRows, setAggregateRows] = useState<AggregateRow[]>([]);
  const [dealerScm, setDealerScm] = useState<DealerScmStatus[]>([]);

  const [scmSummary, setScmSummary] = useState<ScmSummaryRow[]>([]);
  const [scmLoading, setScmLoading] = useState(false);
  const [scmSyncing, setScmSyncing] = useState(false);
  const [scmError, setScmError] = useState("");

  const yearOptions = useMemo(() => {
    const y = parseInt(settings.year, 10) || new Date().getFullYear();
    return [String(y - 1), String(y), String(y + 1)];
  }, [settings.year]);

  const monthOptions = Array.from({ length: 12 }, (_, i) => String(i + 1));

  // Received quantities come from the SCM inventory summary (fetched from the
  // govt portal), summed across schemes (AAY + PHH) per commodity — the
  // ledger no longer stores a separately-entered "received" figure for
  // commodity-linked items (wheat/rice/sugar/jowar). Non-linked items (e.g.
  // Saree Kit) still use the manually-entered ledger value.
  const scmReceivedByCommodity = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of scmSummary) {
      // Same key as everywhere else, so "FRice" counts as rice.
      const key = canonicalCommodity(row.commodity);
      map.set(key, (map.get(key) ?? 0) + (row.receivedQty || 0));
    }
    return map;
  }, [scmSummary]);

  function receivedFor(txField: InventoryItem["txField"], ledgerReceived: number) {
    if (!txField) return ledgerReceived;
    return scmReceivedByCommodity.get(txField) ?? 0;
  }

  // The government's own stock register is the main source for a dealer's
  // stock: where it has the commodity, opening/received/issued/closing are
  // shown exactly as the government records them. Our own figures are the
  // fallback for anything the register doesn't cover.
  const [govEntries, setGovEntries] = useState<GovStockRegisterEntry[]>([]);
  const [govSyncing, setGovSyncing] = useState(false);
  const [govError, setGovError] = useState("");
  // Which month/dealer the latest register request is for: a slower, older
  // response must not land on top of the one now on screen.
  const govRequestKey = useRef("");
  const govByCommodity = useMemo(() => govStockByCommodity(govEntries), [govEntries]);
  // Register commodities none of the dealer's items cover (Wheat-PMGKAY,
  // Rice-PMGKAY, PMGKAY Bag, …) — shown as extra read-only cards and rows.
  const extraGovStock = useMemo(
    () =>
      extraGovCommodities(
        govEntries,
        inventoryItems.flatMap((item) => [canonicalCommodity(item.name), ...(item.txField ? [item.txField] : [])])
      ),
    [govEntries, inventoryItems]
  );

  function figuresFor(item: InventoryItem, entry: InventoryLedgerEntry | undefined) {
    const gov = govByCommodity.get(canonicalCommodity(item.name)) ?? (item.txField ? govByCommodity.get(item.txField) : undefined);
    if (gov) {
      return { allotted: gov.allotted, allottedByScheme: gov.allottedByScheme, opening: gov.opening, received: gov.received, distributed: gov.issued, closing: gov.closing, fromGov: true, source: "register" as const };
    }
    const received = receivedFor(item.txField, entry?.received ?? 0);
    const distributed = entry?.distributed ?? 0;
    // Without the register a linked item's quantity is only the SCM allotment.
    const source = item.txField ? ("allotment" as const) : ("register" as const);
    return { allotted: item.txField ? received : 0, allottedByScheme: {} as Record<string, number>, opening: 0, received, distributed, closing: received - distributed, fromGov: false, source };
  }

  async function loadGovStock() {
    if (aggregateMode) return;
    const key = `${yearFilter}-${monthFilter}-${viewingDealer?.fpsId ?? "self"}`;
    govRequestKey.current = key;
    setGovError("");
    try {
      const res = await apiFetch(withView(`/api/inventory/gov-stock?year=${yearFilter}&month=${monthFilter}`, viewingDealer?.fpsId));
      const data = await res.json();
      if (govRequestKey.current !== key) return;
      if (!res.ok) throw new Error(data.error || "Failed to load the government stock register");
      setGovEntries(data.entries || []);
    } catch (e) {
      if (govRequestKey.current !== key) return;
      setGovEntries([]);
      setGovError(e instanceof Error ? e.message : "Failed to load the government stock register");
    }
  }

  async function syncGovStock() {
    if (readOnly) return;
    const key = `${yearFilter}-${monthFilter}-${viewingDealer?.fpsId ?? "self"}`;
    govRequestKey.current = key;
    setGovSyncing(true);
    setGovError("");
    try {
      const res = await apiFetch("/api/inventory/gov-stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: yearFilter, month: monthFilter, viewFpsId: viewingDealer?.fpsId }),
      });
      const data = await res.json();
      if (govRequestKey.current !== key) return;
      if (!res.ok) throw new Error(data.error || "Failed to sync the government stock register");
      setGovEntries(data.entries || []);
    } catch (e) {
      if (govRequestKey.current !== key) return;
      setGovError(e instanceof Error ? e.message : "Failed to sync the government stock register");
    } finally {
      setGovSyncing(false);
    }
  }

  useEffect(() => {
    if (sessionReady) loadGovStock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionReady, monthFilter, yearFilter, viewingDealer?.fpsId, aggregateMode]);

  async function loadLedger() {
    setLoading(true);
    setError("");
    try {
      if (aggregateMode) {
        const res = await apiFetch(`/api/inventory?year=${yearFilter}&month=${monthFilter}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load inventory");
        setAggregateRows(data.rows);
        setDealerScm(data.dealers ?? []);
        return;
      }
      const res = await apiFetch(withView(`/api/inventory?year=${yearFilter}&month=${monthFilter}`, viewingDealer?.fpsId));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load inventory");
      setInventoryItems(data.items);
      setInventoryLedger(data.ledger);
      setReceivedDrafts({});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load inventory");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (sessionReady) loadLedger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionReady, monthFilter, yearFilter, viewingDealer?.fpsId, aggregateMode]);

  async function loadScmSummary() {
    if (aggregateMode) return;
    setScmLoading(true);
    setScmError("");
    try {
      const res = await apiFetch(withView(`/api/inventory/scm?year=${yearFilter}&month=${monthFilter}`, viewingDealer?.fpsId));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load SCM inventory summary");
      setScmSummary(data.rows || []);
    } catch (e) {
      setScmError(e instanceof Error ? e.message : "Failed to load SCM inventory summary");
    } finally {
      setScmLoading(false);
    }
  }

  useEffect(() => {
    if (sessionReady) loadScmSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionReady, monthFilter, yearFilter, viewingDealer?.fpsId, aggregateMode]);

  async function syncScmStock() {
    setScmSyncing(true);
    setScmError("");
    try {
      const res = await apiFetch("/api/inventory/scm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year: yearFilter,
          month: monthFilter,
          viewFpsId: viewingDealer?.fpsId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to sync SCM inventory");
      setScmSummary(data.summary || []);
      await loadScmSummary();
    } catch (e) {
      setScmError(e instanceof Error ? e.message : "Failed to sync SCM inventory");
    } finally {
      setScmSyncing(false);
    }
  }

  async function recomputeScmSummary() {
    setScmSyncing(true);
    setScmError("");
    try {
      const res = await apiFetch("/api/inventory/scm/recompute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: yearFilter, viewFpsId: viewingDealer?.fpsId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to recalculate SCM inventory");
      await loadScmSummary();
    } catch (e) {
      setScmError(e instanceof Error ? e.message : "Failed to recalculate SCM inventory");
    } finally {
      setScmSyncing(false);
    }
  }

  async function saveReceived(itemId: string) {
    if (readOnly) return;
    const raw = receivedDrafts[itemId];
    if (raw === undefined) return;
    const received = Number(raw) || 0;
    try {
      const res = await apiFetch("/api/inventory/ledger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: yearFilter, month: monthFilter, itemId, received }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setInventoryLedger(
        inventoryLedger.some((l) => l.itemId === itemId)
          ? inventoryLedger.map((l) => (l.itemId === itemId ? data.entry : l))
          : [...inventoryLedger, data.entry]
      );
      setReceivedDrafts((d) => {
        const next = { ...d };
        delete next[itemId];
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save");
    }
  }

  // Only items allotted, received or distributed in the month are shown; one
  // that merely holds old stock (opening/closing only) is left out.
  const moved = (f: { allotted?: number; received?: number; distributed?: number; issued?: number }) =>
    !!(f.allotted || f.received || f.distributed || f.issued);
  const movedGovStock = extraGovStock.filter(moved);

  const ledgerByItem = useMemo(
    () => new Map(inventoryLedger.map((l) => [l.itemId, l])),
    [inventoryLedger]
  );

  // Per-item summary (never summed across items) — Wheat is Kg, Saree Kit
  // is Pcs, etc., so a single combined "Total Distributed" number mixing
  // every item's unit together would be meaningless.
  const itemSummaries = useMemo(() => {
    if (aggregateMode) {
      const byItem = new Map<string, { name: string; unit: string; source: StockFigure["source"]; opening: number; received: number; distributed: number; closing: number; }>();
      for (const row of aggregateRows) {
        const existing = byItem.get(row.itemName);
        const source = row.source === "manual" ? "register" : row.source;
        byItem.set(row.itemName, {
          name: row.itemName,
          unit: row.unit,
          source: existing && existing.source !== source ? "mixed" : source,
          opening: (existing?.opening ?? 0) + row.opening,
          received: (existing?.received ?? 0) + row.received,
          distributed: (existing?.distributed ?? 0) + row.distributed,
          closing: (existing?.closing ?? 0) + row.closing,
        });
      }
      return Array.from(byItem.values()).filter(moved);
    }
    const fromItems = inventoryItems
      .map((item) => ({ item, f: figuresFor(item, ledgerByItem.get(item.id)) }))
      .filter(({ f }) => moved(f))
      .map(({ item, f }) => ({ name: item.name, unit: item.unit, source: f.source, opening: f.opening, received: f.received, distributed: f.distributed, closing: f.closing }));
    const fromRegisterOnly = extraGovStock.filter(moved).map((e) => ({
      name: e.name,
      unit: e.unit,
      source: "register" as const,
      opening: e.opening,
      received: e.received,
      distributed: e.issued,
      closing: e.closing,
    }));
    return [...fromItems, ...fromRegisterOnly];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aggregateMode, aggregateRows, inventoryItems, ledgerByItem, scmReceivedByCommodity, govByCommodity, extraGovStock]);

  // Schemes picked in Profile. Stock is kept by the government's schemes
  // (PHH, AAY): choosing some but not all of them shows those schemes'
  // stock from the SCM data; card-only schemes (NPH, APL White, …) have no
  // stock of their own.
  const { schemes: visibleSchemes } = useSchemePrefs();
  const stockSchemes = useMemo(() => {
    // Scheme "" holds a register opening that could not be split by scheme; it is no scheme of its own.
    const found = new Set<string>(scmSummary.map((r) => r.scheme).filter(Boolean));
    for (const e of govEntries) for (const s of Object.keys(e.allotedByScheme ?? {})) found.add(s);
    if (found.size === 0) ["PHH", "AAY"].forEach((s) => found.add(s));
    return orderedSchemes(Object.fromEntries(Array.from(found, (s) => [s, 1])));
  }, [scmSummary, govEntries]);
  const chosenStockSchemes = visibleSchemes.length === 0 ? stockSchemes : stockSchemes.filter((s) => visibleSchemes.includes(s));
  const schemeMode = !aggregateMode && visibleSchemes.length > 0 && chosenStockSchemes.length > 0 && chosenStockSchemes.length < stockSchemes.length;
  const noStockScheme = !aggregateMode && visibleSchemes.length > 0 && chosenStockSchemes.length === 0;

  // The chosen schemes' stock per commodity, from the SCM summary; the
  // allotment from the register's per-scheme split.
  const schemeStock = useMemo(() => {
    if (!schemeMode) return [];
    const byKey = new Map<string, { key: string; name: string; unit: string; allotted: number; allottedByScheme: Record<string, number>; opening: number; received: number; distributed: number; closing: number }>();
    for (const row of scmSummary) {
      if (!chosenStockSchemes.includes(row.scheme)) continue;
      const key = canonicalCommodity(row.commodity);
      const item = inventoryItems.find((i) => canonicalCommodity(i.name) === key || i.txField === key);
      const prev = byKey.get(key);
      const allottedByScheme = Object.fromEntries(
        Object.entries(govByCommodity.get(key)?.allottedByScheme ?? {}).filter(([s]) => chosenStockSchemes.includes(s))
      );
      byKey.set(key, {
        key,
        name: item?.name ?? row.commodity,
        unit: item?.unit ?? govEntries.find((e) => canonicalCommodity(e.commodity) === key)?.unit ?? "",
        allotted: Object.values(allottedByScheme).reduce((s, q) => s + q, 0),
        allottedByScheme,
        opening: (prev?.opening ?? 0) + (row.openingStock || 0),
        received: (prev?.received ?? 0) + (row.receivedQty || 0),
        distributed: (prev?.distributed ?? 0) + (row.distributedQty || 0),
        closing: (prev?.closing ?? 0) + (row.closingStock || 0),
      });
    }
    return Array.from(byKey.values()).filter(moved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schemeMode, scmSummary, chosenStockSchemes.join("|"), inventoryItems, govByCommodity, govEntries]);

  const itemSummaryCards = itemSummaries.length > 0 && (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {itemSummaries.map((s) => (
        <StockTile key={s.name} {...s} />
      ))}
      <div className="col-span-full -mt-3">
        <NegativeStockNote items={itemSummaries.map((s) => ({ label: s.name, closing: s.closing, source: s.source }))} />
      </div>
    </div>
  );

  const monthLabel = `${getMonthName(parseInt(monthFilter))} ${yearFilter}`;
  const govSynced = govEntries.length > 0;

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex justify-between items-start flex-wrap gap-3">
        <div>
          <h1 className="page-title">{t("inventory.title")}</h1>
          <p className="text-sm text-gray-500 mt-1">
            {aggregateMode ? t("inventory.allDealers") : `FPS ${viewingDealer?.fpsId ?? settings.fpsId}`} · {monthLabel}
          </p>
          {!aggregateMode && <SchemeFilterNote className="mt-1" />}
        </div>
        <div className="flex items-center gap-2">
          <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)}
            className="input-field w-36 text-sm" aria-label={t("transactions.month")}>
            {monthOptions.map((m) => (
              <option key={m} value={m}>{getMonthName(parseInt(m))}</option>
            ))}
          </select>
          <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}
            className="input-field w-24 text-sm" aria-label="Year">
            {yearOptions.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <div className="px-4 py-3 rounded-xl text-sm bg-red-50 text-red-700">{error}</div>}

      {aggregateMode && (
        <div className="px-4 py-3 rounded-xl text-sm bg-amber-50 text-amber-800">{t("common.readOnlyCollective")}</div>
      )}

      {aggregateMode && dealerScm.length > 0 && (
        <ScmPortalCheck key={`${yearFilter}-${monthFilter}`} dealers={dealerScm} year={yearFilter} month={monthFilter} onChecked={loadLedger} />
      )}

      {/* Where the figures come from (one dealer) */}
      {!aggregateMode && !loading && inventoryItems.length > 0 && (
        <div className={cn(
          "card p-4 flex flex-wrap items-center justify-between gap-3",
          govSynced ? "card-ok" : "card-warn"
        )}>
          <div className="min-w-0">
            <div className="text-sm font-medium text-gray-900">
              {govSynced ? t("inventory.sourceGovTitle") : t("inventory.sourceOwnTitle")}
            </div>
            <div className="text-xs text-gray-500 mt-0.5">{govSynced ? t("inventory.govSource") : t("inventory.govMissing")}</div>
            {govError && <div className="text-xs text-red-600 mt-1">{govError}</div>}
          </div>
          {!readOnly && (
            <button onClick={syncGovStock} disabled={govSyncing} className={govSynced ? "btn-secondary" : "btn-primary"}>
              {govSyncing ? t("common.loading") : t("inventory.syncGov")}
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="card p-12 text-center text-gray-400">{t("common.loading")}</div>
      ) : aggregateMode ? (
        aggregateRows.length === 0 ? (
          <EmptyState icon="inventory" title={t("inventory.noDataTitle")} description={t("inventory.noDataDesc")} />
        ) : (
          <>
            {itemSummaryCards}

            <div className="card overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100">
                <h3 className="section-title">{t("inventory.monthlyStockLedger")} — {t("inventory.allDealers")}</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <Th left>{t("inventory.dealer")}</Th>
                      <Th left>{t("inventory.item")}</Th>
                      <Th>{t("inventory.opening")}</Th>
                      <Th>{t("inventory.received")}</Th>
                      <Th>{t("inventory.distributed")}</Th>
                      <Th>{t("inventory.closing")}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {aggregateRows.filter(moved).map((row) => (
                      <tr key={`${row.fpsId}-${row.itemId}`} className="border-b border-gray-100 last:border-0 hover:bg-gray-50/60">
                        <td className="px-4 py-2.5 font-medium text-gray-800">{row.dealerName}</td>
                        <td className="px-4 py-2.5"><ItemName name={row.itemName} unit={row.unit} /></td>
                        <Num muted>{row.source === "allotment" ? "—" : formatNumber(row.opening)}</Num>
                        <Num>
                          {formatNumber(row.received)}
                          {row.source === "allotment" && <div className="text-xs text-amber-700">{t("inventory.allotted")}</div>}
                        </Num>
                        <Num>{formatNumber(row.distributed)}</Num>
                        <Closing value={row.closing} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )
      ) : schemeMode ? (
        <>
          {/* The chosen schemes' stock, from the SCM data */}
          <div className="card card-accent p-4 text-sm">
            <div className="font-medium text-gray-900">
              {t("inventory.schemeStockTitle", { schemes: chosenStockSchemes.join(", ") })}
            </div>
            <div className="text-xs text-gray-500 mt-0.5">{t("inventory.schemeStockSub")}</div>
          </div>
          {scmLoading ? (
            <div className="card p-12 text-center text-gray-400">{t("common.loading")}</div>
          ) : schemeStock.length === 0 ? (
            <EmptyState icon="inventory" title={t("inventory.noScmTitle")} description={t("inventory.noScmDesc")} />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {schemeStock.map((s) => (
                  <StockTile key={s.key} name={s.name} unit={s.unit} source="register"
                    opening={s.opening} received={s.received} distributed={s.distributed} closing={s.closing} />
                ))}
              </div>
              <div className="card overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100">
                  <h3 className="section-title">
                    {t("inventory.monthlyStockLedger")} — {chosenStockSchemes.join(", ")}
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">{t("inventory.ledgerSub")}</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <Th left>{t("inventory.item")}</Th>
                        <Th>{t("inventory.allotted")}</Th>
                        <Th>{t("inventory.opening")}</Th>
                        <Th>{t("inventory.received")}</Th>
                        <Th>{t("inventory.distributed")}</Th>
                        <Th>{t("inventory.closing")}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {schemeStock.map((s) => (
                        <tr key={s.key} className="border-b border-gray-100 last:border-0 hover:bg-gray-50/60">
                          <td className="px-4 py-2.5"><ItemName name={s.name} unit={s.unit} /></td>
                          <Num muted>
                            {s.allotted ? formatNumber(s.allotted) : "—"}
                            <SchemeSplit split={s.allottedByScheme} />
                          </Num>
                          <Num muted>{formatNumber(s.opening)}</Num>
                          <Num>{formatNumber(s.received)}</Num>
                          <Num>{formatNumber(s.distributed)}</Num>
                          <Closing value={s.closing} />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      ) : inventoryItems.length === 0 ? (
        <EmptyState icon="inventory" title={t("inventory.noItemsTitle")} description={t("inventory.noItemsDesc")} />
      ) : (
        <>
          {noStockScheme && (
            <div className="card card-warn p-4 text-sm text-gray-700">
              {t("inventory.noStockScheme", { schemes: visibleSchemes.join(", ") })}
            </div>
          )}
          {itemSummaryCards}

          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100">
              <h3 className="section-title">{t("inventory.monthlyStockLedger")}</h3>
              <p className="text-xs text-gray-500 mt-0.5">{t("inventory.ledgerSub")}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <Th left>{t("inventory.item")}</Th>
                    <Th>{t("inventory.allotted")}</Th>
                    <Th>{t("inventory.opening")}</Th>
                    <Th>{t("inventory.received")}</Th>
                    <Th>{t("inventory.distributed")}</Th>
                    <Th>{t("inventory.closing")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {inventoryItems.map((item) => {
                    const entry = ledgerByItem.get(item.id);
                    const draft = receivedDrafts[item.id];
                    const linkedToScm = !!item.txField;
                    const f = figuresFor(item, entry);
                    // A hand-kept item stays while it can be filled in, so its
                    // receipt can be entered before anything has moved.
                    const handKept = !f.fromGov && !linkedToScm && !readOnly;
                    if (!moved(f) && !handKept) return null;
                    return (
                      <tr key={item.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50/60">
                        <td className="px-4 py-2.5">
                          <ItemName name={item.name} unit={item.unit} gov={f.fromGov} govTitle={t("inventory.govSource")} />
                        </td>
                        <Num muted>
                          {f.allotted ? formatNumber(f.allotted) : "—"}
                          <SchemeSplit split={f.allottedByScheme} />
                        </Num>
                        <Num muted>{f.fromGov ? formatNumber(f.opening) : "—"}</Num>
                        <td className="px-4 py-2.5 text-right">
                          {f.fromGov ? (
                            <span className="font-mono">{formatNumber(f.received)}</span>
                          ) : linkedToScm ? (
                            // Only the allotment is known until the register is saved.
                            <span className="font-mono text-gray-300">—</span>
                          ) : (
                            <input
                              type="number"
                              className="input-field w-24 text-xs text-right py-1"
                              value={draft ?? entry?.received ?? ""}
                              placeholder="0"
                              disabled={readOnly}
                              title={t("inventory.enterReceived")}
                              onChange={(e) => setReceivedDrafts((d) => ({ ...d, [item.id]: e.target.value }))}
                              onBlur={() => saveReceived(item.id)}
                              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                            />
                          )}
                        </td>
                        <Num>{formatNumber(f.distributed)}</Num>
                        <Closing value={f.closing} />
                      </tr>
                    );
                  })}
                  {movedGovStock.map((e) => (
                    <tr key={`gov-${e.name}`} className="border-b border-gray-100 last:border-0 hover:bg-gray-50/60">
                      <td className="px-4 py-2.5">
                        <ItemName name={e.name} unit={e.unit} gov govTitle={t("inventory.govSource")} />
                      </td>
                      <Num muted>
                        {e.allotted ? formatNumber(e.allotted) : "—"}
                        <SchemeSplit split={e.allottedByScheme} />
                      </Num>
                      <Num muted>{formatNumber(e.opening)}</Num>
                      <Num>{formatNumber(e.received)}</Num>
                      <Num>{formatNumber(e.issued)}</Num>
                      <Closing value={e.closing} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Scheme-wise SCM data: detail most days, so folded away */}
      {!aggregateMode && (
        <details className="card group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-gray-900">{t("inventory.scmSummaryTitle")}</div>
              <div className="text-xs text-gray-500 mt-0.5">{t("inventory.scmSummarySub")}</div>
            </div>
            <span className="text-xs text-gray-400 transition-transform group-open:rotate-180">▾</span>
          </summary>
          <div className="px-5 pb-5">
            {!readOnly && (
              <div className="flex gap-2 justify-end mb-3">
                <button onClick={recomputeScmSummary} disabled={scmSyncing} title={t("inventory.recalculateHint")} className="btn-secondary">
                  {scmSyncing ? t("inventory.working") : t("inventory.recalculate")}
                </button>
                <button onClick={syncScmStock} disabled={scmSyncing} className="btn-secondary">
                  {scmSyncing ? t("inventory.syncing") : t("inventory.syncScm")}
                </button>
              </div>
            )}
            {scmError && <div className="mb-3 px-4 py-2 rounded-xl text-sm bg-red-50 text-red-700">{scmError}</div>}
            {scmLoading ? (
              <div className="text-center text-gray-400 text-sm py-6">{t("common.loading")}</div>
            ) : scmSummary.length === 0 ? (
              <div className="rounded-xl bg-gray-50 py-8 text-center">
                <div className="text-sm font-medium text-gray-700">{t("inventory.noScmTitle")}</div>
                <div className="text-xs text-gray-500 mt-1">{t("inventory.noScmDesc")}</div>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-100">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <Th left>{t("inventory.scheme")}</Th>
                      <Th left>{t("inventory.commodity")}</Th>
                      <Th>{t("inventory.opening")}</Th>
                      <Th>{t("inventory.received")}</Th>
                      <Th>{t("inventory.distributed")}</Th>
                      <Th>{t("inventory.closing")}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {scmSummary
                      .filter((row) => (!schemeMode || chosenStockSchemes.includes(row.scheme)) && (row.receivedQty || row.distributedQty))
                      .map((row) => (
                      <tr key={`${row.scheme}-${row.commodity}`} className="border-b border-gray-100 last:border-0">
                        <td className="px-4 py-2.5 font-medium text-gray-800">{row.scheme}</td>
                        <td className="px-4 py-2.5 text-gray-700">{row.commodity}</td>
                        <Num muted>{formatNumber(row.openingStock ?? 0)}</Num>
                        <Num>{formatNumber(row.receivedQty)}</Num>
                        <Num>{formatNumber(row.distributedQty)}</Num>
                        <Closing value={row.closingStock} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

function Th({ children, left }: { children: ReactNode; left?: boolean }) {
  return <th className={cn("table-head px-4 py-2.5 whitespace-nowrap", left ? "text-left" : "text-right")}>{children}</th>;
}

function Num({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return <td className={cn("px-4 py-2.5 text-right font-mono", muted ? "text-gray-500" : "text-gray-800")}>{children}</td>;
}

/** Closing stock: the figure that matters most; below zero means the books don't add up. */
function Closing({ value }: { value: number }) {
  return (
    <td className={cn("px-4 py-2.5 text-right font-mono font-semibold", value < 0 ? "text-red-600" : "text-gray-900")}>
      {formatNumber(value)}
    </td>
  );
}

function ItemName({ name, unit, gov, govTitle }: { name: string; unit: string; gov?: boolean; govTitle?: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="font-medium text-gray-900">{name}</span>
      <span className="text-xs text-gray-400">{unit}</span>
      {gov && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" title={govTitle} />}
    </div>
  );
}

/**
 * One item's month at a glance: what is in stock now (big), how much of
 * what was available has been given out (bar), and the figures behind it.
 */
function StockTile({ name, unit, source, opening, received, distributed, closing }: {
  name: string; unit: string; source: StockFigure["source"];
  opening: number; received: number; distributed: number; closing: number;
}) {
  const { t } = useTranslation();
  const showOpening = source !== "allotment";
  const available = (showOpening ? opening : 0) + received;
  const pct = available > 0 ? Math.min(100, Math.round((distributed / available) * 100)) : 0;
  const inLabel = source === "allotment" ? "inventory.allotted" : source === "mixed" ? "inventory.receivedOrAllotted" : "inventory.received";
  return (
    <div className="card lift p-5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-base font-semibold text-gray-900 truncate">{name}</span>
        <span className="text-xs text-gray-400">{unit}</span>
      </div>
      <div className="mt-2 text-xs text-gray-500">{t("inventory.inStock")}</div>
      <div className={cn("text-3xl font-semibold font-mono", closing < 0 ? "text-red-600" : "text-gray-900")}>
        <CountUp text={formatNumber(closing)} />
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-gray-100 overflow-hidden">
        <div key={pct} className={cn("bar-grow h-full rounded-full bg-gradient-to-r", closing < 0 ? "from-red-400 to-red-500" : "from-blue-400 to-blue-600")} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1 text-xs text-gray-500">{t("inventory.givenOutPct", { pct })}</div>
      <div className="mt-3 text-xs">
        <div className="register-row">
          <div className="text-gray-400">{t("inventory.opening")}</div>
          <div className="font-mono text-gray-700">{showOpening ? formatNumber(opening) : "—"}</div>
        </div>
        <div className="register-row">
          <div className="text-gray-400 truncate">{t(inLabel)}</div>
          <div className="font-mono text-gray-700">{formatNumber(received)}</div>
        </div>
        <div className="register-row">
          <div className="text-gray-400">{t("inventory.distributed")}</div>
          <div className="font-mono text-gray-700">{formatNumber(distributed)}</div>
        </div>
      </div>
    </div>
  );
}
