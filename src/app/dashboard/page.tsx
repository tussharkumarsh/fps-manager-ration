"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  PieChart, Pie, Cell, ResponsiveContainer, LineChart, Line,
} from "recharts";
import { useStore } from "@/store/useStore";
import { EmptyState, MiniStat, MonthFilter, StockCard } from "@/components/ui";
import { calculateMonthlyStats, calculateChartData, periodLabel, getMonthName, formatNumber, getDistinctMonths, getCurrentMonth, rationMonth } from "@/lib/utils";
import { allDealersCustomers, familySummary, latestOwnFileCards, monthlyFamilySummary, myCustomers } from "@/lib/familySummary";
import { monthlyTransactionBreakdown } from "@/lib/multiTransactions";
import Link from "next/link";
import { FamilySummarySection, MonthWiseFamilyTable } from "@/components/dashboard/FamilySummary";
import { useAutoLoadMonth } from "@/hooks/useAutoLoadMonth";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { apiFetch } from "@/lib/apiFetch";
import { withView } from "@/lib/viewParam";
import type { Customer, StockFigure, Transaction } from "@/types";

const COLORS = ["#2563eb", "#059669", "#d97706", "#7c3aed", "#dc2626", "#0891b2"];

const STOCK_ITEMS = [
  { key: "wheat", unit: "Kg", icon: "🌾" },
  { key: "rice", unit: "Kg", icon: "🍚" },
  { key: "sugar", unit: "Kg", icon: "🧂" },
  { key: "jowar", unit: "Kg", icon: "🌽" },
  { key: "saree", unit: "Pcs", icon: "👘" },
] as const;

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
  const { transactions, customers: masterCustomers, settings, viewingDealer } = useStore();
  const { t } = useTranslation();
  const aggregateMode = session?.role === "admin" && !viewingDealer;
  const scopeLabel = aggregateMode
    ? t("common.allDealersCollective")
    : `FPS ${viewingDealer?.fpsId ?? settings.fpsId}`;
  useAutoLoadMonth(settings.month, settings.year);

  const [monthFilter, setMonthFilter] = useState<string>(getCurrentMonth());
  const monthOptions = useMemo(() => getDistinctMonths(transactions), [transactions]);

  const stock = useStock(monthFilter, viewingDealer?.fpsId, status === "authenticated");

  const scopedTransactions = useMemo(() => {
    if (monthFilter === "ALL") return transactions;
    return transactions.filter((t) => rationMonth(t) === monthFilter);
  }, [transactions, monthFilter]);

  const stats = useMemo(() => calculateMonthlyStats(scopedTransactions), [scopedTransactions]);
  const chartData = useMemo(() => calculateChartData(scopedTransactions), [scopedTransactions]);

  // Family figures are matched against Customer Master: distinct ration
  // cards, never transaction counts. familySummary itself separates active,
  // disabled and other-shop (portability) families.
  // Only master cards with at least one transaction (in any month) count.
  const customers = useMemo(
    () =>
      aggregateMode
        ? allDealersCustomers(masterCustomers, transactions)
        : myCustomers(masterCustomers, transactions, viewingDealer?.fpsId ?? settings.fpsId),
    [aggregateMode, masterCustomers, transactions, viewingDealer?.fpsId, settings.fpsId]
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
    () => [
      { name: "PHH", value: families.servedByScheme.phh },
      { name: "AAY", value: families.servedByScheme.aay },
    ],
    [families]
  );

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
        <h3 className="text-sm font-semibold">📦 {t("inventory.availableStock")}</h3>
        <span className="text-xs text-gray-400">
          {monthFilter === "ALL" ? t("inventory.stockAllMonths") : `${t("inventory.asOfEndOf")} ${period}`} · {stockNote}
        </span>
      </div>
      {stock && (
        <div className="grid grid-cols-2 md:grid-cols-3 min-[1400px]:grid-cols-5 gap-4">
          {STOCK_ITEMS.map((item) => {
            const f = stock.find((x) => x.key === item.key);
            if (!f) return null;
            return (
              <StockCard key={item.key} name={`${item.icon} ${t(`transactions.${item.key}`)}`} unit={item.unit}
                received={f.received} distributed={f.distributed} balance={f.closing} balanceLabel={t("inventory.remaining")}
                source={f.source}
                opening={f.source !== "allotment" && monthFilter !== "ALL" ? f.opening : undefined}
                allotted={f.source === "register" ? f.allotted : undefined} />
            );
          })}
        </div>
      )}
    </div>
  );

  if (transactions.length === 0) {
    return (
      <div className="p-6 space-y-6">
        <div>
          <h1 className="text-xl font-bold mb-2">📊 {t("dashboard.title")}</h1>
          <p className="text-sm text-gray-500 mb-6">
            {scopeLabel} · {getMonthName(parseInt(settings.month))} {settings.year}
          </p>
        </div>
        {itemCardsSection}
        <EmptyState
          icon="📋"
          title={t("dashboard.noTransactionsTitle")}
          description={t("dashboard.noTransactionsDesc")}
        />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-start flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold">📊 {t("dashboard.title")}</h1>
          <p className="text-sm text-gray-500 mt-1">
            {scopeLabel} · {period} · {formatNumber(scopedTransactions.length)} record(s)
          </p>
        </div>

        <div className="flex gap-3 items-center flex-wrap">
          <MonthFilter value={monthFilter} onChange={setMonthFilter} options={monthOptions} allLabel={t("dashboard.allMonths")} />

          {monthFilter !== "ALL" && (
            <button
              onClick={() => setMonthFilter("ALL")}
              className="text-xs text-gray-400 hover:text-gray-600 underline"
            >
              {t("common.clearFilters")}
            </button>
          )}
        </div>
      </div>

      {/* Item cards: the government stock register's figures (see StockFigure) */}
      {itemCardsSection}

      {/* Family summary: matched against active Customer Master families */}
      <FamilySummarySection
        fileMode={fileMode}
        key={monthFilter}
        summary={families}
        coverage={coverage}
        dealersWithoutList={dealersWithoutList}
        isAllMonths={monthFilter === "ALL"}
        monthCount={monthlyFamilies.length}
      />

      {/* Transactions reconciled with families: single vs repeat visits */}
      <div className="card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold">🧾 {t("dashboard.txnReconcile")}</h3>
          {txnBreakdown.multiFamilies > 0 && (
            <Link href={`/reports?tab=multiTxn&month=${encodeURIComponent(monthFilter)}`}
              className="text-xs text-blue-600 hover:underline">
              {t("dashboard.viewMultiReport")}
            </Link>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: t("otherShops.transactions"), value: txnBreakdown.transactions, tone: "text-gray-900" },
            { label: t("otherShops.families"), value: txnBreakdown.families, tone: "text-gray-900" },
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
      </div>

      {monthlyFamilies.length > 1 && (
        <MonthWiseFamilyTable rows={monthlyFamilies} selected={monthFilter} onSelect={setMonthFilter} fileMode={fileMode} />
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="lg:col-span-2 card p-5">
          <h3 className="text-sm font-semibold mb-4">{t("dashboard.dailyDistribution")}</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="date" fontSize={11} tick={{ fill: "#94a3b8" }} />
              <YAxis fontSize={11} tick={{ fill: "#94a3b8" }} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="wheat" fill="#2563eb" name="Wheat" radius={[4, 4, 0, 0]} />
              <Bar dataKey="rice" fill="#059669" name="Rice" radius={[4, 4, 0, 0]} />
              <Bar dataKey="sugar" fill="#d97706" name="Sugar" radius={[4, 4, 0, 0]} />
              <Bar dataKey="jowar" fill="#7c3aed" name="Jowar" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold mb-4">{t("dashboard.schemeSplitFamilies")}</h3>
          <SplitPie data={schemeData} colors={COLORS} />
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold mb-4">{t("dashboard.authMethods")}</h3>
          <SplitPie data={authData} colors={COLORS.slice(2)} />
        </div>
      </div>

      {/* Trend Line */}
      <div className="card p-5">
        <h3 className="text-sm font-semibold mb-4">{t("dashboard.dailyTransactionsByScheme")}</h3>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="date" fontSize={11} tick={{ fill: "#94a3b8" }} />
            <YAxis fontSize={11} tick={{ fill: "#94a3b8" }} />
            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
            <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="phh" stroke="#2563eb" strokeWidth={2} name="PHH" dot={{ r: 3 }} />
            <Line type="monotone" dataKey="aay" stroke="#d97706" strokeWidth={2} name="AAY" dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

    </div>
  );
}
