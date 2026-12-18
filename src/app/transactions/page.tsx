"use client";

import { useState, useMemo, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { DataTable, Badge, DateRangeFilter, EmptyState, MonthFilter, type Column } from "@/components/ui";
import { newestFirst, searchRows } from "@/lib/tableSearch";
import { cn, periodLabel, formatNumber, formatDate, dateOnly, getDistinctMonths, getCurrentMonth, rationMonth } from "@/lib/utils";
import { exportRowsToPdf } from "@/lib/pdfExport";
import { useAutoLoadMonth } from "@/hooks/useAutoLoadMonth";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { Transaction } from "@/types";
import { ShopTag } from "@/components/otherShops/ShopDialog";
import { useOtherShops } from "@/store/useOtherShops";
import { shopLabel } from "@/lib/otherShops";
import { transactionsInSchemes } from "@/lib/schemes";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import SchemeFilterNote from "@/components/schemes/SchemeFilterNote";
import { itemLabel, itemLabelWithUnit, itemsIn, itemUnit, sumItems, txItems } from "@/lib/commodities";

/** `customer` is name + SRC No, so the table search finds a row by either. */
type TransactionRow = Transaction & { customerName?: string; dealerName?: string; customer?: string };

export default function TransactionsPage() {
  const { data: session } = useSession();
  const { transactions: allTransactions, customers, settings, viewingDealer } = useStore();
  // Only the families of the schemes picked in Profile.
  const { schemes: visibleSchemes } = useSchemePrefs();
  const transactions = useMemo(
    () => transactionsInSchemes(allTransactions, customers, visibleSchemes),
    [allTransactions, customers, visibleSchemes]
  );
  const { t } = useTranslation();
  const { byFps: shopsByFps, directory: shopDirectory } = useOtherShops();
  const showDealerColumn = session?.role === "admin" && !viewingDealer;
  useAutoLoadMonth(settings.month, settings.year);
  const [schemeFilter, setSchemeFilter] = useState<"ALL" | "PHH" | "AAY">("ALL");
  const [authFilter, setAuthFilter] = useState<string>("ALL");
  const [monthFilter, setMonthFilter] = useState<string>(getCurrentMonth());
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [search, setSearch] = useState("");

  const customerMap = useMemo(() => {
    const m: Record<string, string> = {};
    customers.forEach((c) => { m[c.srcNo] = c.name; });
    return m;
  }, [customers]);

  // Newest first, whatever order the months arrived from the server in.
  const enriched = useMemo(
    () =>
      newestFirst(transactions).map((t) => ({
        ...t,
        customerName: customerMap[t.srcNo] || t.customerName || "",
        customer: `${customerMap[t.srcNo] || t.customerName || ""} ${t.srcNo}`,
      })),
    [transactions, customerMap]
  );

  const monthOptions = useMemo(() => getDistinctMonths(allTransactions), [allTransactions]);

  const filtered = useMemo(() => {
    let result = enriched;
    if (schemeFilter !== "ALL") result = result.filter((t) => t.scheme === schemeFilter);
    if (authFilter !== "ALL") result = result.filter((t) => t.availType === authFilter);
    if (monthFilter !== "ALL") result = result.filter((t) => rationMonth(t) === monthFilter);
    if (fromDate) result = result.filter((t) => dateOnly(t.date) >= fromDate);
    if (toDate) result = result.filter((t) => dateOnly(t.date) <= toDate);
    return result;
  }, [enriched, schemeFilter, authFilter, monthFilter, fromDate, toDate]);

  // The table's columns; its search box looks in these, and so do the totals above it.
  const columns: Column<TransactionRow>[] = [
      ...(showDealerColumn
        ? [{ key: "dealerName" as const, label: t("transactions.dealer"),
            render: (v: unknown) => <span className="text-gray-700">{String(v || "—")}</span> }]
        : []),
      { key: "slNo", label: t("transactions.slNo"), align: "center", width: "50px",
        render: (v) => <span className="font-mono text-xs text-gray-400">{String(v)}</span> },
      { key: "date", label: t("transactions.date"),
        render: (v) => <span className="font-mono text-xs text-gray-700">{formatDate(dateOnly(String(v)))}</span> },
      { key: "customer", label: t("transactions.customer"),
        render: (_v, row) => (
          <div>
            <div className="text-gray-900">{row.customerName || <span className="text-gray-400">—</span>}</div>
            <div className="font-mono text-[11px] text-gray-400">{row.srcNo}</div>
          </div>
        ) },
      { key: "scheme", label: t("transactions.scheme"),
        render: (_v, row) => (
          <div className="flex items-center gap-1">
            <Badge text={row.scheme} />
            <Badge text={row.availType} />
          </div>
        ) },
      { key: "items", label: t("transactions.items"), sortable: false,
        render: (_v, row) => {
          const qty = txItems(row);
          const got = givenItems.filter((k) => (qty[k] || 0) !== 0);
          if (got.length === 0) return <span className="text-gray-300">—</span>;
          return (
            <span className="text-xs text-gray-600">
              {got.map((k, i) => (
                <span key={k}>
                  {i > 0 && <span className="text-gray-300"> · </span>}
                  {itemLabel(k, t)} <b className="font-mono text-gray-900">{formatNumber(qty[k])}</b>
                </span>
              ))}
            </span>
          );
        } },
      { key: "amount", label: `${t("transactions.amount")} (₹)`, align: "right", mono: true,
        render: (v) => <span>{Number(v) > 0 ? formatNumber(Number(v)) : "—"}</span> },
      { key: "portability", label: t("transactions.shop"),
        render: (v) =>
          v === "Self" || !v ? <span className="text-xs text-gray-400">{t("reports.ownShop")}</span> : (
            <ShopTag fps={String(v)} className="text-xs font-medium text-cyan-800" />
          ),
      },
  ];
  const shown = useMemo(
    () => searchRows(filtered, columns.map((c) => c.key as string), search),
    // The searched fields only change with the dealer column.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered, search, showDealerColumn]
  );


  // Only the items actually given out in the period get a tile, a place in
  // the "Items" column and a PDF column — whatever items the data holds.
  const itemTotals = useMemo(() => sumItems(shown), [shown]);
  const givenItems = useMemo(() => itemsIn(shown), [shown]);
  const amountTotal = useMemo(() => shown.reduce((s, t) => s + t.amount, 0), [shown]);

  const handleExportPdf = () => {
    exportRowsToPdf(
      "FPS Transactions Report",
      `FPS ${settings.fpsId} · ${formatNumber(shown.length)} record(s)` +
        (monthFilter !== "ALL" ? ` · ${monthOptions.find((m) => m.value === monthFilter)?.label}` : "") +
        (fromDate || toDate ? ` · ${fromDate || "…"} to ${toDate || "…"}` : "") +
        (search.trim() ? ` · "${search.trim()}"` : ""),
      [
        { header: "#", key: "slNo" },
        { header: "SRC No", key: "srcNo" },
        { header: "Customer Name", key: "customerName" },
        { header: "Scheme", key: "scheme" },
        { header: "Auth Type", key: "availType" },
        { header: "Date", key: "date" },
        ...givenItems.map((k) => ({ header: itemLabelWithUnit(k, t), key: `item:${k}` })),
        { header: "Amount", key: "amount" },
        { header: "Portability", key: "portability" },
      ],
      shown.map((t) => ({
        slNo: t.slNo,
        srcNo: t.srcNo,
        customerName: t.customerName || "",
        scheme: t.scheme,
        availType: t.availType,
        date: formatDate(dateOnly(t.date)),
        ...Object.fromEntries(givenItems.map((k) => [`item:${k}`, txItems(t)[k] || 0])),
        amount: t.amount,
        portability: t.portability && t.portability !== "Self" ? shopLabel(t.portability, shopsByFps, shopDirectory) : t.portability,
      })),
      `transactions-${settings.fpsId}-${new Date().toISOString().slice(0, 10)}.pdf`
    );
  };

  const families = useMemo(() => new Set(shown.map((tx) => tx.srcNo)).size, [shown]);
  const hasFilters = schemeFilter !== "ALL" || authFilter !== "ALL" || monthFilter !== "ALL" || Boolean(fromDate || toDate);
  const clearFilters = () => { setSchemeFilter("ALL"); setAuthFilter("ALL"); setMonthFilter("ALL"); setFromDate(""); setToDate(""); };


  if (allTransactions.length === 0) {
    return (
      <div className="p-6 space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{t("transactions.title")}</h1>
        <EmptyState
          icon="📋"
          title={t("transactions.noDataTitle")}
          description={t("transactions.noDataDesc")}
        />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-5">
      {/* Header */}
      <div className="flex justify-between items-start flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{t("transactions.title")}</h1>
          <p className="text-sm text-gray-500 mt-1">
            {periodLabel(monthFilter, t("transactions.allMonths"), fromDate, toDate)} ·{" "}
            {t("transactions.recordsOf", { shown: formatNumber(shown.length), total: formatNumber(transactions.length) })}
          </p>
          <SchemeFilterNote className="mt-1" />
        </div>
        <button onClick={handleExportPdf} disabled={shown.length === 0} className="btn-secondary">
          {t("common.exportPdf")}
        </button>
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-wrap items-end gap-4">
        <Field label={t("transactions.month")}>
          <MonthFilter value={monthFilter} onChange={setMonthFilter} options={monthOptions} allLabel={t("transactions.allMonths")} />
        </Field>
        <Field label={t("transactions.scheme")}>
          <div className="flex gap-0.5 p-0.5 rounded-lg bg-apple-fill">
            {(["ALL", "PHH", "AAY"] as const).map((s) => (
              <button key={s} onClick={() => setSchemeFilter(s)}
                className={cn(
                  "px-3 py-1.5 rounded-md text-xs font-medium transition-all",
                  schemeFilter === s ? "bg-white text-apple-label shadow-sm" : "text-apple-secondary hover:text-apple-label"
                )}>
                {s === "ALL" ? t("common.all") : s}
              </button>
            ))}
          </div>
        </Field>
        <Field label={t("transactions.authType")}>
          <select value={authFilter} onChange={(e) => setAuthFilter(e.target.value)} className="input-field w-36 text-xs">
            <option value="ALL">{t("transactions.allAuthTypes")}</option>
            <option value="Authenticated">Authenticated</option>
            <option value="OTP">OTP</option>
            <option value="IRIS">IRIS</option>
          </select>
        </Field>
        <Field label={t("transactions.dateRange")}>
          <DateRangeFilter from={fromDate} to={toDate} onFromChange={setFromDate} onToChange={setToDate} />
        </Field>
        {hasFilters && (
          <button onClick={clearFilters} className="mb-2 text-xs font-medium text-blue-600 hover:underline">
            {t("common.clearFilters")}
          </button>
        )}
      </div>

      {/* Summary */}
      <div className="card grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-none lg:grid-flow-col lg:auto-cols-fr divide-x divide-y lg:divide-y-0 divide-gray-100">
        <Tile label={t("transactions.title")} value={formatNumber(shown.length)} />
        <Tile label={t("transactions.families")} value={formatNumber(families)} />
        {givenItems.map((k) => (
          <Tile key={k} label={itemLabel(k, t)} value={formatNumber(itemTotals[k])} unit={itemUnit(k)} />
        ))}
        <Tile label={t("transactions.amount")} value={`₹${formatNumber(amountTotal)}`} />
      </div>

      {/* Table */}
      <DataTable<TransactionRow>
        columns={columns}
        data={shown}
        search={search}
        onSearchChange={setSearch}
        maxHeight={600}
        pageSize={30}
      />
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[11px] font-medium text-gray-500">{label}</div>
      {children}
    </div>
  );
}

function Tile({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="p-4 min-w-0">
      <div className="text-xs text-gray-500 truncate">{label}</div>
      <div className="mt-1 text-xl font-semibold font-mono text-gray-900 truncate">
        {value}{unit && <span className="ml-1 text-xs font-normal text-gray-400">{unit}</span>}
      </div>
    </div>
  );
}
