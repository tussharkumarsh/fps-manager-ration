"use client";

import { useState, useMemo, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { DataTable, Badge, TabGroup, DateRangeFilter, EmptyState, ColumnPicker, MonthFilter, type Column } from "@/components/ui";
import { cn, calculateDailySummary, countFamilies, periodLabel, formatNumber, formatDate, dateOnly, getDistinctMonths, getCurrentMonth, activeCustomers, rationMonth } from "@/lib/utils";
import { useAutoLoadMonth } from "@/hooks/useAutoLoadMonth";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { DailySummary, Transaction } from "@/types";
import { allDealersCustomers, myCustomers } from "@/lib/familySummary";
import { MultiTransactionReport } from "@/components/reports/MultiTransactionReport";
import { PendingListTab } from "@/components/reports/PendingListTab";
import { GoshwaraTab } from "@/components/reports/GoshwaraTab";
import { MachineDistributionTab } from "@/components/reports/MachineDistributionTab";
import { MonthlyDatesTab } from "@/components/reports/MonthlyDatesTab";
import { ShopActivityTab } from "@/components/reports/ShopActivityTab";
import { inVisibleSchemes, transactionsInSchemes } from "@/lib/schemes";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import SchemeFilterNote from "@/components/schemes/SchemeFilterNote";

const DAILY_COLUMNS_STORAGE_KEY = "reports.dailyColumns.v2";
/** Saved before the Families column existed; read once and carried over with it switched on. */
const DAILY_COLUMNS_STORAGE_KEY_V1 = "reports.dailyColumns";
/** Daily Summary columns shown until the dealer picks their own: totals per item, not the PHH/AAY split. */
const DEFAULT_DAILY_COLUMNS = [
  "phhFamilies", "aayFamilies", "totalWheat", "totalRice", "totalSugar", "totalJowar", "totalAmount", "totalTransactions", "totalFamilies",
];

/** A scheme-wise row; `customer` is name + SRC No so the table search finds either. */
type SchemeRow = Transaction & { customerName?: string; customer?: string };

export default function ReportsPage() {
  const { data: session } = useSession();
  const { t } = useTranslation();
  const { transactions: allTransactions, customers: allCustomers, settings, viewingDealer } = useStore();
  const isAdmin = session?.role === "admin";
  const readOnly = isAdmin;
  const aggregateMode = isAdmin && !viewingDealer;
  // Schemes picked in Profile: every report covers those families only.
  const { schemes: visibleSchemes } = useSchemePrefs();
  const transactions = useMemo(
    () => transactionsInSchemes(allTransactions, allCustomers, visibleSchemes),
    [allTransactions, allCustomers, visibleSchemes]
  );
  // Active master cards with at least one transaction (in any month): cards
  // that never took ration stay out of the pending list and every report.
  const customers = useMemo(
    () =>
      activeCustomers(
        aggregateMode
          ? allDealersCustomers(allCustomers, allTransactions)
          : myCustomers(allCustomers, allTransactions, viewingDealer?.fpsId ?? settings.fpsId)
      ).filter((c) => inVisibleSchemes(c, visibleSchemes)),
    [aggregateMode, allCustomers, allTransactions, viewingDealer?.fpsId, settings.fpsId, visibleSchemes]
  );
  const scopeLabel = aggregateMode
    ? t("common.allDealersCollective")
    : `FPS ${viewingDealer?.fpsId ?? settings.fpsId}`;
  useAutoLoadMonth(settings.month, settings.year);
  const [reportType, setReportType] = useState("daily");
  const [monthFilter, setMonthFilter] = useState<string>(getCurrentMonth());
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [printScheme, setPrintScheme] = useState<"ALL" | "PHH" | "AAY">("ALL");
  const [schemeView, setSchemeView] = useState<"PHH" | "AAY">("PHH");
  // Deep link from the dashboard: /reports?tab=multiTxn&month=YYYY-MM (or ALL).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const tab = q.get("tab");
    const month = q.get("month");
    if (tab === "multiTxn") setReportType(tab);
    if (month && (month === "ALL" || /^\d{4}-\d{2}$/.test(month))) setMonthFilter(month);
  }, []);

  // null = all daily-summary columns (the default before any choice is made).
  const [dailyColumnKeys, setDailyColumnKeys] = useState<string[] | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(DAILY_COLUMNS_STORAGE_KEY);
      if (stored) {
        setDailyColumnKeys(JSON.parse(stored));
      } else {
        const old = localStorage.getItem(DAILY_COLUMNS_STORAGE_KEY_V1);
        if (old) setDailyColumnKeys([...JSON.parse(old), "totalFamilies"]);
      }
    } catch {
      // Storage unavailable or corrupt — fall back to all columns.
    }
  }, []);

  const changeDailyColumns = (keys: string[]) => {
    setDailyColumnKeys(keys);
    try {
      localStorage.setItem(DAILY_COLUMNS_STORAGE_KEY, JSON.stringify(keys));
    } catch {
      // Non-fatal — the choice just won't be remembered.
    }
  };

  const monthOptions = useMemo(() => getDistinctMonths(allTransactions), [allTransactions]);

  const scopedTransactions = useMemo(() => {
    let result = transactions;
    if (monthFilter !== "ALL") result = result.filter((t) => rationMonth(t) === monthFilter);
    if (fromDate) result = result.filter((t) => dateOnly(t.date) >= fromDate);
    if (toDate) result = result.filter((t) => dateOnly(t.date) <= toDate);
    return result;
  }, [transactions, monthFilter, fromDate, toDate]);
  // The daily goshwara is a stock register: the shop's stock covers every
  // scheme and every day of the month, so neither the Profile scheme choice
  // nor the date range may leave days out of its running balance.
  const monthStockTransactions = useMemo(
    () => (monthFilter === "ALL" ? [] : allTransactions.filter((t) => rationMonth(t) === monthFilter)),
    [allTransactions, monthFilter]
  );

  const customerMap = useMemo(() => {
    const m: Record<string, string> = {};
    allCustomers.forEach((c) => { m[c.srcNo] = c.name; });
    return m;
  }, [allCustomers]);

  const enriched = useMemo(
    () => scopedTransactions.map((t) => ({ ...t, customerName: customerMap[t.srcNo] || "", customer: `${customerMap[t.srcNo] || ""} ${t.srcNo}` })),
    [scopedTransactions, customerMap]
  );

  const dailySummary = useMemo(() => calculateDailySummary(scopedTransactions), [scopedTransactions]);

  const dailyWithTotals = useMemo(() => {
    const totals: DailySummary = {
      date: "TOTAL",
      // Families are distinct over the whole period: one served on two days counts once.
      phhFamilies: countFamilies(scopedTransactions.filter((t) => t.scheme === "PHH")),
      phhWheat: dailySummary.reduce((s, r) => s + r.phhWheat, 0),
      phhRice: dailySummary.reduce((s, r) => s + r.phhRice, 0),
      phhSugar: dailySummary.reduce((s, r) => s + r.phhSugar, 0),
      phhJowar: dailySummary.reduce((s, r) => s + r.phhJowar, 0),
      aayFamilies: countFamilies(scopedTransactions.filter((t) => t.scheme === "AAY")),
      aayWheat: dailySummary.reduce((s, r) => s + r.aayWheat, 0),
      aayRice: dailySummary.reduce((s, r) => s + r.aayRice, 0),
      aaySugar: dailySummary.reduce((s, r) => s + r.aaySugar, 0),
      aaySaree: dailySummary.reduce((s, r) => s + r.aaySaree, 0),
      aayJowar: dailySummary.reduce((s, r) => s + r.aayJowar, 0),
      totalWheat: dailySummary.reduce((s, r) => s + r.totalWheat, 0),
      totalRice: dailySummary.reduce((s, r) => s + r.totalRice, 0),
      totalSugar: dailySummary.reduce((s, r) => s + r.totalSugar, 0),
      totalJowar: dailySummary.reduce((s, r) => s + r.totalJowar, 0),
      totalAmount: dailySummary.reduce((s, r) => s + r.totalAmount, 0),
      totalTransactions: dailySummary.reduce((s, r) => s + r.totalTransactions, 0),
      totalFamilies: countFamilies(scopedTransactions),
    };
    return [...dailySummary, totals];
  }, [dailySummary, scopedTransactions]);

  const monthLabel = periodLabel(monthFilter, t("dashboard.allMonths"), fromDate, toDate);

  /** Render the print-only tables for the chosen scheme(s), then open the print dialog. */
  const printSchemeReport = (scheme: "ALL" | "PHH" | "AAY") => {
    setPrintScheme(scheme);
    setTimeout(() => {
      window.print();
      setPrintScheme("ALL");
    }, 0);
  };

  const num = (v: unknown) => formatNumber(Number(v));
  const bold = (v: unknown) => <strong>{formatNumber(Number(v))}</strong>;
  const dailyColumns: Column<DailySummary>[] = [
    { key: "date", label: t("transactions.date"), mono: true,
      render: (v) =>
        String(v) === "TOTAL"
          ? <span className="font-bold text-blue-700">{t("reports.total")}</span>
          : <span>{formatDate(String(v))}</span> },
    { key: "phhFamilies", label: `PHH ${t("reports.familiesShort")}`, align: "right", mono: true },
    { key: "phhWheat", label: `PHH ${t("transactions.wheat")}`, align: "right", mono: true, render: num },
    { key: "phhRice", label: `PHH ${t("transactions.rice")}`, align: "right", mono: true, render: num },
    { key: "phhSugar", label: `PHH ${t("transactions.sugar")}`, align: "right", mono: true, render: num },
    { key: "phhJowar", label: `PHH ${t("transactions.jowar")}`, align: "right", mono: true, render: num },
    { key: "aayFamilies", label: `AAY ${t("reports.familiesShort")}`, align: "right", mono: true },
    { key: "aayWheat", label: `AAY ${t("transactions.wheat")}`, align: "right", mono: true, render: num },
    { key: "aayRice", label: `AAY ${t("transactions.rice")}`, align: "right", mono: true, render: num },
    { key: "aaySugar", label: `AAY ${t("transactions.sugar")}`, align: "right", mono: true, render: num },
    { key: "aaySaree", label: `AAY ${t("transactions.saree")}`, align: "right", mono: true },
    { key: "aayJowar", label: `AAY ${t("transactions.jowar")}`, align: "right", mono: true, render: num },
    { key: "totalWheat", label: `${t("reports.total")} ${t("transactions.wheat")}`, align: "right", mono: true, render: bold },
    { key: "totalRice", label: `${t("reports.total")} ${t("transactions.rice")}`, align: "right", mono: true, render: bold },
    { key: "totalSugar", label: `${t("reports.total")} ${t("transactions.sugar")}`, align: "right", mono: true, render: bold },
    { key: "totalJowar", label: `${t("reports.total")} ${t("transactions.jowar")}`, align: "right", mono: true, render: bold },
    { key: "totalAmount", label: `${t("reports.total")} ${t("transactions.amount")} (₹)`, align: "right", mono: true, render: bold },
    { key: "totalTransactions", label: t("reports.totalTxns"), align: "right", mono: true },
    { key: "totalFamilies", label: t("reports.familiesServed"), align: "right", mono: true,
      render: (v) => <strong className="text-emerald-700">{formatNumber(Number(v))}</strong> },
  ];

  // Which daily-summary columns to show and print. Date is always kept; the
  // choice is remembered per browser. Before any choice, a short default set
  // (totals per item) keeps the table readable; the scheme split is one click away.
  const shownKeys = dailyColumnKeys ?? DEFAULT_DAILY_COLUMNS;
  const visibleDailyColumns = dailyColumns.filter((c) => c.key === "date" || shownKeys.includes(String(c.key)));

  const hasActiveFilter = monthFilter !== "ALL" || !!fromDate || !!toDate;

  const schemeRows = enriched.filter((tx) => tx.scheme === schemeView);
  const schemeTotals = {
    families: countFamilies(schemeRows),
    wheat: schemeRows.reduce((s, r) => s + r.wheat, 0),
    rice: schemeRows.reduce((s, r) => s + r.rice, 0),
    sugar: schemeRows.reduce((s, r) => s + r.sugar, 0),
    saree: schemeRows.reduce((s, r) => s + r.saree, 0),
    jowar: schemeRows.reduce((s, r) => s + r.jowar, 0),
  };

  const reports = [
    { id: "daily", label: t("reports.dailySummary"), desc: t("reports.descDaily") },
    { id: "scheme", label: t("reports.schemeWise"), desc: t("reports.descScheme") },
    { id: "pending", label: t("reports.pendingList"), desc: t("reports.descPending") },
    { id: "goshwara", label: t("reports.goshwara"), desc: t("reports.descGoshwara") },
    { id: "machine", label: t("reports.machineDistribution"), desc: t("reports.descMachine") },
    { id: "monthlyDates", label: t("reports.monthlyDates"), desc: t("reports.descMonthlyDates") },
    { id: "multiTxn", label: t("reports.multiTxn"), desc: t("reports.descMultiTxn") },
    { id: "shopActivity", label: t("reports.shopActivity"), desc: t("reports.descShopActivity") },
  ];
  const current = reports.find((r) => r.id === reportType) ?? reports[0];

  if (allTransactions.length === 0) {
    return (
      <div className="p-6 space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{t("reports.title")}</h1>
        <EmptyState icon="📑" title={t("reports.noDataTitle")} description={t("reports.noDataDesc")} />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-5">
      {/* Header */}
      <div className="no-print">
        <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{t("reports.title")}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {scopeLabel} · {monthLabel} · {t("transactions.recordsOf", { shown: formatNumber(scopedTransactions.length), total: formatNumber(transactions.length) })}
        </p>
        <SchemeFilterNote className="mt-1" />
      </div>
      {/* On paper too: a report of some schemes only says which. */}
      {visibleSchemes.length > 0 && (
        <p className="hidden print:block text-xs text-center">{t("reports.printSchemes", { schemes: visibleSchemes.join(", ") })}</p>
      )}

      {/* Which report + period */}
      <div className="no-print card p-4 space-y-4">
        <div>
          <TabGroup tabs={reports} active={reportType} onChange={setReportType} />
          <p className="-mt-3 text-xs text-gray-500">{current.desc}</p>
        </div>
        {/* Monthly Dates and Shop Activity pick their own months; the period filter doesn't apply there. */}
        {reportType !== "monthlyDates" && reportType !== "shopActivity" && (
          <div className="flex flex-wrap items-end gap-4 border-t border-gray-100 pt-4">
            <div>
              <div className="mb-1 text-[11px] font-medium text-gray-500">{t("transactions.month")}</div>
              <MonthFilter value={monthFilter} onChange={setMonthFilter} options={monthOptions} allLabel={t("dashboard.allMonths")} />
            </div>
            <div>
              <div className="mb-1 text-[11px] font-medium text-gray-500">{t("transactions.dateRange")}</div>
              <DateRangeFilter from={fromDate} to={toDate} onFromChange={setFromDate} onToChange={setToDate} />
            </div>
            {hasActiveFilter && (
              <button
                onClick={() => { setMonthFilter("ALL"); setFromDate(""); setToDate(""); }}
                className="mb-2 text-xs font-medium text-blue-600 hover:underline"
              >
                {t("common.clearFilters")}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Daily Summary */}
      {reportType === "daily" && (
        <>
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-gray-500">{dailyColumnKeys === null ? t("reports.columnsHint") : ""}</span>
            <div className="flex gap-2">
              <ColumnPicker
                label={t("reports.columns")}
                options={dailyColumns.map((c) => ({ key: String(c.key), label: c.label, locked: c.key === "date" }))}
                selected={visibleDailyColumns.map((c) => String(c.key))}
                onChange={changeDailyColumns}
                selectAllLabel={t("reports.selectAllColumns")}
                clearLabel={t("reports.clearColumns")}
              />
              <button onClick={() => window.print()} className="btn-secondary">
                {t("reports.printReport")}
              </button>
            </div>
          </div>
          <div className="no-print">
            <DataTable<DailySummary>
              columns={visibleDailyColumns}
              data={dailyWithTotals}
              pageSize={50}
              searchable={false}
            />
          </div>

          {/* Print-only: full daily summary on a landscape page */}
          <style>{"@media print { @page { size: landscape; } }"}</style>
          <div className="hidden print:block">
            <h3 className="text-base font-bold text-center mb-1">{t("reports.dailySummary")}</h3>
            <p className="text-xs text-center mb-3">
              {scopeLabel} · {monthLabel}
            </p>
            <table className="w-full border-collapse monthly-dates-table">
              <thead>
                <tr>
                  {visibleDailyColumns.map((c) => (
                    <th key={String(c.key)} className={c.align === "right" ? "text-right" : "text-left"}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dailyWithTotals.map((row) => {
                  const isTotal = row.date === "TOTAL";
                  return (
                    <tr key={row.date} className={isTotal ? "font-bold" : ""}>
                      {visibleDailyColumns.map((c) => (
                        <td key={String(c.key)} className={`font-mono ${c.align === "right" ? "text-right" : ""}`}>
                          {c.key === "date"
                            ? isTotal ? t("reports.total") : formatDate(row.date)
                            : formatNumber(Number(row[c.key as keyof DailySummary]))}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Scheme-wise */}
      {reportType === "scheme" && (
        <>
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-0.5 p-0.5 rounded-lg bg-apple-fill">
            {(["PHH", "AAY"] as const).map((s) => (
              <button key={s} onClick={() => setSchemeView(s)}
                className={cn(
                  "px-4 py-1.5 rounded-md text-sm font-medium transition-all",
                  schemeView === s ? "bg-white text-apple-label shadow-sm" : "text-apple-secondary hover:text-apple-label"
                )}>
                {s} <span className="font-normal text-gray-400">· {s === "PHH" ? t("dashboard.priorityHousehold") : t("dashboard.antyodaya")}</span>
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button onClick={() => printSchemeReport(schemeView)} className="btn-secondary">
              {t("reports.printReport")} ({schemeView})
            </button>
            <button onClick={() => printSchemeReport("ALL")} className="btn-secondary">
              {t("reports.printReport")} (PHH + AAY)
            </button>
          </div>
        </div>

        <div className="no-print card grid grid-cols-3 sm:grid-cols-6 divide-x divide-gray-100">
          {[
            { label: t("transactions.families"), value: schemeTotals.families },
            { label: t("transactions.title"), value: schemeRows.length },
            { label: t("transactions.wheat"), value: schemeTotals.wheat },
            { label: t("transactions.rice"), value: schemeTotals.rice },
            { label: t("transactions.sugar"), value: schemeTotals.sugar },
            schemeView === "AAY" && schemeTotals.saree > 0
              ? { label: t("transactions.saree"), value: schemeTotals.saree }
              : { label: t("transactions.jowar"), value: schemeTotals.jowar },
          ].map((x) => (
            <div key={x.label} className="p-3 min-w-0">
              <div className="text-[11px] text-gray-500 truncate">{x.label}</div>
              <div className="text-lg font-semibold font-mono text-gray-900">{formatNumber(x.value)}</div>
            </div>
          ))}
        </div>

        <div className="no-print">
          <DataTable<SchemeRow>
            key={schemeView}
            columns={[
              { key: "date", label: t("transactions.date"), mono: true, render: (v) => formatDate(dateOnly(String(v))) },
              { key: "customer", label: t("transactions.customer"),
                render: (_v, row) => (
                  <div>
                    <div className="text-gray-900">{row.customerName || <span className="text-gray-400">—</span>}</div>
                    <div className="font-mono text-[11px] text-gray-400">{row.srcNo}</div>
                  </div>
                ) },
              { key: "availType", label: t("transactions.authType"), render: (v) => <Badge text={String(v)} /> },
              { key: "wheat", label: t("transactions.wheat"), align: "right", mono: true },
              { key: "rice", label: t("transactions.rice"), align: "right", mono: true },
              { key: "sugar", label: t("transactions.sugar"), align: "right", mono: true },
              // Only AAY families get a saree.
              ...(schemeView === "AAY"
                ? [{ key: "saree", label: t("transactions.saree"), align: "right" as const, mono: true }]
                : []),
              { key: "jowar", label: t("transactions.jowar"), align: "right", mono: true },
            ]}
            data={schemeRows}
            maxHeight={600}
            pageSize={30}
          />
        </div>

        {/* Print-only: full, unpaginated record lists for both schemes */}
        <div className="hidden print:block space-y-6">
          {(["PHH", "AAY"] as const).filter((scheme) => printScheme === "ALL" || printScheme === scheme).map((scheme) => {
            const rows = enriched
              .filter((tx) => tx.scheme === scheme)
              .sort((a, b) => dateOnly(a.date).localeCompare(dateOnly(b.date)) || a.srcNo.localeCompare(b.srcNo));
            const isAay = scheme === "AAY";
            const sum = (k: "wheat" | "rice" | "sugar" | "saree" | "jowar") => rows.reduce((s, r) => s + r[k], 0);
            return (
              <div key={scheme} className={isAay && printScheme === "ALL" ? "break-before-page" : ""}>
                <h3 className="text-base font-bold text-center mb-1">
                  {scheme} — {isAay ? t("dashboard.antyodaya") : t("dashboard.priorityHousehold")}
                </h3>
                <p className="text-xs text-center mb-3">
                  {scopeLabel} · {monthLabel} · {formatNumber(rows.length)} record(s)
                </p>
                <table className="w-full border-collapse monthly-dates-table">
                  <thead>
                    <tr>
                      <th className="text-left">{t("reports.srNo")}</th>
                      <th className="text-left">{t("transactions.date")}</th>
                      <th className="text-left">{t("transactions.srcNo")}</th>
                      <th className="text-left">{t("transactions.customerName")}</th>
                      <th className="text-left">{t("transactions.authType")}</th>
                      <th className="text-right">{t("transactions.wheat")}</th>
                      <th className="text-right">{t("transactions.rice")}</th>
                      <th className="text-right">{t("transactions.sugar")}</th>
                      {isAay && <th className="text-right">{t("transactions.saree")}</th>}
                      <th className="text-right">{t("transactions.jowar")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={`${r.srcNo}-${r.date}-${i}`}>
                        <td className="font-mono">{i + 1}</td>
                        <td className="font-mono">{formatDate(dateOnly(r.date))}</td>
                        <td className="font-mono">{r.srcNo}</td>
                        <td>{r.customerName || "—"}</td>
                        <td>{r.availType}</td>
                        <td className="text-right font-mono">{r.wheat}</td>
                        <td className="text-right font-mono">{r.rice}</td>
                        <td className="text-right font-mono">{r.sugar}</td>
                        {isAay && <td className="text-right font-mono">{r.saree}</td>}
                        <td className="text-right font-mono">{r.jowar}</td>
                      </tr>
                    ))}
                    <tr className="font-bold">
                      <td colSpan={5}>{t("reports.total")}</td>
                      <td className="text-right font-mono">{formatNumber(sum("wheat"))}</td>
                      <td className="text-right font-mono">{formatNumber(sum("rice"))}</td>
                      <td className="text-right font-mono">{formatNumber(sum("sugar"))}</td>
                      {isAay && <td className="text-right font-mono">{formatNumber(sum("saree"))}</td>}
                      <td className="text-right font-mono">{formatNumber(sum("jowar"))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
        </>
      )}

      {reportType === "pending" && (
        <PendingListTab
          customers={customers}
          scopedTransactions={scopedTransactions}
          transactions={transactions}
          monthLabel={monthLabel}
          readOnly={readOnly}
        />
      )}

      {reportType === "goshwara" && (
        <GoshwaraTab
          scopedTransactions={scopedTransactions}
          monthStockTransactions={monthStockTransactions}
          customers={allCustomers}
          monthFilter={monthFilter}
          monthLabel={monthLabel}
          scopeLabel={scopeLabel}
          readOnly={readOnly}
          aggregateMode={aggregateMode}
          viewFpsId={viewingDealer?.fpsId}
        />
      )}

      {reportType === "machine" && (
        <MachineDistributionTab
          monthFilter={monthFilter}
          monthLabel={monthLabel}
          scopeLabel={scopeLabel}
          readOnly={readOnly}
          aggregateMode={aggregateMode}
          viewFpsId={viewingDealer?.fpsId}
        />
      )}

      {reportType === "multiTxn" && (
        <MultiTransactionReport
          transactions={scopedTransactions}
          customers={allCustomers}
          scopeLabel={scopeLabel}
          periodLabel={monthFilter === "ALL" ? t("dashboard.allMonths") : monthLabel}
        />
      )}

      {reportType === "monthlyDates" && (
        <MonthlyDatesTab customers={customers} transactions={transactions} monthOptions={monthOptions} />
      )}

      {reportType === "shopActivity" && <ShopActivityTab aggregateMode={aggregateMode} />}
    </div>
  );
}
