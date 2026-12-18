"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { withView } from "@/lib/viewParam";
import { formatDate, formatNumber } from "@/lib/utils";
import { distributedFromTransactions, machineItems, machineMonth, type MachineItemKey } from "@/lib/machineDistribution";
import { itemKey, itemLabel, itemsIn } from "@/lib/commodities";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { GovStockRegisterEntry, MachineDistribution, MachineDistributionEntries, Transaction } from "@/types";

type NumberField = "opening" | "allotted" | "distributed";
type Field = NumberField | "permitNo" | "permitDate";
type Draft = Record<MachineItemKey, Record<Field, string>>;

const blankRow = (): Record<Field, string> => ({ opening: "", allotted: "", permitNo: "", permitDate: "", distributed: "" });

const toDraft = (entries: MachineDistributionEntries | undefined, items: MachineItemKey[]): Draft =>
  Object.fromEntries(items.map((key) => {
    const e = entries?.[key];
    return [key, {
      opening: e?.opening === null || e?.opening === undefined ? "" : String(e.opening),
      allotted: e ? String(e.allotted) : "",
      permitNo: e?.permitNo ?? "",
      permitDate: e?.permitDate ?? "",
      distributed: e ? String(e.distributed) : "",
    }];
  })) as Draft;

const toEntries = (draft: Draft, items: MachineItemKey[]): MachineDistributionEntries =>
  Object.fromEntries(items.map((key) => {
    const d = draft[key] ?? blankRow();
    return [key, {
      opening: d.opening.trim() === "" ? null : Number(d.opening) || 0,
      allotted: Number(d.allotted) || 0,
      permitNo: d.permitNo.trim(),
      permitDate: d.permitDate,
      distributed: Number(d.distributed) || 0,
    }];
  }));

/** "2026-11-03" -> "03-11-2026"; blank stays a dash. */
const permitDateLabel = (iso: string) => (iso ? iso.split("-").reverse().join("-") : "—");

/**
 * Reports → Machine Distribution: a hand-entered monthly summary per item
 * (allotted by govt, distributed to customers), saved per FPS per month.
 * Openings and closings are worked out: each month opens with the previous
 * saved month's closing, so the dealer only enters an opening the first time.
 * Its rows are the items in the month's data (distributed, or in the
 * government register), never a fixed list.
 */
