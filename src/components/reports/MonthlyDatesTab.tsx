"use client";

import { useMemo, useState } from "react";
import { dateOnly, formatDate, getMonthName, rationMonth } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { Customer, Transaction } from "@/types";
import { orderedSchemes, schemeCounts, schemeOf } from "@/lib/schemes";

/**
 * Reports → Monthly Dates: one row per customer, one column per chosen
 * ration month, showing the date the customer collected in that month. The
 * admin's all-dealers view also names each card's dealer.
 */
export function MonthlyDatesTab({
  customers, transactions, monthOptions, showDealer, noCustomerList = false,
}: {
  /** The dealer's active customers (every dealer's, in the admin's all-dealers view). */
  customers: (Customer & { dealerName?: string; fpsId?: string })[];
  transactions: Transaction[];
  monthOptions: { value: string; label: string }[];
  /** The admin's all-dealers view: a Dealer column says whose card each is. */
  showDealer: boolean;
  /** No beneficiary file uploaded yet, so there are no cards to list. */
  noCustomerList?: boolean;
}) {
  const { t } = useTranslation();
  // "ALL" or one scheme from the cards (PHH, AAY, NPH, …).
  const [pivotScheme, setPivotScheme] = useState<string>("ALL");
  const schemeOptions = useMemo(
    () => orderedSchemes(Object.fromEntries(schemeCounts(customers).map((o) => [o.scheme, o.count]))),
    [customers]
  );
  const [pivotMonths, setPivotMonths] = useState<string[]>(["", "", ""]);
  const [pivotSort, setPivotSort] = useState<"asc" | "desc" | null>(null);

  const effectivePivotMonths = useMemo(() => {
    const filled = pivotMonths.filter(Boolean);
    if (filled.length > 0) return pivotMonths;
    return monthOptions.slice(0, 3).map((m) => m.value);
  }, [pivotMonths, monthOptions]);

  const pivotDatesByCustomer = useMemo(() => {
    const map: Record<string, Record<string, string>> = {};
    transactions.forEach((tx) => {
      const day = dateOnly(tx.date);
      const ym = rationMonth(tx);
      if (!map[tx.srcNo]) map[tx.srcNo] = {};
      map[tx.srcNo][ym] = day;
    });
    return map;
  }, [transactions]);

  const pivotRows = useMemo(() => {
    const rows = customers
      .filter((c) => pivotScheme === "ALL" || schemeOf(c) === pivotScheme)
      .map((c) => ({
        key: `${c.fpsId ?? ""}:${c.srcNo}`,
        dealer: c.dealerName || c.fpsId || "",
        srcNo: c.srcNo,
        name: c.name,
        mobile: c.mobile,
        memberCount: c.memberCount,
        dates: effectivePivotMonths.map((ym) => (ym ? pivotDatesByCustomer[c.srcNo]?.[ym] || "" : "")),
      }));
    if (pivotSort) {
      rows.sort((a, b) =>
        pivotSort === "asc" ? a.srcNo.localeCompare(b.srcNo) : b.srcNo.localeCompare(a.srcNo)
      );
    }
    return rows;
  }, [customers, pivotScheme, pivotDatesByCustomer, effectivePivotMonths, pivotSort]);

  return (
    <div className="card p-4 sm:p-6">
      <div className="no-print flex flex-wrap items-center gap-3 mb-4">
        <select
          value={pivotScheme}
          onChange={(e) => setPivotScheme(e.target.value)}
          className="input-field w-44 text-xs sm:w-36"
        >
          <option value="ALL">{t("reports.schemeAll")}</option>
          {schemeOptions.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        {[0, 1, 2].map((idx) => (
          <select
            key={idx}
            value={effectivePivotMonths[idx] || ""}
            onChange={(e) => {
              const next = [...effectivePivotMonths];
              next[idx] = e.target.value;
              setPivotMonths(next);
            }}
            className="input-field w-44 text-xs sm:w-36"
            aria-label={`${t("reports.selectMonth")} ${idx + 1}`}
          >
            <option value="">{t("reports.selectMonth")} {idx + 1}</option>
            {monthOptions.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        ))}

        <button onClick={() => window.print()} className="btn-secondary">
          {t("reports.printReport")}
        </button>
      </div>

      <h3 className="text-base font-bold text-center text-brand-700 mb-5">
        {t("reports.monthlyDates")} — {pivotScheme === "ALL" ? t("reports.schemeAll") : pivotScheme}
      </h3>

      {noCustomerList && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{t("dashboard.coverageNoList")}</p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm monthly-dates-table">
          <thead>
            <tr className="table-head">
              <th className="px-2 py-1.5 text-left font-semibold">{t("reports.srNo")}</th>
              {showDealer && <th className="px-2 py-1.5 text-left font-semibold">{t("customers.dealer")}</th>}
              <th
                className="px-2 py-1.5 text-left font-semibold cursor-pointer select-none"
                onClick={() =>
                  setPivotSort((prev) => (prev === "asc" ? "desc" : prev === "desc" ? null : "asc"))
                }
              >
                {t("reports.customerId")}
                <span className="ml-1 text-xs">
                  {pivotSort === "asc" ? "▲" : pivotSort === "desc" ? "▼" : "⇅"}
                </span>
              </th>
              <th className="px-2 py-1.5 text-left font-semibold">{t("reports.customerName")}</th>
              <th className="px-2 py-1.5 text-left font-semibold">{t("customers.mobile")}</th>
              <th className="px-2 py-1.5 text-right font-semibold">{t("reports.units")}</th>
              {effectivePivotMonths.map((ym, idx) => (
                <th key={idx} className="px-2 py-1.5 text-right font-semibold">
                  {ym ? `${getMonthName(parseInt(ym.split("-")[1], 10))} ${ym.split("-")[0]}` : "—"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pivotRows.map((row, i) => (
              <tr key={row.key} className={`border-b border-gray-100 ${i % 2 === 0 ? "bg-white" : "bg-gray-50"}`}>
                <td className="px-2 py-1 font-mono">{i + 1}</td>
                {showDealer && <td className="px-2 py-1 whitespace-nowrap text-gray-600">{row.dealer || "—"}</td>}
                <td className="px-2 py-1 font-mono">{row.srcNo}</td>
                <td className="px-2 py-1">{row.name}</td>
                <td className="px-2 py-1 font-mono text-gray-500">{row.mobile || "—"}</td>
                <td className="px-2 py-1 text-right font-mono">{row.memberCount ?? "—"}</td>
                {row.dates.map((d, idx) => (
                  <td key={idx} className="px-2 py-1 text-right font-mono">
                    {d ? formatDate(d) : "—"}
                  </td>
                ))}
              </tr>
            ))}
            {pivotRows.length === 0 && (
              <tr>
                <td colSpan={5 + (showDealer ? 1 : 0) + effectivePivotMonths.length} className="px-2 py-6 text-center text-gray-400">
                  {t("customers.noRecordsFound")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
