"use client";

import { cn, getMonthName, groupBy } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { SyncRun } from "@/types";

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** A night's jobs start at 23:00 and the past months' check ends about 04:30. */
const NIGHT_MS = 8 * 3600_000;

/**
 * The nightly auto-sync (from 23:00 IST, Vercel Cron) and how its recent jobs
 * ended: one line per job (transactions per month, SCM allotment), and the
 * re-check of past months' saved stock folded into one line. `runs` comes from
 * useSyncRuns (null while loading).
 */
export function NightlySyncCard({ runs }: { runs: SyncRun[] | null }) {
  const { t } = useTranslation();

  // The latest night only.
  const latest = runs && runs.length > 0 ? Date.parse(runs[0].startedAt) : 0;
  const lastNight = (runs ?? []).filter((r) => latest - Date.parse(r.startedAt) < NIGHT_MS);
  const jobs = lastNight.filter((r) => r.job !== "scm-history");
  // A month that failed may have been tried again: its newest run counts.
  const history = Array.from(
    groupBy(lastNight.filter((r) => r.job === "scm-history"), (r) => `${r.year}-${r.month.padStart(2, "0")}`).entries()
  )
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([, list]) => list[0]);
  const historyFailed = history.filter((r) => r.ok !== true).length;

  const line = (r: SyncRun, label: string) => (
    <li key={r.id} className="flex flex-wrap gap-x-2">
      <span className={r.ok === true ? "text-emerald-600" : r.ok === false ? "text-red-600" : "text-gray-400"}>{r.ok === true ? "✓" : r.ok === false ? "✕" : "…"}</span>
      <span className="font-medium text-gray-800">{label} · {getMonthName(Number(r.month))} {r.year}</span>
      <span className="text-gray-400">{when(r.startedAt)}</span>
      {(r.detail?.length ?? 0) > 120 && r.ok !== null ? (
        // A long list of failures: its first line, the rest on a tap.
        <details className="group w-full min-w-0">
          <summary className={cn("cursor-pointer truncate group-open:whitespace-normal", r.ok ? "text-gray-600" : "text-red-600")}>{r.detail}</summary>
        </details>
      ) : (
        <span className={r.ok === false ? "text-red-600" : "text-gray-600"}>
          {r.ok === null ? t("sync.nightlyUnfinished") : r.detail}
        </span>
      )}
    </li>
  );

  return (
    <div className="card p-5">
      <h3 className="section-title">{t("sync.nightlyTitle")}</h3>
      <p className="text-xs text-gray-500 mt-0.5 mb-3 max-w-3xl">{t("sync.nightlySub")}</p>
      {runs === null ? (
        <div className="text-xs text-gray-400">…</div>
      ) : lastNight.length === 0 ? (
        <div className="text-xs text-gray-500">{t("sync.nightlyNone")}</div>
      ) : (
        <>
          <ul className="space-y-1 text-xs">
            {jobs.map((r) => line(r, r.job === "scm" ? t("sync.nightlyScm") : t("sync.nightlyTransactions")))}
          </ul>
          {history.length > 0 && (
            <details className="mt-1 text-xs">
              <summary className="cursor-pointer select-none font-medium text-gray-800">
                <span className={historyFailed === 0 ? "text-emerald-600" : "text-amber-600"}>{historyFailed === 0 ? "✓" : "!"}</span> {t("sync.nightlyHistory", { count: history.length })}
                {historyFailed > 0 && <span className="text-red-600"> · {t("sync.nightlyHistoryFailed", { count: historyFailed })}</span>}
              </summary>
              <ul className="mt-1 space-y-1 pl-4">{history.map((r) => line(r, t("sync.nightlyScm")))}</ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
