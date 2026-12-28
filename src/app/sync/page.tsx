"use client";

import { CountUp } from "@/components/ui/motion";
import { useMemo, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { Badge, DataTable } from "@/components/ui";
import { getMonthName } from "@/lib/utils";
import { useAutoLoadMonth } from "@/hooks/useAutoLoadMonth";
import { apiFetch } from "@/lib/apiFetch";
import { withView } from "@/lib/viewParam";
import { monthsToBackfill, noAllocationMonths, currentIstYearMonth } from "@/lib/backfill";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { DayComparison } from "@/app/api/transactions/verify/route";
import { verifyColumns } from "@/lib/dailyCheck";
import type { SyncLog, ScmSyncLog } from "@/types";
import { MonthYearFields } from "@/components/sync/MonthYearFields";
import { NightlySyncCard } from "@/components/sync/NightlySyncCard";
import { useSyncRuns } from "@/hooks/useSyncRuns";
import { latestScmRun } from "@/lib/syncRuns";
import { transactionsInSchemes } from "@/lib/schemes";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import SchemeFilterNote from "@/components/schemes/SchemeFilterNote";

/** The portal could not be reached (network/TLS failure, timeout or a 5xx). */
const PORTAL_DOWN = /failed to reach epos|fetch failed|timeout|timed out|status 5\d\d/i;


export default function SyncPage() {
  const {
    settings,
    updateSettings,
    addTransactions,
    addSyncLog,
    syncLogs,
    addScmSyncLog,
    scmSyncLogs,
    transactions,
    customers,
    viewingDealer,
  } = useStore();
  // Fetching and checking always cover the whole shop; only the count of
  // what is loaded is also shown for the schemes picked in Profile.
  const { schemes: visibleSchemes } = useSchemePrefs();
  const schemeTxnCount = useMemo(
    () => (visibleSchemes.length === 0 ? null : transactionsInSchemes(transactions, customers, visibleSchemes).length),
    [transactions, customers, visibleSchemes]
  );
  const { data: session } = useSession();
  const { t } = useTranslation();
  const readOnly = session?.role === "admin";
  const [status, setStatus] = useState<"idle" | "fetching" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const [monthYear, setMonthYear] = useState({ month: settings.month, year: settings.year });
  const [scmStatus, setScmStatus] = useState<"idle" | "fetching" | "success" | "error">("idle");
  const [scmMessage, setScmMessage] = useState("");
  const autoLoad = useAutoLoadMonth(settings.month, settings.year);
  // Commodity columns the portal showed that have no dedicated field — their
  // quantities are saved (extraItems) but the dealer should know they exist.
  const [unknownColumns, setUnknownColumns] = useState<string[]>([]);
  const [backfillRunning, setBackfillRunning] = useState(false);
  const [backfillLines, setBackfillLines] = useState<{ month: string; kind: "ok" | "failed" | "skipped"; text: string }[]>([]);
  const [backfillSummary, setBackfillSummary] = useState("");
  const [verifyRunning, setVerifyRunning] = useState(false);
  const [verifyError, setVerifyError] = useState("");
  const [verifyResult, setVerifyResult] = useState<
    { days: DayComparison[]; matched: number; total: number; label: string } | null
  >(null);
  // Admins verify the dealer they're viewing; with no dealer selected there's nothing to check.
  const canVerify = !readOnly || !!viewingDealer;

  const handleVerify = async () => {
    if (!canVerify || verifyRunning) return;
    setVerifyRunning(true);
    setVerifyError("");
    setVerifyResult(null);
    try {
      const res = await apiFetch(
        withView(
          `/api/transactions/verify?month=${encodeURIComponent(monthYear.month)}&year=${encodeURIComponent(monthYear.year)}`,
          viewingDealer?.fpsId
        )
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Verification failed");
      setVerifyResult({
        days: data.days,
        matched: data.matched,
        total: data.total,
        label: `${getMonthName(Number(monthYear.month))} ${monthYear.year}`,
      });
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setVerifyRunning(false);
    }
  };

  const noteUnknownColumns = (cols: unknown) => {
    if (!Array.isArray(cols) || cols.length === 0) return;
    setUnknownColumns((prev) => Array.from(new Set([...prev, ...cols.map(String)])));
  };

  /**
   * Fetches every not-yet-synced month of the selected year, one request per
   * month (each stays well inside the serverless time limit and shows its
   * own result), and keeps going past a failed month.
   */
  const handleBackfill = async () => {
    if (readOnly || backfillRunning) return;
    setBackfillRunning(true);
    setBackfillLines([]);
    setBackfillSummary("");
    try {
      const statusRes = await apiFetch(`/api/sync-status?year=${encodeURIComponent(monthYear.year)}`);
      const statusData = await statusRes.json();
      if (!statusRes.ok || !statusData.success) throw new Error(statusData.error || "Failed to read sync status");

      // Months an earlier allocation was distributed through have no report
      // of their own on the portal — listed as skipped, never fetched.
      const skipped = noAllocationMonths(statusData.locks).map(({ month, coveredBy }) => ({
        month,
        kind: "skipped" as const,
        text: t("sync.backfillNoAllocation", {
          month: `${getMonthName(Number(month))} ${monthYear.year}`,
          coveredBy: `${getMonthName(Number(coveredBy.month))} ${coveredBy.year}`,
        }),
      }));
      setBackfillLines(skipped);

      const months = monthsToBackfill(monthYear.year, statusData.locks, currentIstYearMonth());
      if (months.length === 0) {
        setBackfillSummary(t("sync.backfillNothing"));
        return;
      }

      let ok = 0;
      let failed = 0;
      for (const month of months) {
        setBackfillSummary(t("sync.backfillRunning", { month: `${getMonthName(Number(month))} ${monthYear.year}` }));
        const label = `${getMonthName(Number(month))} ${monthYear.year}`;
        try {
          const res = await apiFetch("/api/fetch-transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ month, year: monthYear.year }),
          });
          const data = await res.json();
          if (!data.success) throw new Error(data.error || "Unknown error");
          addTransactions(data.transactions);
          noteUnknownColumns(data.unknownColumns);
          ok++;
          setBackfillLines((prev) => [...prev, { month, kind: "ok", text: `${label}: ${data.count} record(s)` }]);
          addSyncLog({
            timestamp: new Date().toISOString(),
            month,
            year: monthYear.year,
            transactionCount: data.count,
            status: "success",
            message: `Backfill: fetched ${data.count} transactions`,
          });
        } catch (err) {
          failed++;
          const errMsg = err instanceof Error ? err.message : "Failed to fetch";
          setBackfillLines((prev) => [...prev, { month, kind: "failed", text: `${label}: ${errMsg}` }]);
          addSyncLog({
            timestamp: new Date().toISOString(),
            month,
            year: monthYear.year,
            transactionCount: 0,
            status: "error",
            message: `Backfill: ${errMsg}`,
          });
        }
      }
      setBackfillSummary(t("sync.backfillDone", { ok, failed }));
    } catch (err) {
      setBackfillSummary(err instanceof Error ? err.message : "Failed");
    } finally {
      setBackfillRunning(false);
    }
  };

  // The FPS ID / district code used in the actual government API call is
  // always taken from the signed-in user's session on the server — never
  // from anything sent by the browser. Displayed here read-only so it's
  // clear this can't be changed to fetch another dealer's data.
  const distCode = session?.distCode || "—";
  const fpsId = session?.fpsId || "—";
  // The dealer's own sync runs on the server. They stand in for this browser's
  // logs, which only hold syncs made here: an admin makes none, and a dealer
  // on a new browser has none yet.
  const syncRuns = useSyncRuns(viewingDealer?.fpsId);
  const dealerScmRun = syncRuns ? latestScmRun(syncRuns) : null;

  const handleFetch = async () => {
    if (readOnly) return;
    setStatus("fetching");
    setMessage("");

    try {
      const res = await apiFetch("/api/fetch-transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(monthYear),
      });

      const data = await res.json();

      if (data.success) {
        addTransactions(data.transactions);
        noteUnknownColumns(data.unknownColumns);
        const added = data.count;
        const storedNote =
          data.source === "sheet_cache"
            ? t("sync.loadedFromStorage")
            : t("sync.fetchedAndSaved");

        setStatus("success");
        setMessage(`${storedNote} ${added} record(s) for this month.`);

        addSyncLog({
          timestamp: new Date().toISOString(),
          month: monthYear.month,
          year: monthYear.year,
          transactionCount: added,
          status: "success",
          message: `Fetched ${added} transactions`,
        });

        // Also update main settings
        updateSettings(monthYear);
      } else {
        throw new Error(data.error || "Unknown error");
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Failed to fetch";
      setStatus("error");
      setMessage(errMsg);

      addSyncLog({
        timestamp: new Date().toISOString(),
        month: monthYear.month,
        year: monthYear.year,
        transactionCount: 0,
        status: "error",
        message: errMsg,
      });
    }
  };

  const handleScmInventoryFetch = async () => {
    if (readOnly) return;
    setScmStatus("fetching");
    setScmMessage("");

    try {
      const res = await apiFetch("/api/inventory/scm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year: monthYear.year,
          month: monthYear.month,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to fetch SCM inventory");
      }

      const warnings: string[] = Array.isArray(data.warnings) ? data.warnings : [];
      setScmStatus("success");
      setScmMessage(
        t("sync.scmSynced", { month: monthLabel, rows: data.allotmentRows ?? 0 }) +
          (warnings.length ? ` ${t("sync.scmSkipped", { count: warnings.length })}` : "")
      );
      updateSettings(monthYear);

      addScmSyncLog({
        timestamp: new Date().toISOString(),
        month: monthYear.month,
        year: monthYear.year,
        allotmentRows: data.allotmentRows ?? 0,
        status: "success",
        message: `Synced ${data.allotmentRows ?? 0} allotment row(s)`,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Failed to fetch SCM inventory";
      setScmStatus("error");
      setScmMessage(errMsg);

      addScmSyncLog({
        timestamp: new Date().toISOString(),
        month: monthYear.month,
        year: monthYear.year,
        allotmentRows: 0,
        status: "error",
        message: errMsg,
      });
    }
  };

  const monthLabel = `${getMonthName(Number(monthYear.month))} ${monthYear.year}`;
  /** A portal that can't be reached gets a plain message; the raw error stays on hover. */
  const friendly = (msg: string) => (PORTAL_DOWN.test(msg) ? t("sync.portalDown") : msg);
  const busy = status === "fetching" || backfillRunning || scmStatus === "fetching";
  const stamp = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-5xl">
      {/* Header */}
      <div>
        <h1 className="page-title">{t("sync.title")}</h1>
        <p className="text-sm text-gray-500 mt-1">{t("sync.subtitle")}</p>
        <SchemeFilterNote className="mt-1" />
        {visibleSchemes.length > 0 && <p className="text-xs text-gray-400 mt-0.5">{t("sync.schemeWholeShop")}</p>}
      </div>

      {readOnly && (
        <div className="px-4 py-3 rounded-xl text-sm bg-amber-50 text-amber-800">
          {viewingDealer
            ? t("sync.readOnlyAdmin", { name: viewingDealer.displayName })
            : t("sync.readOnlyCollective")}
        </div>
      )}

      {/* What is saved now */}
      <div className="card grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-gray-100">
        <div className="p-4">
          <div className="text-xs text-gray-500">{t("sync.transactionsLoaded")}</div>
          <div className="mt-1 text-2xl font-semibold font-mono text-gray-900"><CountUp text={transactions.length.toLocaleString("en-IN")} /></div>
          <div className="mt-1 text-xs text-gray-500">
            {t("sync.uniqueDates")}: {new Set(transactions.map((tx) => tx.date.split(" ")[0])).size}
          </div>
          {schemeTxnCount !== null && (
            <div className="mt-1 text-xs text-gray-500">
              {t("sync.inYourSchemes", { schemes: visibleSchemes.join(", ") })}:{" "}
              <b className="font-mono text-gray-700">{schemeTxnCount.toLocaleString("en-IN")}</b>
            </div>
          )}
        </div>
        <div className="p-4">
          <div className="text-xs text-gray-500">{t("sync.serverStatus")} {getMonthName(Number(settings.month))} {settings.year}</div>
          <div className="mt-2">
            {autoLoad.loading && <span className="text-xs text-gray-400">{t("sync.checkingStorage")}</span>}
            {!autoLoad.loading && autoLoad.source === "sheet_cache" && <Badge text={t("sync.loadedFromDb")} variant="success" />}
            {!autoLoad.loading && autoLoad.source === "gov_api" && autoLoad.lockStatus === "live" && (
              <Badge text={t("sync.liveResynced")} variant="info" />
            )}
            {!autoLoad.loading && autoLoad.source === "gov_api" && autoLoad.lockStatus === "synced_locked" && (
              <Badge text={t("sync.fetchedAndSavedShort")} variant="success" />
            )}
            {!autoLoad.loading && autoLoad.error && (
              <span className="text-xs text-red-600" title={autoLoad.error}>{friendly(autoLoad.error)}</span>
            )}
          </div>
          {!readOnly && syncLogs[0] && <div className="mt-2 text-xs text-gray-400">{t("sync.lastUpdated", { time: stamp(syncLogs[0].timestamp) })}</div>}
        </div>
        <div className="p-4">
          <div className="text-xs text-gray-500">{t("sync.scmTitle")}</div>
          {readOnly || !scmSyncLogs[0] ? (
            readOnly && !viewingDealer ? (
              <div className="mt-2 text-xs text-gray-400">—</div>
            ) : syncRuns === null ? (
              <div className="mt-2 text-xs text-gray-400">…</div>
            ) : dealerScmRun ? (
              <>
                <div className="mt-1 text-sm font-medium text-gray-900">
                  <span className={dealerScmRun.ok === true ? "text-emerald-600" : dealerScmRun.ok === false ? "text-red-600" : "text-gray-400"}>
                    {dealerScmRun.ok === true ? "✓" : dealerScmRun.ok === false ? "✕" : "…"}
                  </span>{" "}
                  {getMonthName(Number(dealerScmRun.month))} {dealerScmRun.year}
                </div>
                <div className="mt-1 line-clamp-3 text-xs text-gray-500" title={dealerScmRun.detail ?? undefined}>{dealerScmRun.ok === null ? t("sync.nightlyUnfinished") : dealerScmRun.detail}</div>
                <div className="mt-1 text-xs text-gray-400">{stamp(dealerScmRun.startedAt)}</div>
              </>
            ) : (
              <div className="mt-2 text-xs text-gray-400">{t("sync.noScmSync")}</div>
            )
          ) : (
            <>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-2xl font-semibold font-mono text-gray-900">{scmSyncLogs[0].allotmentRows ?? 0}</span>
                <span className="text-xs text-gray-500">{t("sync.scmRows")}</span>
              </div>
              <div className="mt-1 text-xs text-gray-400">
                {getMonthName(Number(scmSyncLogs[0].month))} {scmSyncLogs[0].year} · {stamp(scmSyncLogs[0].timestamp)}
                {scmSyncLogs[0].status !== "success" && <span className="ml-1 text-red-600">· {scmSyncLogs[0].status}</span>}
              </div>
            </>
          )}
        </div>
      </div>

      <NightlySyncCard runs={syncRuns} />

      {/* Fetch from the portals */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-4 px-5 py-4 border-b border-gray-100">
          <div className="min-w-0">
            <h3 className="section-title">{t("sync.portalCardTitle")}</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              {!readOnly
                ? t("sync.portalCardSub", { fps: fpsId, dist: distCode })
                : viewingDealer
                  ? t("sync.portalCardSubViewing", { fps: viewingDealer.fpsId, dist: viewingDealer.distCode || "—" })
                  : t("sync.portalCardSubAll")}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 w-full sm:w-72">
            <MonthYearFields value={monthYear} onChange={setMonthYear} monthLabel={t("sync.month")} yearLabel={t("sync.year")} />
          </div>
        </div>

        <div className="divide-y divide-gray-100">
          {/* 1. This month's transactions */}
          <ActionRow
            title={t("sync.fetchTxnTitle", { month: monthLabel })}
            hint={t("sync.fetchTxnHint")}
            button={
              !readOnly && (
                <button onClick={handleFetch} disabled={busy} className="btn-primary">
                  {status === "fetching" ? t("sync.fetching") : t("sync.fetchButton")}
                </button>
              )
            }
          >
            {message && (
              <Result ok={status === "success"} title={status === "success" ? undefined : message}>
                {status === "success" ? message : friendly(message)}
              </Result>
            )}
            {unknownColumns.length > 0 && (
              <div className="mt-2 px-3 py-2 rounded-lg text-xs bg-amber-50 text-amber-800">
                {t("sync.unknownColumns", { cols: unknownColumns.join(", ") })}
              </div>
            )}
          </ActionRow>

          {/* 2. Every month of the year not yet synced */}
          <ActionRow
            title={t("sync.backfillTitle")}
            hint={t("sync.backfillHint")}
            button={
              !readOnly && (
                <button onClick={handleBackfill} disabled={busy} className="btn-secondary">
                  {backfillRunning ? t("sync.fetching") : `${t("sync.backfillButton")} (${monthYear.year})`}
                </button>
              )
            }
          >
            {backfillSummary && <div className="mt-2 text-sm text-gray-700">{backfillSummary}</div>}
            {backfillLines.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs">
                {backfillLines.map((line) => (
                  <li
                    key={line.month}
                    title={line.kind === "failed" ? line.text : undefined}
                    className={line.kind === "ok" ? "text-emerald-700" : line.kind === "failed" ? "text-red-700" : "text-gray-500"}
                  >
                    {line.kind === "ok" ? "✓" : line.kind === "failed" ? "✕" : "–"}{" "}
                    {line.kind === "failed" && PORTAL_DOWN.test(line.text)
                      ? `${getMonthName(Number(line.month))} ${monthYear.year}: ${t("sync.portalDown")}`
                      : line.text}
                  </li>
                ))}
              </ul>
            )}
          </ActionRow>

          {/* 3. SCM allotment of the month */}
          <ActionRow
            title={t("sync.scmFetchTitle", { month: monthLabel })}
            hint={t("sync.scmHint")}
            button={
              !readOnly && (
                <button onClick={handleScmInventoryFetch} disabled={busy} className="btn-secondary">
                  {scmStatus === "fetching" ? t("sync.fetching") : t("sync.scmButton")}
                </button>
              )
            }
          >
            {scmMessage && (
              <Result ok={scmStatus === "success"} title={scmStatus === "success" ? undefined : scmMessage}>
                {scmStatus === "success" ? scmMessage : friendly(scmMessage)}
              </Result>
            )}
          </ActionRow>

          {/* 4. Day-by-day check of stored sales against the portal's own daily totals */}
          <ActionRow
            title={t("sync.verifyTitle")}
            hint={canVerify ? t("sync.verifyHint") : t("sync.verifySelectDealer")}
            button={
              <button onClick={handleVerify} disabled={!canVerify || verifyRunning} className="btn-secondary">
                {verifyRunning ? t("sync.fetching") : `${t("sync.verifyButton")} (${monthLabel})`}
              </button>
            }
          >
            {verifyError && <Result ok={false} title={verifyError}>{friendly(verifyError)}</Result>}
            {verifyResult && (
              <div className="mt-3">
                <div
                  className={`px-3 py-2 rounded-lg text-sm ${
                    verifyResult.total > 0 && verifyResult.matched === verifyResult.total
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {verifyResult.label}:{" "}
                  {verifyResult.total > 0 && verifyResult.matched === verifyResult.total ? `✓ ${t("sync.verifyAllOk")} ` : ""}
                  {t("sync.verifyResult", { matched: verifyResult.matched, total: verifyResult.total })}
                </div>
                {verifyResult.days.length > 0 && (
                  <div className="mt-3 overflow-x-auto rounded-xl border border-gray-100 max-h-96 overflow-y-auto">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr>
                          <th className="table-head sticky top-0 px-3 py-2 text-left">{t("sync.verifyDate")}</th>
                          <th className="table-head sticky top-0 px-3 py-2 text-left"></th>
                          {verifyColumns(verifyResult.days).map((c) => (
                            <th key={c} className="table-head sticky top-0 px-3 py-2 text-right whitespace-nowrap">
                              {c === "cards" ? t("sync.verifyCards") : c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {verifyResult.days.map((d) => (
                          <tr key={d.date} className={`border-t border-gray-100 ${d.ok ? "" : "bg-red-50/60"}`}>
                            <td className="px-3 py-1.5 font-mono whitespace-nowrap">
                              <span className={d.ok ? "text-emerald-600" : "text-red-600"}>{d.ok ? "✓" : "✕"}</span> {d.date}
                            </td>
                            <td className="px-3 py-1.5 text-gray-500 whitespace-nowrap">
                              {t("sync.verifyPortal")}
                              <br />
                              {t("sync.verifyOurs")}
                            </td>
                            {verifyColumns(verifyResult.days).map((c) => {
                              const value = (side: DayComparison["gov"]) =>
                                side ? (c === "cards" ? side.cards : side.qty[c] ?? 0) : 0;
                              return (
                                <td
                                  key={c}
                                  className={`px-3 py-1.5 text-right font-mono ${d.diffs.includes(c) ? "text-red-700 font-bold" : ""}`}
                                >
                                  {value(d.gov)}
                                  <br />
                                  {value(d.ours)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </ActionRow>
        </div>
      </div>

      {/* History: detail, folded away */}
      {/* This browser's own syncs: an admin makes none, and sees the dealer's in the nightly card. */}
      {!readOnly && (syncLogs.length > 0 || scmSyncLogs.length > 0 || transactions.length > 0) && (
        <details className="card group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
            <div>
              <div className="text-sm font-semibold text-gray-900">{t("sync.syncHistory")}</div>
              <div className="text-xs text-gray-500 mt-0.5">{t("sync.historySub")}</div>
            </div>
            <span className="text-xs text-gray-400 transition-transform group-open:rotate-180">▾</span>
          </summary>
          <div className="px-5 pb-5 space-y-5">
            {/* The list holds this browser's own syncs; the nightly ones are in the card above. */}
            {syncLogs.length === 0 && scmSyncLogs.length === 0 && (
              <p className="text-xs text-gray-500">{t("sync.historyEmpty")}</p>
            )}
            {syncLogs.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 mb-2">{t("sync.nightlyTransactions")}</h4>
                <DataTable<SyncLog>
                  columns={[
                    { key: "timestamp", label: t("sync.time"), mono: true, render: (v) => stamp(String(v)) },
                    { key: "month", label: t("sync.month"), render: (v, row) => `${getMonthName(Number(v))} ${row.year}` },
                    { key: "transactionCount", label: t("sync.records"), align: "right", mono: true },
                    { key: "status", label: t("customers.status"), render: (v) => <Badge text={String(v)} variant={String(v)} /> },
                    { key: "message", label: t("sync.details"),
                      render: (v) => <span className="text-xs text-gray-500" title={String(v)}>{friendly(String(v))}</span> },
                  ]}
                  data={syncLogs}
                  maxHeight={300}
                  searchable={false}
                />
              </div>
            )}

            {scmSyncLogs.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 mb-2">{t("sync.scmTitle")}</h4>
                <DataTable<ScmSyncLog>
                  columns={[
                    { key: "timestamp", label: t("sync.time"), mono: true, render: (v) => stamp(String(v)) },
                    { key: "month", label: t("sync.month"), render: (v, row) => `${getMonthName(Number(v))} ${row.year}` },
                    { key: "allotmentRows", label: t("sync.scmRows"), align: "right", mono: true, render: (v) => String(v ?? 0) },
                    { key: "status", label: t("customers.status"), render: (v) => <Badge text={String(v)} variant={String(v)} /> },
                    { key: "message", label: t("sync.details"),
                      render: (v) => <span className="text-xs text-gray-500" title={String(v)}>{friendly(String(v))}</span> },
                  ]}
                  data={scmSyncLogs}
                  maxHeight={300}
                  searchable={false}
                />
              </div>
            )}

            {transactions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 px-4 py-3">
                <span className="text-xs text-gray-600">{t("sync.clearHint")}</span>
                <button onClick={() => {
                  if (confirm(t("sync.clearConfirm"))) {
                    useStore.getState().clearTransactions();
                  }
                }} className="text-xs font-medium text-red-600 hover:text-red-700">
                  {t("sync.clearAllTransactions")}
                </button>
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

/** One thing the dealer can fetch or check: what it is on the left, its button on the right, its result below. */
function ActionRow({ title, hint, button, children }: { title: string; hint: string; button: ReactNode; children?: ReactNode }) {
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <div className="text-sm font-medium text-gray-900">{title}</div>
          <div className="text-xs text-gray-500 mt-0.5">{hint}</div>
        </div>
        {button}
      </div>
      {children}
    </div>
  );
}

function Result({ ok, title, children }: { ok: boolean; title?: string; children: ReactNode }) {
  return (
    <div title={title} className={`mt-3 px-3 py-2 rounded-lg text-sm ${ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
      {ok ? "✓" : "✕"} {children}
    </div>
  );
}
