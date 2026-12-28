"use client";

import { useMemo, useState } from "react";
import { DisableCustomerDialog } from "@/components/customers/CustomerDialogs";
import { usePatchCustomer } from "@/hooks/usePatchCustomer";
import { groupBy, lastDispatchedMonth } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { ShopTag } from "@/components/otherShops/ShopDialog";
import type { PastOtherShopFamily } from "@/lib/familySummary";
import type { Customer, Transaction } from "@/types";

/**
 * Reports → Pending List: the dealer's active customers who took nothing in
 * the period (the dashboard's "Not Taken"), and below them other shops' families who came before, with their last month of collection; a dealer can disable or
 * re-enable a card from here. The admin's all-dealers view also names each card's dealer.
 */
export function PendingListTab({
  customers, scopedTransactions, transactions, monthLabel, readOnly, showDealer, noCustomerList = false, pastOtherShop,
}: {
  /** The dealer's active customers (every dealer's, in the admin's all-dealers view). */
  customers: (Customer & { dealerName?: string; fpsId?: string })[];
  /** Transactions of the selected period. */
  scopedTransactions: Transaction[];
  /** Every loaded transaction (for "last dispatched"). */
  transactions: Transaction[];
  monthLabel: string;
  readOnly: boolean;
  /** The admin's all-dealers view: a Dealer column says whose card each is. */
  showDealer: boolean;
  /** No beneficiary file uploaded yet, so there is no list to check against. */
  noCustomerList?: boolean;
  /** Other shops' families that came before but not in the period: their own table, never in the count. */
  pastOtherShop: PastOtherShopFamily[];
}) {
  const { t } = useTranslation();
  const patchCustomer = usePatchCustomer();
  const [disableTarget, setDisableTarget] = useState<Customer | null>(null);

  const pendingCustomers = useMemo(() => {
    const collected = new Set(scopedTransactions.map((t) => t.srcNo));
    const bySrcNo = groupBy(transactions, (tx) => tx.srcNo);
    return customers
      .filter((c) => !collected.has(c.srcNo))
      .map((c) => ({ ...c, lastDispatched: lastDispatchedMonth(bySrcNo.get(c.srcNo) ?? []) }));
  }, [scopedTransactions, customers, transactions]);

  return (
    <div className="card p-5 print:p-0">
      <div className="no-print flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-3">
          {noCustomerList ? (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{t("dashboard.coverageNoList")}</p>
          ) : (
            <>
              <span className={`rounded-full px-3 py-1 font-mono text-sm font-semibold ${pendingCustomers.length > 0 ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>
                {pendingCustomers.length}
              </span>
              <p className="text-sm text-gray-700">
                {t("reports.pendingCount", { count: pendingCustomers.length, month: monthLabel })}
              </p>
            </>
          )}
        </div>
        <button onClick={() => window.print()} className="btn-secondary">
          {t("reports.printReport")}
        </button>
      </div>

      {/* Title for the printed page only; on screen the line above says it. */}
      <h3 className="hidden print:block text-base font-bold text-center mb-5">
        {t("reports.pendingList")} — {monthLabel}
      </h3>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="table-head">
              <th className="px-4 py-3 text-left font-semibold">{t("reports.srNo")}</th>
              {showDealer && <th className="px-4 py-3 text-left font-semibold">{t("customers.dealer")}</th>}
              <th className="px-4 py-3 text-left font-semibold">{t("transactions.srcNo")}</th>
              <th className="px-4 py-3 text-left font-semibold">{t("transactions.customerName")}</th>
              <th className="px-4 py-3 text-left font-semibold">{t("customers.mobile")}</th>
              <th className="px-4 py-3 text-left font-semibold">{t("customers.lastDispatched")}</th>
              {!readOnly && (
                <th className="no-print px-4 py-3 text-center font-semibold">{t("common.actions")}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {pendingCustomers.map((c, i) => (
              <tr key={`${c.fpsId ?? ""}:${c.srcNo}`} className={`border-b border-gray-100 ${i % 2 === 0 ? "bg-white" : "bg-gray-50"}`}>
                <td className="px-4 py-3 font-mono">{i + 1}</td>
                {showDealer && <td className="px-4 py-3 whitespace-nowrap text-gray-600">{c.dealerName || c.fpsId || "—"}</td>}
                <td className="px-4 py-3 font-mono">{c.srcNo}</td>
                <td className="px-4 py-3">{c.name}</td>
                <td className="px-4 py-3 font-mono text-gray-500">{c.mobile || "—"}</td>
                <td className="px-4 py-3 text-gray-500">{c.lastDispatched || "—"}</td>
                {!readOnly && (
                  <td className="no-print px-4 py-3 text-center">
                    {c.disabled ? (
                      <button
                        onClick={() => patchCustomer(c.srcNo, { disabled: false, disabledReason: "", disabledAt: "" })}
                        className="text-emerald-600 hover:text-emerald-800 text-xs font-medium"
                      >
                        {t("customers.enable")}
                      </button>
                    ) : (
                      <button
                        onClick={() => setDisableTarget(c)}
                        className="whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-medium text-gray-500 hover:bg-amber-50 hover:text-amber-700"
                      >
                        {t("customers.disable")}
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {pendingCustomers.length === 0 && (
              <tr>
                <td colSpan={5 + (readOnly ? 0 : 1) + (showDealer ? 1 : 0)} className="px-4 py-12 text-center text-gray-400">
                  {t("customers.noRecordsFound")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pastOtherShop.length > 0 && (
        <div className="mt-8">
          <h4 className="section-title">{t("dashboard.pastOtherShop")} ({pastOtherShop.length})</h4>
          <p className="mb-3 mt-0.5 text-xs text-gray-500">{t("dashboard.pastOtherShopSub")}</p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="table-head">
                  <th className="px-4 py-3">{t("reports.srNo")}</th>
                  <th className="px-4 py-3">{t("transactions.srcNo")}</th>
                  <th className="px-4 py-3">{t("transactions.customerName")}</th>
                  <th className="px-4 py-3">{t("transactions.shop")}</th>
                  <th className="px-4 py-3">{t("customers.mobile")}</th>
                  <th className="px-4 py-3">{t("customers.lastDispatched")}</th>
                </tr>
              </thead>
              <tbody>
                {pastOtherShop.map((f, i) => (
                  <tr key={f.srcNo} className="border-b border-gray-100">
                    <td className="px-4 py-3 font-mono">{i + 1}</td>
                    <td className="px-4 py-3 font-mono">{f.srcNo}</td>
                    <td className="px-4 py-3">{f.name || "—"}</td>
                    <td className="px-4 py-3 text-cyan-800"><ShopTag fps={f.homeFps} /></td>
                    <td className="px-4 py-3 font-mono text-gray-500">{f.mobile || "—"}</td>
                    <td className="px-4 py-3 text-gray-500">{f.lastMonth}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {disableTarget && (
        <div className="no-print">
          <DisableCustomerDialog customer={disableTarget} onClose={() => setDisableTarget(null)} />
        </div>
      )}
    </div>
  );
}
