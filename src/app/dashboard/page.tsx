"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  PieChart, Pie, Cell, ResponsiveContainer, LineChart, Line,
} from "recharts";
import { useStore } from "@/store/useStore";
import { EmptyState, MiniStat, MonthFilter, StockCard } from "@/components/ui";
import { NegativeStockNote } from "@/components/inventory/NegativeStockNote";
import { cn, calculateMonthlyStats, calculateChartData, periodLabel, getMonthName, formatNumber, getDistinctMonths, getCurrentMonth, rationMonth } from "@/lib/utils";
import { allDealersCustomers, familySummary, latestOwnFileCards, monthlyFamilySummary, myCustomers } from "@/lib/familySummary";
import { monthlyTransactionBreakdown } from "@/lib/multiTransactions";
import Link from "next/link";
import { FamilySummarySection, MonthWiseFamilyTable } from "@/components/dashboard/FamilySummary";
import { inVisibleSchemes, orderedSchemes, schemeColor, transactionsInSchemes } from "@/lib/schemes";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import SchemeFilterNote from "@/components/schemes/SchemeFilterNote";
import { useAutoLoadMonth } from "@/hooks/useAutoLoadMonth";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { apiFetch } from "@/lib/apiFetch";
import { withView } from "@/lib/viewParam";
import type { Customer, StockFigure, Transaction } from "@/types";
import { itemKey, itemLabel, itemsIn, itemUnit, normalizeUnit } from "@/lib/commodities";

/** Bar colours for the daily item chart, by position (any number of items). */
const ITEM_COLORS = ["#2563eb", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#65a30d", "#dc2626", "#4f46e5", "#ca8a04"];

/** Saved stock figures for a ration month ("YYYY-MM") or "ALL"; null while loading or when they can't be read. */
function useStock(monthFilter: string, viewingFpsId: string | undefined, ready: boolean) {
  const [loaded, setLoaded] = useState<{ key: string; stock: StockFigure[] } | null>(null);
  const key = `${viewingFpsId ?? ""}|${monthFilter}`;

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const [year, month] = monthFilter.split("-");
    const query = monthFilter === "ALL" ? "month=ALL" : `year=${year}&month=${parseInt(month, 10)}`;
    apiFetch(withView(`/api/inventory/stock?${query}`, viewingFpsId))
      .then(async (res) => {
        const data = await res.json();
        if (!cancelled && res.ok) setLoaded({ key, stock: data.stock });
      })
      .catch(() => {
        // Non-fatal — the dashboard's main content doesn't depend on this.
      });
    return () => {
      cancelled = true;
    };
  }, [monthFilter, viewingFpsId, ready, key]);

  // Never another month's or dealer's figures while the new ones load.
  return loaded?.key === key ? loaded.stock : null;
}

