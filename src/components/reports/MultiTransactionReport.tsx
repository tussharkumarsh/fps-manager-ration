"use client";

import { Fragment, useMemo, useState } from "react";
import { Badge, MiniStat } from "@/components/ui";
import { ShopTag } from "@/components/otherShops/ShopDialog";
import { itemsOf, monthlyTransactionBreakdown, multiTransactionFamilies } from "@/lib/multiTransactions";
import { itemLabel as labelOf, txQty } from "@/lib/commodities";
import { cn, formatDate, formatMonth, formatNumber, dateOnly, groupBy, rationMonth } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { Customer, Transaction } from "@/types";
import { familySchemeOf, orderedSchemes } from "@/lib/schemes";

type ShopFilter = "ALL" | "OWN" | "OTHER";

/**
 * Families with more than one transaction in a ration month, with every
 * transaction's items — so the month's transaction count can be matched to
 * its family count. Over "All Months", repeats are counted within each month.
 * The admin's all-dealers view also names the dealer of each transaction.
 */
export function MultiTransactionReport({
  transactions, customers, scopeLabel, periodLabel, showDealer,
}: {
  /** In the admin's all-dealers view each carries its dealer (fpsId, dealerName). */
  transactions: (Transaction & { dealerName?: string })[];
  /** All Customer Master families, including disabled ones (for names). */
  customers: Customer[];
  scopeLabel: string;
  periodLabel: string;
  /** The admin's all-dealers view: a Dealer column says where each transaction was made. */
  showDealer: boolean;
}) {
  const { t } = useTranslation();
  // "ALL" or one family scheme (the card's own: PHH, AAY, NPH, …).
  const [scheme, setScheme] = useState<string>("ALL");
  const [shopFilter, setShopFilter] = useState<ShopFilter>("ALL");

  const itemLabel = (key: string) => labelOf(key, t);

  const nameOf = useMemo(() => new Map(customers.map((c) => [c.srcNo, c.name])), [customers]);
  const cardOf = useMemo(() => new Map(customers.map((c) => [c.srcNo, c])), [customers]);
  const schemeOfFamily = (srcNo: string, txScheme: string) => familySchemeOf(cardOf.get(srcNo), txScheme);

  const byMonth = useMemo(
    () => Array.from(groupBy(transactions, rationMonth).entries()).sort((a, b) => b[0].localeCompare(a[0])),
    [transactions]
  );

  const summary = useMemo(() => monthlyTransactionBreakdown(transactions), [transactions]);

  // Scheme buttons: the schemes of the families in this report.
  const familySchemes = useMemo(() => {
    const n: Record<string, number> = {};
    for (const [, list] of byMonth) {
      for (const fam of multiTransactionFamilies(list)) {
        const s = schemeOfFamily(fam.srcNo, fam.scheme);
        n[s] = (n[s] ?? 0) + 1;
      }
    }
    return orderedSchemes(n);
  }, [byMonth, cardOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const picked = scheme === "ALL" || familySchemes.includes(scheme) ? scheme : "ALL";

  const rows = useMemo(() => {
    const out: { month: string; fam: ReturnType<typeof multiTransactionFamilies>[number] }[] = [];
    for (const [month, list] of byMonth) {
      for (const fam of multiTransactionFamilies(list)) {
        if (picked !== "ALL" && schemeOfFamily(fam.srcNo, fam.scheme) !== picked) continue;
        if (shopFilter === "OWN" && fam.homeFps) continue;
        if (shopFilter === "OTHER" && !fam.homeFps) continue;
        out.push({ month, fam });
      }
    }
    return out;
  }, [byMonth, picked, shopFilter, cardOf]); // eslint-disable-line react-hooks/exhaustive-deps

  const showMonth = byMonth.length > 1;
  const qty = (n: number) => formatNumber(Math.round(n * 1000) / 1000);

  const tiles = [
    { label: t("otherShops.transactions"), value: summary.transactions, tone: "" },
    { label: summary.months > 1 ? t("dashboard.familyMonths") : t("otherShops.families"), value: summary.families, tone: "" },
    { label: t("reports.singleTxnFamilies"), value: summary.singleFamilies, tone: "text-emerald-700" },
    { label: t("reports.multiTxnFamilies"), value: summary.multiFamilies, tone: "text-amber-600" },
    { label: t("reports.extraTxns"), value: summary.extraTransactions, tone: "text-amber-600" },
  ];

  const pill = (active: boolean) =>
    cn("px-2.5 py-1 rounded-full text-[11px] font-medium border transition",
      active ? "bg-blue-600 text-white border-blue-600" : "border-gray-200 text-gray-500 hover:bg-gray-50");

  return (
    <div className="space-y-4">
      <div className="no-print card p-5">
        <h3 className="text-sm font-semibold">{t("reports.multiTxn")}</h3>
        <p className="text-xs text-gray-400 mt-0.5 mb-4">{t("reports.multiTxnSub")}</p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {tiles.map((x) => (
            <MiniStat key={x.label} label={x.label} value={x.value} tone={x.tone} />
          ))}
        </div>
        <p className="mt-3 text-xs text-gray-500 font-mono">
          {t("dashboard.txnEquation", {
            txns: formatNumber(summary.transactions),
            single: formatNumber(summary.singleFamilies),
            multi: formatNumber(summary.multiFamilies),
            multiTxns: formatNumber(summary.multiTransactions),
          })}
        </p>
        {summary.months > 1 && (
          <p className="mt-1 text-xs text-gray-500">
            {t("dashboard.familyMonthsNote", { months: summary.months, families: formatNumber(summary.distinctFamilies) })}
          </p>
        )}
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {["ALL", ...familySchemes].map((s) => (
            <button key={s} onClick={() => setScheme(s)} className={pill(picked === s)}>
              {s === "ALL" ? t("dashboard.all") : s}
            </button>
          ))}
          <span className="w-2" />
          {(["ALL", "OWN", "OTHER"] as const).map((s) => (
            <button key={s} onClick={() => setShopFilter(s)} className={pill(shopFilter === s)}>
              {s === "ALL" ? t("dashboard.all") : s === "OWN" ? t("reports.ownShop") : t("dashboard.otherShopFamilies")}
            </button>
          ))}
        </div>
        <button onClick={() => window.print()} className="btn-secondary">{t("reports.printReport")}</button>
      </div>

      <div className="card p-5 print:shadow-none print:p-0">
        <div className="hidden print:block text-center mb-3">
          <h3 className="text-base font-bold">{t("reports.multiTxn")}</h3>
          <p className="text-xs">{scopeLabel} · {periodLabel} · {t("dashboard.txnEquation", {
            txns: formatNumber(summary.transactions),
            single: formatNumber(summary.singleFamilies),
            multi: formatNumber(summary.multiFamilies),
            multiTxns: formatNumber(summary.multiTransactions),
          })}</p>
        </div>
        {rows.length === 0 ? (
          <div className="text-center text-xs text-gray-400 py-6">{t("reports.noMultiTxn")}</div>
        ) : (
          <div className="overflow-x-auto -mx-5 px-5 print:mx-0 print:px-0">
            <table className="w-full text-xs monthly-dates-table">
              <thead>
                <tr className="bg-gray-50 text-gray-500 border-b border-gray-200">
                  {showMonth && <th className="px-3 py-2 text-left font-semibold">{t("dashboard.month")}</th>}
                  <th className="px-3 py-2 text-left font-semibold">SRC No</th>
                  <th className="px-3 py-2 text-left font-semibold">{t("transactions.customerName")}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t("transactions.scheme")}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t("reports.shop")}</th>
                  {showDealer && <th className="px-3 py-2 text-left font-semibold">{t("customers.dealer")}</th>}
                  <th className="px-3 py-2 text-left font-semibold">{t("transactions.date")}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t("reports.items")}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t("reports.repeatedItems")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ month, fam }) => {
                  const span = fam.transactions.length;
                  return (
                    <Fragment key={`${month}-${fam.srcNo}`}>
                      {fam.transactions.map((tx, i) => (
                        <tr key={`${tx.fpsId ?? ""}:${tx.receiptNo}`} className={cn("align-top", i === span - 1 && "border-b border-gray-200")}>
                          {i === 0 && (
                            <>
                              {showMonth && <td rowSpan={span} className="px-3 py-2 whitespace-nowrap">{formatMonth(month)}</td>}
                              <td rowSpan={span} className="px-3 py-2 font-mono whitespace-nowrap">{fam.srcNo}</td>
                              <td rowSpan={span} className="px-3 py-2">
                                <div className="font-semibold text-gray-800">{nameOf.get(fam.srcNo) || tx.customerName || "—"}</div>
                                <div className="text-gray-400">{span} {t("reports.txnCount")}</div>
                              </td>
                              <td rowSpan={span} className="px-3 py-2"><Badge text={schemeOfFamily(fam.srcNo, fam.scheme)} /></td>
                              <td rowSpan={span} className="px-3 py-2">
                                {fam.homeFps
                                  ? <ShopTag fps={fam.homeFps} className="text-cyan-800" />
                                  : <span className="text-gray-500">{t("reports.ownShop")}</span>}
                              </td>
                            </>
                          )}
                          {showDealer && (
                            <td className="px-3 py-1.5 whitespace-nowrap text-gray-600">
                              {(tx as { dealerName?: string }).dealerName || tx.fpsId || "—"}
                            </td>
                          )}
                          <td className="px-3 py-1.5 font-mono whitespace-nowrap">
                            {formatDate(dateOnly(tx.date))} <span className="text-gray-400">{tx.date.slice(11, 16)}</span>
                          </td>
                          <td className="px-3 py-1.5">
                            {itemsOf(tx).length === 0 ? "—" : itemsOf(tx).map((f) => (
                              <span key={f} className={cn("inline-block mr-2 whitespace-nowrap",
                                fam.repeatedItems.includes(f) && "font-semibold text-amber-700")}>
                                {itemLabel(f)} {qty(txQty(tx, f))}
                              </span>
                            ))}
                          </td>
                          {i === 0 && (
                            <td rowSpan={span} className="px-3 py-2">
                              {fam.repeatedItems.length === 0
                                ? <span className="text-gray-400">—</span>
                                : fam.repeatedItems.map((f) => (
                                  <span key={f} className="inline-block mr-1 mb-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-medium">
                                    {itemLabel(f)} {qty(fam.totals[f] || 0)}
                                  </span>
                                ))}
                            </td>
                          )}
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
