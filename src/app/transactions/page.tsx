"use client";

import { useState, useMemo, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { DataTable, Badge, DateRangeFilter, EmptyState, MonthFilter } from "@/components/ui";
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

  const customerMap = useMemo(() => {
    const m: Record<string, string> = {};
    customers.forEach((c) => { m[c.srcNo] = c.name; });
    return m;
  }, [customers]);

  const enriched = useMemo(
    () =>
      transactions.map((t) => ({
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

  const totals = useMemo(() => ({
    wheat: filtered.reduce((s, t) => s + t.wheat, 0),
    rice: filtered.reduce((s, t) => s + t.rice, 0),
    sugar: filtered.reduce((s, t) => s + t.sugar, 0),
    saree: filtered.reduce((s, t) => s + t.saree, 0),
    jowar: filtered.reduce((s, t) => s + t.jowar, 0),
    amount: filtered.reduce((s, t) => s + t.amount, 0),
  }), [filtered]);

  const handleExportPdf = () => {
    exportRowsToPdf(
      "FPS Transactions Report",
      `FPS ${settings.fpsId} · ${formatNumber(filtered.length)} record(s)` +
        (monthFilter !== "ALL" ? ` · ${monthOptions.find((m) => m.value === monthFilter)?.label}` : "") +
        (fromDate || toDate ? ` · ${fromDate || "…"} to ${toDate || "…"}` : ""),
      [
        { header: "#", key: "slNo" },
        { header: "SRC No", key: "srcNo" },
        { header: "Customer Name", key: "customerName" },
        { header: "Scheme", key: "scheme" },
        { header: "Auth Type", key: "availType" },
        { header: "Date", key: "date" },
        { header: "Wheat (Kg)", key: "wheat" },
        { header: "Rice (Kg)", key: "rice" },
        { header: "Sugar (Kg)", key: "sugar" },
        { header: "Saree", key: "saree" },
        { header: "Jowar (Kg)", key: "jowar" },
        { header: "Amount", key: "amount" },
        { header: "Portability", key: "portability" },
      ],
      filtered.map((t) => ({
        slNo: t.slNo,
        srcNo: t.srcNo,
        customerName: t.customerName || "",
        scheme: t.scheme,
        availType: t.availType,
        date: formatDate(dateOnly(t.date)),
        wheat: t.wheat,
        rice: t.rice,
        sugar: t.sugar,
        saree: t.saree,
        jowar: t.jowar,
        amount: t.amount,
        portability: t.portability && t.portability !== "Self" ? shopLabel(t.portability, shopsByFps, shopDirectory) : t.portability,
      })),
      `transactions-${settings.fpsId}-${new Date().toISOString().slice(0, 10)}.pdf`
    );
  };

  const families = useMemo(() => new Set(filtered.map((tx) => tx.srcNo)).size, [filtered]);
  const hasFilters = schemeFilter !== "ALL" || authFilter !== "ALL" || monthFilter !== "ALL" || Boolean(fromDate || toDate);
  const clearFilters = () => { setSchemeFilter("ALL"); setAuthFilter("ALL"); setMonthFilter("ALL"); setFromDate(""); setToDate(""); };

  // Only the items actually given out in the period get a tile and a place in the "Items" column.
  const items = [
    { key: "wheat", label: t("transactions.wheat"), unit: "Kg" },
    { key: "rice", label: t("transactions.rice"), unit: "Kg" },
    { key: "sugar", label: t("transactions.sugar"), unit: "Kg" },
    { key: "jowar", label: t("transactions.jowar"), unit: "Kg" },
    { key: "saree", label: t("transactions.saree"), unit: "Pkts" },
  ] as const;
  const givenItems = items.filter((it) => totals[it.key] > 0);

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
            {t("transactions.recordsOf", { shown: formatNumber(filtered.length), total: formatNumber(transactions.length) })}
          </p>
          <SchemeFilterNote className="mt-1" />
        </div>
        <button onClick={handleExportPdf} disabled={filtered.length === 0} className="btn-secondary">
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
        <Tile label={t("transactions.title")} value={formatNumber(filtered.length)} />
        <Tile label={t("transactions.families")} value={formatNumber(families)} />
        {givenItems.map((it) => (
          <Tile key={it.key} label={it.label} value={formatNumber(totals[it.key])} unit={it.unit} />
        ))}
        <Tile label={t("transactions.amount")} value={`₹${formatNumber(totals.amount)}`} />
      </div>

      {/* Table */}
      <DataTable<TransactionRow>
        columns={[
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
          { key: "wheat", label: t("transactions.items"),
            render: (_v, row) => {
              const got = givenItems.filter((it) => row[it.key] > 0);
              if (got.length === 0) return <span className="text-gray-300">—</span>;
              return (
                <span className="text-xs text-gray-600">
                  {got.map((it, k) => (
                    <span key={it.key}>
                      {k > 0 && <span className="text-gray-300"> · </span>}
                      {it.label} <b className="font-mono text-gray-900">{formatNumber(row[it.key])}</b>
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
        ]}
        data={filtered}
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