/** Donut of a split, with each part's share in the legend (labels around the ring get cut off in a narrow card). */
function SplitPie({ data, colors }: { data: { name: string; value: number }[]; colors: string[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const share = (name: string) => {
    const value = data.find((d) => d.name === name)?.value ?? 0;
    return total > 0 ? Math.round((value / total) * 100) : 0;
  };
  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Pie data={data} cx="50%" cy="50%" innerRadius="42%" outerRadius="70%" dataKey="value">
          {data.map((d, i) => (<Cell key={d.name} fill={colors[i]} />))}
        </Pie>
        <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
        <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} formatter={(name) => `${name} ${share(String(name))}%`} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export default function DashboardPage() {
  const { data: session, status } = useSession();
  const { transactions: allTransactions, customers: masterCustomers, settings, viewingDealer } = useStore();
  // Schemes picked in Profile: every figure below is for those cards only
  // (stock is the shop's real goods and is not split by scheme).
  const { schemes: visibleSchemes } = useSchemePrefs();
  const transactions = useMemo(
    () => transactionsInSchemes(allTransactions, masterCustomers, visibleSchemes),
    [allTransactions, masterCustomers, visibleSchemes]
  );
  const { t } = useTranslation();
  const aggregateMode = session?.role === "admin" && !viewingDealer;
  const scopeLabel = aggregateMode
    ? t("common.allDealersCollective")
    : `FPS ${viewingDealer?.fpsId ?? settings.fpsId}`;
  useAutoLoadMonth(settings.month, settings.year);

  const [monthFilter, setMonthFilter] = useState<string>(getCurrentMonth());
  const [chartView, setChartView] = useState<"items" | "txns">("items");
  const monthOptions = useMemo(() => getDistinctMonths(allTransactions), [allTransactions]);

  const stock = useStock(monthFilter, viewingDealer?.fpsId, status === "authenticated");

  const scopedTransactions = useMemo(() => {
    if (monthFilter === "ALL") return transactions;
    return transactions.filter((t) => rationMonth(t) === monthFilter);
  }, [transactions, monthFilter]);

  const stats = useMemo(() => calculateMonthlyStats(scopedTransactions), [scopedTransactions]);
  const chartData = useMemo(() => calculateChartData(scopedTransactions), [scopedTransactions]);
  // One bar per item handed out in the period, whatever the items are.
  const chartItems = useMemo(() => itemsIn(scopedTransactions), [scopedTransactions]);

  // Family figures are matched against Customer Master: distinct ration
  // cards, never transaction counts. familySummary itself separates active,
  // disabled and other-shop (portability) families.
  // Only master cards with at least one transaction (in any month) count.
  const customers = useMemo(
    () =>
      (aggregateMode
        ? allDealersCustomers(masterCustomers, allTransactions)
        : myCustomers(masterCustomers, allTransactions, viewingDealer?.fpsId ?? settings.fpsId)
      ).filter((c) => inVisibleSchemes(c, visibleSchemes)),
    [aggregateMode, masterCustomers, allTransactions, viewingDealer?.fpsId, settings.fpsId, visibleSchemes]
  );
  const fileMode = !aggregateMode && latestOwnFileCards(masterCustomers, viewingDealer?.fpsId ?? settings.fpsId) !== null;
  // The whole master (incl. other FPSs' cards) only supplies names.
  const families = useMemo(
    () => familySummary(scopedTransactions, customers, masterCustomers),
    [scopedTransactions, customers, masterCustomers]
  );
  // All dealers: one without a customer list has families served but none
  // registered, so it can't be part of the coverage percentage.
  const { coverage, dealersWithoutList } = useMemo(() => {
    if (!aggregateMode) return { coverage: families, dealersWithoutList: [] as string[] };
    const withList = new Set((customers as (Customer & { fpsId?: string })[]).map((c) => c.fpsId));
    const without = new Map<string, string>();
    for (const tx of scopedTransactions as (Transaction & { dealerName?: string })[]) {
      if (tx.fpsId && !withList.has(tx.fpsId)) without.set(tx.fpsId, tx.dealerName || tx.fpsId);
    }
    if (without.size === 0) return { coverage: families, dealersWithoutList: [] as string[] };
    return {
      coverage: familySummary(scopedTransactions.filter((tx) => withList.has(tx.fpsId)), customers, masterCustomers),
      dealersWithoutList: Array.from(without.values()),
    };
  }, [aggregateMode, families, customers, masterCustomers, scopedTransactions]);
  const monthlyFamilies = useMemo(
    () => monthlyFamilySummary(transactions, customers, masterCustomers),
    [transactions, customers, masterCustomers]
  );

  const txnBreakdown = useMemo(() => monthlyTransactionBreakdown(scopedTransactions), [scopedTransactions]);

  const schemeData = useMemo(
    () => {
      const by = families.servedByScheme.by;
      // Every scheme served (PHH, AAY, APL White, …). PHH and AAY stay even
      // at 0, or with a choice in Profile, the chosen schemes do.
      const base = Object.fromEntries((visibleSchemes.length > 0 ? visibleSchemes : ["PHH", "AAY"]).map((x) => [x, 0]));
      return orderedSchemes(base, by).map((name) => ({ name, value: by[name] ?? 0 }));
    },
    [families, visibleSchemes]
  );

  // A PHH/AAY line shows unless a Profile choice leaves it out and it is
  // empty (cards like APL White can be sold under PHH, so keep real data).
  const showLine = (scheme: string, key: "phh" | "aay") =>
    visibleSchemes.length === 0 || visibleSchemes.includes(scheme) || chartData.some((d) => (d[key] ?? 0) > 0);

  const authData = useMemo(
    () => [
      { name: "Authenticated", value: stats.authCount },
      { name: "OTP", value: stats.otpCount },
      { name: "IRIS", value: stats.irisCount },
    ],
    [stats]
  );

  const period = periodLabel(monthFilter, t("dashboard.allMonths"));

  const stockNote = !stock
    ? t("common.loading")
    : stock.some((f) => f.source === "allotment")
      ? t("inventory.stockAllotmentOnly")
      : stock.some((f) => f.source === "mixed")
        ? t("inventory.stockMixed")
        : t("inventory.govSource");

  const itemCardsSection = (
    <div className="card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">{t("inventory.availableStock")}</h3>
          <p className="text-xs text-gray-500 mt-0.5">
            {monthFilter === "ALL" ? t("inventory.stockAllMonths") : `${t("inventory.asOfEndOf")} ${period}`} · {stockNote}
          </p>
        </div>
        <Link href="/inventory" className="text-xs font-medium text-blue-600 hover:underline">{t("dashboard.openInventory")}</Link>
      </div>
      {stock && (
        <div className="grid grid-cols-2 md:grid-cols-3 min-[1400px]:grid-cols-5 gap-3">
          {/* Only commodities allotted, received or distributed in the period; one merely holding old stock (opening/closing only) isn't shown. */}
          {stock.filter((f) => f.allotted || f.received || f.distributed).map((f) => {
            const key = f.name ? itemKey(f.name, f.unit) || f.key : f.key;
            return (
              <StockCard key={f.key} name={itemLabel(key, t)} unit={itemUnit(key) || normalizeUnit(f.unit || "")}
                received={f.received} distributed={f.distributed} balance={f.closing} balanceLabel={t("inventory.remaining")}
                source={f.source}
                opening={f.source !== "allotment" && monthFilter !== "ALL" ? f.opening : undefined}
                allotted={f.source === "register" ? f.allotted : undefined} />
            );
          })}
        </div>
      )}
      {stock && (
        <NegativeStockNote
          items={stock
            .filter((f) => f.allotted || f.received || f.distributed)
            .map((f) => ({ label: itemLabel(f.name ? itemKey(f.name, f.unit) || f.key : f.key, t), closing: f.closing, source: f.source }))}
        />
      )}
    </div>
  );

  const header = (
    <div className="flex justify-between items-start flex-wrap gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{t("dashboard.title")}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {allTransactions.length === 0
            ? `${scopeLabel} · ${getMonthName(parseInt(settings.month))} ${settings.year}`
            : `${scopeLabel} · ${period} · ${t("transactions.recordsOf", { shown: formatNumber(scopedTransactions.length), total: formatNumber(transactions.length) })}`}
        </p>
        <SchemeFilterNote className="mt-1" />
      </div>
      {allTransactions.length > 0 && (
        <div className="flex gap-3 items-center">
          <MonthFilter value={monthFilter} onChange={setMonthFilter} options={monthOptions} allLabel={t("dashboard.allMonths")} />
          {monthFilter !== "ALL" && (
            <button onClick={() => setMonthFilter("ALL")} className="text-xs font-medium text-blue-600 hover:underline">
              {t("dashboard.allMonths")}
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (allTransactions.length === 0) {
    return (
      <div className="p-6 space-y-5">
        {header}
        {itemCardsSection}
        <EmptyState
          icon="📋"
          title={t("dashboard.noTransactionsTitle")}
          description={t("dashboard.noTransactionsDesc")}
        />
      </div>
    );
  }

  const axis = { fontSize: 11, tick: { fill: "#94a3b8" } };
  const tip = { contentStyle: { fontSize: 12, borderRadius: 8 } };

  return (
    <div className="p-6 space-y-5">
      {header}

      {/* Families first; stock between the summary and the family lists */}
      <FamilySummarySection
        fileMode={fileMode}
        key={monthFilter}
        summary={families}
        coverage={coverage}
        dealersWithoutList={dealersWithoutList}
        isAllMonths={monthFilter === "ALL"}
        monthCount={monthlyFamilies.length}
      >
        {itemCardsSection}
      </FamilySummarySection>

      {/* Day by day: items given out, or transactions per scheme */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-sm font-semibold text-gray-900">
              {chartView === "items" ? t("dashboard.dailyDistribution") : t("dashboard.dailyTransactionsByScheme")}
            </h3>
            <div className="flex gap-0.5 p-0.5 rounded-lg bg-apple-fill">
              {(["items", "txns"] as const).map((v) => (
                <button key={v} onClick={() => setChartView(v)}
                  className={cn(
                    "px-3 py-1 rounded-md text-xs font-medium transition-all",
                    chartView === v ? "bg-white text-apple-label shadow-sm" : "text-apple-secondary hover:text-apple-label"
                  )}>
                  {v === "items" ? t("transactions.items") : t("transactions.title")}
                </button>
              ))}
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            {chartView === "items" ? (
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                <XAxis dataKey="date" {...axis} />
                <YAxis {...axis} />
                <Tooltip {...tip} />
                <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
                {chartItems.map((key, i) => (
                  <Bar key={key} dataKey={(d: { items: Record<string, number> }) => d.items[key] ?? 0}
                    fill={ITEM_COLORS[i % ITEM_COLORS.length]} name={itemLabel(key, t)} radius={[4, 4, 0, 0]} />
                ))}
              </BarChart>
            ) : (
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                <XAxis dataKey="date" {...axis} />
                <YAxis {...axis} />
                <Tooltip {...tip} />
                <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
                {showLine("PHH", "phh") && (
                  <Line type="monotone" dataKey="phh" stroke="#2563eb" strokeWidth={2} name="PHH" dot={{ r: 3 }} />
                )}
                {showLine("AAY", "aay") && (
                  <Line type="monotone" dataKey="aay" stroke="#d97706" strokeWidth={2} name="AAY" dot={{ r: 3 }} />
                )}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>

        <div className="card p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">{t("dashboard.schemeSplitFamilies")}</h3>
            <SplitPie data={schemeData} colors={schemeData.map((d) => schemeColor(d.name).hex)} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">{t("dashboard.authMethods")}</h3>
            <SplitPie data={authData} colors={["#059669", "#7c3aed", "#0891b2"]} />
          </div>
        </div>
      </div>

      {/* Transactions reconciled with families: single vs repeat visits */}
      <div className="card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-gray-900">{t("dashboard.txnReconcile")}</h3>
          {txnBreakdown.multiFamilies > 0 && (
            <Link href={`/reports?tab=multiTxn&month=${encodeURIComponent(monthFilter)}`}
              className="text-xs font-medium text-blue-600 hover:underline">
              {t("dashboard.viewMultiReport")}
            </Link>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: t("otherShops.transactions"), value: txnBreakdown.transactions, tone: "text-gray-900" },
            { label: txnBreakdown.months > 1 ? t("dashboard.familyMonths") : t("otherShops.families"), value: txnBreakdown.families, tone: "text-gray-900" },
            { label: t("reports.singleTxnFamilies"), value: txnBreakdown.singleFamilies, tone: "text-emerald-700" },
            { label: t("reports.multiTxnFamilies"), value: txnBreakdown.multiFamilies, tone: "text-amber-600" },
            { label: t("reports.extraTxns"), value: txnBreakdown.extraTransactions, tone: "text-amber-600" },
          ].map((x) => (
            <MiniStat key={x.label} label={x.label} value={x.value} tone={x.tone} />
          ))}
        </div>
        <p className="mt-3 text-xs text-gray-500 font-mono">
          {t("dashboard.txnEquation", {
            txns: formatNumber(txnBreakdown.transactions),
            single: formatNumber(txnBreakdown.singleFamilies),
            multi: formatNumber(txnBreakdown.multiFamilies),
            multiTxns: formatNumber(txnBreakdown.multiTransactions),
          })}
        </p>
        {txnBreakdown.months > 1 && (
          <p className="mt-1 text-xs text-gray-500">
            {t("dashboard.familyMonthsNote", { months: txnBreakdown.months, families: formatNumber(txnBreakdown.distinctFamilies) })}
          </p>
        )}
      </div>

      {monthlyFamilies.length > 1 && (
        <MonthWiseFamilyTable rows={monthlyFamilies} selected={monthFilter} onSelect={setMonthFilter} fileMode={fileMode} />
      )}
    </div>
  );
}