export function MachineDistributionTab({
  monthTransactions, monthFilter, monthLabel, scopeLabel, readOnly, aggregateMode, viewFpsId,
}: {
  /** The whole month's transactions, every scheme: the items distributed. */
  monthTransactions: Transaction[];
  /** "YYYY-MM" or "ALL". */
  monthFilter: string;
  monthLabel: string;
  scopeLabel: string;
  readOnly: boolean;
  aggregateMode: boolean;
  viewFpsId?: string;
}) {
  const { t } = useTranslation();
  const enabled = monthFilter !== "ALL" && !aggregateMode;
  const [year, monthPadded] = monthFilter.split("-");
  const month = String(Number(monthPadded || 0));

  const [records, setRecords] = useState<MachineDistribution[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  const [registerItems, setRegisterItems] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => {
    if (aggregateMode) return;
    let cancelled = false;
    setLoaded(false);
    apiFetch(withView("/api/machine-distribution", viewFpsId))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (!cancelled) { setRecords(data?.records ?? []); setLoaded(true); } })
      .catch(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [aggregateMode, viewFpsId]);

  // Items the government register shows allotted, received or issued that month
  // (an item only holding old stock gets no row).
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setRegisterItems([]);
    apiFetch(withView(`/api/inventory/gov-stock?year=${year}&month=${month}`, viewFpsId))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { entries?: GovStockRegisterEntry[] } | null) => {
        if (cancelled) return;
        const withStock = (data?.entries ?? []).filter(
          (e) => e.alloted || e.receivedRegular || e.receivedExtra || e.receivedMoved || e.issued
        );
        setRegisterItems(withStock.map((e) => itemKey(e.commodity, e.unit)));
      })
      .catch(() => { /* Non-fatal: the rows then come from the transactions and saved months. */ });
    return () => { cancelled = true; };
  }, [enabled, year, month, viewFpsId]);

  const saved = records.find((r) => r.year === year && Number(r.month) === Number(month));

  const items = useMemo(
    () => machineItems(records, year, month, [...itemsIn(monthTransactions), ...registerItems]),
    [records, year, month, monthTransactions, registerItems]
  );

  // A saved month opens read-only; an empty one opens ready to fill.
  useEffect(() => {
    setEditing(!saved && !readOnly);
  }, [saved, readOnly]);

  // The form holds a row for every item shown; typed values survive new items arriving.
  useEffect(() => {
    setDraft((prev) => {
      const fresh = toDraft(saved?.entries, items);
      if (!editing) return fresh;
      for (const key of items) if (prev[key]) fresh[key] = prev[key];
      return fresh;
    });
  }, [saved, items, editing]);

  // A "Saved" note belongs to the month it was saved for.
  useEffect(() => setStatus("idle"), [monthFilter, viewFpsId]);

  const rows = useMemo(
    () => (enabled ? machineMonth(records, year, month, items, editing ? toEntries(draft, items) : undefined) : []),
    [enabled, records, year, month, items, editing, draft]
  );

  // What the transactions say was handed out, offered while editing.
  const fromTxns = useMemo(() => distributedFromTransactions(monthTransactions, items), [monthTransactions, items]);
  const fillDistributed = () => {
    setStatus("idle");
    setDraft((prev) => Object.fromEntries(items.map((key) => [
      key, { ...(prev[key] ?? blankRow()), distributed: String(fromTxns[key] ?? 0) },
    ])) as Draft);
  };

  const previousMonth = useMemo(() => {
    const target = Number(year) * 12 + Number(month);
    return records.filter((r) => Number(r.year) * 12 + Number(r.month) < target).at(-1);
  }, [records, year, month]);

  const setValue = (item: MachineItemKey, field: Field, value: string) => {
    setStatus("idle");
    setDraft((prev) => ({ ...prev, [item]: { ...(prev[item] ?? blankRow()), [field]: value } }));
  };

  const save = async () => {
    setStatus("saving");
    try {
      const res = await apiFetch("/api/machine-distribution", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year, month, entries: toEntries(draft, items) }),
      });
      if (!res.ok) throw new Error();
      const { record } = (await res.json()) as { record: MachineDistribution };
      setRecords((prev) => [...prev.filter((r) => !(r.year === record.year && Number(r.month) === Number(record.month))), record]
        .sort((a, b) => Number(a.year) * 12 + Number(a.month) - (Number(b.year) * 12 + Number(b.month))));
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  };

  const cancel = () => {
    setDraft(toDraft(saved?.entries, items));
    setEditing(false);
    setStatus("idle");
  };

  const input = (item: MachineItemKey, field: NumberField, label: string) => (
    <input
      type="number"
      min={0}
      step="any"
      inputMode="decimal"
      value={draft[item]?.[field] ?? ""}
      onChange={(e) => setValue(item, field, e.target.value)}
      placeholder="0"
      aria-label={label}
      className="input-field w-28 ml-auto text-right font-mono py-1"
    />
  );

  const textInput = (item: MachineItemKey, field: "permitNo" | "permitDate", label: string) => (
    <input
      type={field === "permitDate" ? "date" : "text"}
      maxLength={field === "permitNo" ? 50 : undefined}
      value={draft[item]?.[field] ?? ""}
      onChange={(e) => setValue(item, field, e.target.value)}
      aria-label={label}
      className={`input-field ${field === "permitDate" ? "w-36" : "w-32"} py-1`}
    />
  );

  return (
    <div className="card p-6">
      <style>{"@media print { @page { size: portrait; } }"}</style>
      <h3 className="text-base font-bold text-center text-brand-700 mb-1">
        {t("reports.machineDistribution")} ({monthLabel})
      </h3>
      <p className="text-xs text-center text-gray-500 mb-5">
        {scopeLabel}
        {saved?.updatedAt && <span className="no-print"> · {t("reports.lastSaved")}: {formatDate(saved.updatedAt)}</span>}
      </p>

      {!enabled ? (
        <p className="text-sm text-center text-gray-500 py-8">
          {aggregateMode ? t("reports.machineAdminHint") : t("reports.machineSelectMonth")}
        </p>
      ) : !loaded ? (
        <p className="text-sm text-center text-gray-500 py-8">{t("common.loading")}</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="table-head">
                  <th className="px-4 py-3 text-left font-semibold">{t("inventory.item")}</th>
                  <th className="px-4 py-3 text-left font-semibold">{t("inventory.unit")}</th>
                  <th className="px-4 py-3 text-right font-semibold">{t("reports.machineOpening")}</th>
                  <th className="px-4 py-3 text-right font-semibold">{t("reports.machineAllotted")}</th>
                  <th className="px-4 py-3 text-left font-semibold">{t("reports.permitNo")}</th>
                  <th className="px-4 py-3 text-left font-semibold">{t("reports.permitDate")}</th>
                  <th className="px-4 py-3 text-right font-semibold">{t("reports.machineDistributed")}</th>
                  <th className="px-4 py-3 text-right font-semibold">{t("reports.machineClosing")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-gray-400">{t("reports.noItemsThisMonth")}</td>
                  </tr>
                )}
                {rows.map((row, i) => {
                  const name = itemLabel(row.item, t);
                  const cell = `px-4 ${editing ? "py-2" : "py-3"} text-right font-mono`;
                  return (
                    <tr key={row.item} className={`border-b border-gray-100 ${i % 2 === 0 ? "bg-white" : "bg-gray-50"}`}>
                      <td className="px-4 py-3 font-medium">{name}</td>
                      <td className="px-4 py-3 text-gray-500">{row.unit}</td>
                      <td className={cell}>
                        {editing && !row.openingCarried
                          ? input(row.item, "opening", `${name} ${t("reports.machineOpening")}`)
                          : formatNumber(row.opening)}
                      </td>
                      <td className={cell}>
                        {editing ? input(row.item, "allotted", `${name} ${t("reports.machineAllotted")}`) : formatNumber(row.allotted)}
                      </td>
                      <td className={`px-4 ${editing ? "py-2" : "py-3"} whitespace-nowrap`}>
                        {editing ? textInput(row.item, "permitNo", `${name} ${t("reports.permitNo")}`) : row.permitNo || "—"}
                      </td>
                      <td className={`px-4 ${editing ? "py-2" : "py-3"} whitespace-nowrap`}>
                        {editing ? textInput(row.item, "permitDate", `${name} ${t("reports.permitDate")}`) : permitDateLabel(row.permitDate)}
                      </td>
                      <td className={cell}>
                        {editing ? (
                          <>
                            {input(row.item, "distributed", `${name} ${t("reports.machineDistributed")}`)}
                            <div className="mt-1 text-[11px] text-gray-400 font-sans">
                              {t("reports.machineFromTxns", { qty: formatNumber(fromTxns[row.item] ?? 0) })}
                            </div>
                          </>
                        ) : formatNumber(row.distributed)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono font-bold ${row.closing < 0 ? "text-red-600" : ""}`}>
                        {formatNumber(row.closing)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="no-print mt-3 text-xs text-gray-500">
            {previousMonth
              ? t("reports.machineOpeningCarried", { month: `${previousMonth.month}/${previousMonth.year}` })
              : t("reports.machineOpeningFirst")}
          </p>

          <div className="no-print mt-4 flex items-center justify-end gap-3">
            {status === "saved" && <span className="text-xs text-green-600">✓ {t("reports.manualSaved")}</span>}
            {status === "error" && <span className="text-xs text-red-600">{t("reports.manualSaveFailed")}</span>}
            {!readOnly && editing && rows.length > 0 && (
              <button onClick={fillDistributed} disabled={status === "saving"} className="btn-secondary">
                {t("reports.machineFillDistributed")}
              </button>
            )}
            {!readOnly && editing && saved && (
              <button onClick={cancel} disabled={status === "saving"} className="btn-secondary">{t("common.cancel")}</button>
            )}
            {!readOnly && editing && (
              <button onClick={save} disabled={status === "saving"} className="btn-primary text-xs">
                {status === "saving" ? t("common.loading") : t("common.save")}
              </button>
            )}
            {!readOnly && !editing && (
              <button onClick={() => { setEditing(true); setStatus("idle"); }} className="btn-secondary">
                ✏️ {t("common.edit")}
              </button>
            )}
            <button onClick={() => window.print()} className="btn-secondary">{t("reports.printReport")}</button>
          </div>
        </>
      )}
    </div>
  );
}
