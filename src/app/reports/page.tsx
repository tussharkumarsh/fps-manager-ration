"use client";

import { useState, useMemo, useEffect, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { DataTable, Badge, TabGroup, DateRangeFilter, EmptyState, ColumnPicker, MonthFilter, type Column } from "@/components/ui";
import { Segmented } from "@/components/ui/motion";
import { cn, calculateDailySummary, countFamilies, periodLabel, formatNumber, formatDate, dateOnly, getDistinctMonths, getCurrentMonth, activeCustomers, rationMonth } from "@/lib/utils";
import { useAutoLoadMonth } from "@/hooks/useAutoLoadMonth";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { DailySummary, Transaction } from "@/types";
import { allDealersCustomers, myCustomers, pastOtherShopFamilies } from "@/lib/familySummary";
import { MultiTransactionReport } from "@/components/reports/MultiTransactionReport";
import { PendingListTab } from "@/components/reports/PendingListTab";
import { GoshwaraTab } from "@/components/reports/GoshwaraTab";
import { DailyGoshwara } from "@/components/reports/DailyGoshwara";
import { MachineDistributionTab } from "@/components/reports/MachineDistributionTab";
import { MonthlyDatesTab } from "@/components/reports/MonthlyDatesTab";
import { ShopActivityTab } from "@/components/reports/ShopActivityTab";
import { inVisibleSchemes, transactionsInSchemes } from "@/lib/schemes";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import SchemeFilterNote from "@/components/schemes/SchemeFilterNote";
import { itemLabel, itemsIn, txItems } from "@/lib/commodities";

/** { shown, items }: the columns picked, and the items there were when picking. */
const DAILY_COLUMNS_STORAGE_KEY = "reports.dailyColumns.v3";
/** Saved before item columns were per data item ("totalWheat", …); carried over once. */
const DAILY_COLUMNS_STORAGE_KEY_V2 = "reports.dailyColumns.v2";
/** Saved before the Families column existed; read once and carried over with it switched on. */
const DAILY_COLUMNS_STORAGE_KEY_V1 = "reports.dailyColumns";
/** Daily Summary columns (besides each item's total) shown until the dealer picks their own. */
const DEFAULT_DAILY_COLUMNS = ["phhFamilies", "aayFamilies", "totalAmount", "totalTransactions", "totalFamilies"];
/** Item columns are "phh:<item>", "aay:<item>" and "total:<item>"; by default only the totals show. */
const ITEM_COLUMN = /^(phh|aay|total):(.+)$/;
const shownByDefault = (key: string) => DEFAULT_DAILY_COLUMNS.includes(key) || key.startsWith("total:");

interface DailyColumnChoice {
  shown: string[];
  /** Items that had columns when the choice was made: a later item's columns follow the default. */
  items: string[];
}

/** "totalWheat" / "phhSaree" (v1, v2) -> "total:wheat" / "phh:saree". */
function migrateDailyColumns(keys: string[]): DailyColumnChoice {
  const shown = keys.map((k) => {
    const m = k.match(/^(phh|aay|total)(Wheat|Rice|Sugar|Jowar|Saree)$/);
    return m ? `${m[1]}:${m[2].toLowerCase()}` : k;
  });
  return { shown, items: ["wheat", "rice", "sugar", "jowar", "saree"] };
}

/** A daily summary row flattened for the table: item figures under their column keys. */
type DailyRow = Omit<DailySummary, "phh" | "aay" | "total"> & Record<string, string | number>;

/** A scheme-wise row; `customer` is name + SRC No so the table search finds either; items under "item:<key>". */
type SchemeRow = Transaction & { customerName?: string; customer?: string } & Record<string, unknown>;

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
  const masterCards = useMemo(
    () =>
      aggregateMode
        ? allDealersCustomers(allCustomers, allTransactions)
        : myCustomers(allCustomers, allTransactions, viewingDealer?.fpsId ?? settings.fpsId),
    [aggregateMode, allCustomers, allTransactions, viewingDealer?.fpsId, settings.fpsId]
  );
  const customers = useMemo(
    () => activeCustomers(masterCards).filter((c) => inVisibleSchemes(c, visibleSchemes)),
    [masterCards, visibleSchemes]
  );
  // No beneficiary file uploaded yet: the card-list reports say so instead of
  // showing an empty list as if nobody were pending.
  const noCustomerList = masterCards.length === 0;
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

  // null = the default columns (before any choice is made).
  const [dailyColumnChoice, setDailyColumnChoice] = useState<DailyColumnChoice | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(DAILY_COLUMNS_STORAGE_KEY);
      if (stored) {
        setDailyColumnChoice(JSON.parse(stored));
      } else {
        const v2 = localStorage.getItem(DAILY_COLUMNS_STORAGE_KEY_V2);
        const v1 = localStorage.getItem(DAILY_COLUMNS_STORAGE_KEY_V1);
        if (v2) setDailyColumnChoice(migrateDailyColumns(JSON.parse(v2)));
        else if (v1) setDailyColumnChoice(migrateDailyColumns([...JSON.parse(v1), "totalFamilies"]));
      }
    } catch {
      // Storage unavailable or corrupt — fall back to the default columns.
    }
  }, []);

  const monthOptions = useMemo(() => getDistinctMonths(allTransactions), [allTransactions]);

  const scopedTransactions = useMemo(() => {
    let result = transactions;
    if (monthFilter !== "ALL") result = result.filter((t) => rationMonth(t) === monthFilter);
    if (fromDate) result = result.filter((t) => dateOnly(t.date) >= fromDate);
    if (toDate) result = result.filter((t) => dateOnly(t.date) <= toDate);
    return result;
  }, [transactions, monthFilter, fromDate, toDate]);
  // Other shops' families that came before but not in the period (Pending List).
  const pastOtherShop = useMemo(
    () => (aggregateMode ? [] : pastOtherShopFamilies(
      scopedTransactions, transactions, masterCards, allCustomers, toDate || (monthFilter === "ALL" ? "" : monthFilter)
    )),
    [aggregateMode, scopedTransactions, transactions, masterCards, allCustomers, toDate, monthFilter]
  );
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
  // The items given out in the period: each gets PHH, AAY and Total columns.
  const dailyItems = useMemo(() => itemsIn(scopedTransactions), [scopedTransactions]);

  const dailyWithTotals = useMemo((): DailyRow[] => {
    const flat = (d: DailySummary): DailyRow => {
      const { phh, aay, total, ...rest } = d;
      const row: DailyRow = { ...rest };
      for (const k of dailyItems) {
        row[`phh:${k}`] = phh[k] || 0;
        row[`aay:${k}`] = aay[k] || 0;
        row[`total:${k}`] = total[k] || 0;
      }
      return row;
    };
    const rows = dailySummary.map(flat);
    const totals: DailyRow = {
      date: "TOTAL",
      // Families are distinct over the whole period: one served on two days counts once.
      phhFamilies: countFamilies(scopedTransactions.filter((t) => t.scheme === "PHH")),
      aayFamilies: countFamilies(scopedTransactions.filter((t) => t.scheme === "AAY")),
      totalAmount: dailySummary.reduce((s, r) => s + r.totalAmount, 0),
      totalTransactions: dailySummary.reduce((s, r) => s + r.totalTransactions, 0),
      totalFamilies: countFamilies(scopedTransactions),
    };
    for (const k of dailyItems) {
      for (const scheme of ["phh", "aay", "total"]) {
        totals[`${scheme}:${k}`] = rows.reduce((s, r) => s + Number(r[`${scheme}:${k}`] || 0), 0);
      }
    }
    return [...rows, totals];
  }, [dailySummary, dailyItems, scopedTransactions]);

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
  const itemColumns = (scheme: "phh" | "aay" | "total", prefix: string, render: (v: unknown) => ReactNode): Column<DailyRow>[] =>
    dailyItems.map((k) => ({ key: `${scheme}:${k}`, label: `${prefix} ${itemLabel(k, t)}`, align: "right" as const, mono: true, render }));
  const dailyColumns: Column<DailyRow>[] = [
    { key: "date", label: t("transactions.date"), mono: true,
      render: (v) =>
        String(v) === "TOTAL"
          ? <span className="font-bold text-blue-700">{t("reports.total")}</span>
          : <span>{formatDate(String(v))}</span> },
    { key: "phhFamilies", label: `PHH ${t("reports.familiesShort")}`, align: "right", mono: true },
    ...itemColumns("phh", "PHH", num),
    { key: "aayFamilies", label: `AAY ${t("reports.familiesShort")}`, align: "right", mono: true },
    ...itemColumns("aay", "AAY", num),
    ...itemColumns("total", t("reports.total"), bold),
    { key: "totalAmount", label: `${t("reports.total")} ${t("transactions.amount")} (₹)`, align: "right", mono: true, render: bold },
    { key: "totalTransactions", label: t("reports.totalTxns"), align: "right", mono: true },
    { key: "totalFamilies", label: t("reports.familiesServed"), align: "right", mono: true,
      render: (v) => <strong className="text-emerald-700">{formatNumber(Number(v))}</strong> },
  ];

  // Which daily-summary columns to show and print. Date is always kept; the
  // choice is remembered per browser. Before any choice, a short default set
  // (totals per item) keeps the table readable; the scheme split is one click away.
  // An item that wasn't there when the choice was made follows the default,
  // so a new commodity's total shows up by itself.
  const isDailyColumnShown = (key: string) => {
    if (key === "date") return true;
    if (!dailyColumnChoice) return shownByDefault(key);
    const item = key.match(ITEM_COLUMN)?.[2];
    if (item && !dailyColumnChoice.items.includes(item)) return shownByDefault(key);
    return dailyColumnChoice.shown.includes(key);
  };
  const visibleDailyColumns = dailyColumns.filter((c) => isDailyColumnShown(String(c.key)));

  const changeDailyColumns = (keys: string[]) => {
    const choice: DailyColumnChoice = {
      shown: keys,
      items: Array.from(new Set([...(dailyColumnChoice?.items ?? []), ...dailyItems])),
    };
    setDailyColumnChoice(choice);
    try {
      localStorage.setItem(DAILY_COLUMNS_STORAGE_KEY, JSON.stringify(choice));
    } catch {
      // Non-fatal — the choice just won't be remembered.
    }
  };

  const hasActiveFilter = monthFilter !== "ALL" || !!fromDate || !!toDate;

  // Scheme-wise: the items this scheme's families were given in the period.
  const schemeRows: SchemeRow[] = enriched
    .filter((tx) => tx.scheme === schemeView)
    .map((tx) => ({ ...tx, ...Object.fromEntries(Object.entries(txItems(tx)).map(([k, q]) => [`item:${k}`, q])) }));
  const schemeItems = itemsIn(schemeRows);
  const schemeFamilies = countFamilies(schemeRows);
  const schemeItemTotal = (rows: Transaction[], k: string) => rows.reduce((s, r) => s + (txItems(r)[k] || 0), 0);

  const reports = [
    { id: "daily", label: t("reports.dailySummary"), desc: t("reports.descDaily") },
    { id: "scheme", label: t("reports.schemeWise"), desc: t("reports.descScheme") },
    { id: "pending", label: t("reports.pendingList"), desc: t("reports.descPending") },
    { id: "goshwara", label: t("reports.goshwara"), desc: t("reports.descGoshwara") },
    { id: "dailyGoshwara", label: t("reports.dailyGoshwaraTab"), desc: t("reports.descDailyGoshwara") },
    { id: "machine", label: t("reports.machineDistribution"), desc: t("reports.descMachine") },
    { id: "monthlyDates", label: t("reports.monthlyDates"), desc: t("reports.descMonthlyDates") },
    { id: "multiTxn", label: t("reports.multiTxn"), desc: t("reports.descMultiTxn") },
    { id: "shopActivity", label: t("reports.shopActivity"), desc: t("reports.descShopActivity") },
  ];
  const current = reports.find((r) => r.id === reportType) ?? reports[0];

  if (allTransactions.length === 0) {
    return (
      <div className="p-4 sm:p-6 space-y-4">
        <h1 className="page-title">{t("reports.title")}</h1>
        <EmptyState icon="reports" title={t("reports.noDataTitle")} description={t("reports.noDataDesc")} />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="no-print">
        <h1 className="page-title">{t("reports.title")}</h1>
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
          <TabGroup label={t("reports.title")} tabs={reports} active={reportType} onChange={setReportType} />
          <p className="-mt-3 text-xs text-gray-500">{current.desc}</p>
        </div>
        {/* Monthly Dates and Shop Activity pick their own months; the period filter doesn't apply there. */}
        {reportType !== "monthlyDates" && reportType !== "shopActivity" && (
          <div className="flex flex-wrap items-end gap-4 border-t border-gray-100 pt-4">
            <div>
              <div className="mb-1 text-xs font-medium text-gray-500">{t("transactions.month")}</div>
              <MonthFilter value={monthFilter} onChange={setMonthFilter} options={monthOptions} allLabel={t("dashboard.allMonths")} />
            </div>
            {/* The stock register always runs over the whole month. */}
            {reportType !== "dailyGoshwara" && (
              <div className="max-w-full">
                <div className="mb-1 text-xs font-medium text-gray-500">{t("transactions.dateRange")}</div>
                <DateRangeFilter from={fromDate} to={toDate} onFromChange={setFromDate} onToChange={setToDate} />
              </div>
            )}
            {hasActiveFilter && (
              <button
                onClick={() => { setMonthFilter("ALL"); setFromDate(""); setToDate(""); }}
                className="mb-2 text-link"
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
            <span className="text-xs text-gray-500">{dailyColumnChoice === null ? t("reports.columnsHint") : ""}</span>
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
            <DataTable<DailyRow>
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
                            : formatNumber(Number(row[String(c.key)] ?? 0))}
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
          <Segmented value={schemeView} onChange={setSchemeView}
            options={(["PHH", "AAY"] as const).map((s) => ({
              value: s,
              label: <>{s} <span className="font-normal">· {s === "PHH" ? t("dashboard.priorityHousehold") : t("dashboard.antyodaya")}</span></>,
            }))} />
          <div className="flex gap-2">
            <button onClick={() => printSchemeReport(schemeView)} className="btn-secondary">
              {t("reports.printReport")} ({schemeView})
            </button>
            <button onClick={() => printSchemeReport("ALL")} className="btn-secondary">
              {t("reports.printReport")} (PHH + AAY)
            </button>
          </div>
        </div>

        <div className="no-print card grid grid-cols-3 overflow-hidden sm:grid-flow-col sm:grid-cols-none sm:auto-cols-fr">
          {[
            { label: t("transactions.families"), value: schemeFamilies },
            { label: t("transactions.title"), value: schemeRows.length },
            ...schemeItems.map((k) => ({ label: itemLabel(k, t), value: schemeItemTotal(schemeRows, k) })),
          ].map((x) => (
            <div key={x.label} className="-ml-px -mt-px min-w-0 border-l border-t border-gray-100 p-3">
              <div className="text-xs text-gray-500 truncate">{x.label}</div>
              <div className="text-lg font-semibold font-mono text-gray-900">{formatNumber(x.value)}</div>
            </div>
          ))}
        </div>

        <div className="no-print">
          <DataTable<SchemeRow>
            key={schemeView}
            columns={[
              { key: "date", label: t("transactions.date"), mono: true, render: (v) => formatDate(dateOnly(String(v))) },
              // All-dealers view: name each transaction's dealer.
              ...(aggregateMode ? [{ key: "dealer", label: t("customers.dealer"),
                render: (_v: unknown, row: SchemeRow) => (row.dealerName as string | undefined) || row.fpsId || "—" }] : []),
              { key: "customer", label: t("transactions.customer"),
                render: (_v, row) => (
                  <div>
                    <div className="text-gray-900">{row.customerName || <span className="text-gray-400">—</span>}</div>
                    <div className="font-mono text-xs text-gray-400">{row.srcNo}</div>
                  </div>
                ) },
              { key: "availType", label: t("transactions.authType"), render: (v) => <Badge text={String(v)} /> },
              // One column per item the scheme was given (e.g. saree only shows when there is any).
              ...schemeItems.map((k) => ({
                key: `item:${k}`, label: itemLabel(k, t), align: "right" as const, mono: true,
                render: (v: unknown) => formatNumber(Number(v) || 0),
              })),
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
            const printItems = itemsIn(rows);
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
                      {aggregateMode && <th className="text-left">{t("customers.dealer")}</th>}
                      <th className="text-left">{t("transactions.srcNo")}</th>
                      <th className="text-left">{t("transactions.customerName")}</th>
                      <th className="text-left">{t("transactions.authType")}</th>
                      {printItems.map((k) => <th key={k} className="text-right">{itemLabel(k, t)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={`${r.fpsId}-${r.srcNo}-${r.date}-${i}`}>
                        <td className="font-mono">{i + 1}</td>
                        <td className="font-mono">{formatDate(dateOnly(r.date))}</td>
                        {aggregateMode && <td>{(r as { dealerName?: string }).dealerName || r.fpsId || "—"}</td>}
                        <td className="font-mono">{r.srcNo}</td>
                        <td>{r.customerName || "—"}</td>
                        <td>{r.availType}</td>
                        {printItems.map((k) => <td key={k} className="text-right font-mono">{txItems(r)[k] || 0}</td>)}
                      </tr>
                    ))}
                    <tr className="font-bold">
                      <td colSpan={aggregateMode ? 6 : 5}>{t("reports.total")}</td>
                      {printItems.map((k) => <td key={k} className="text-right font-mono">{formatNumber(schemeItemTotal(rows, k))}</td>)}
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
          showDealer={aggregateMode}
          noCustomerList={noCustomerList}
          pastOtherShop={pastOtherShop}
        />
      )}

      {reportType === "goshwara" && (
        <GoshwaraTab
          scopedTransactions={scopedTransactions}
          monthFilter={monthFilter}
          monthLabel={monthLabel}
          scopeLabel={scopeLabel}
          readOnly={readOnly}
          aggregateMode={aggregateMode}
          viewFpsId={viewingDealer?.fpsId}
        />
      )}

      {/* Day-wise stock register: a whole month, every scheme. */}
      {reportType === "dailyGoshwara" && (
        <>
          <style>{"@media print { @page { size: landscape; } }"}</style>
          <DailyGoshwara
            transactions={monthStockTransactions}
            customers={allCustomers}
            monthFilter={monthFilter}
            monthLabel={monthLabel}
            scopeLabel={scopeLabel}
            aggregateMode={aggregateMode}
            readOnly={readOnly}
            viewFpsId={viewingDealer?.fpsId}
            printHidden={false}
            onPrint={() => window.print()}
          />
        </>
      )}

      {reportType === "machine" && (
        <MachineDistributionTab
          monthTransactions={monthStockTransactions}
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
          showDealer={aggregateMode}
        />
      )}

      {reportType === "monthlyDates" && (
        <MonthlyDatesTab customers={customers} transactions={transactions} monthOptions={monthOptions} showDealer={aggregateMode} noCustomerList={noCustomerList} />
      )}

      {reportType === "shopActivity" && <ShopActivityTab aggregateMode={aggregateMode} readOnly={readOnly} />}
    </div>
  );
}
