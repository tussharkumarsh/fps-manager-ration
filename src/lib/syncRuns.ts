import type { SyncRun } from "@/types";

/**
 * The newest nightly SCM allotment job among the dealer's runs, or null. The
 * night's re-check of past months (scm-history) is left out: it ends later
 * but is about an older month.
 */
export function latestScmRun(runs: SyncRun[]): SyncRun | null {
  let latest: SyncRun | null = null;
  for (const r of runs) {
    if (r.job !== "scm") continue;
    if (!latest || Date.parse(r.startedAt) > Date.parse(latest.startedAt)) latest = r;
  }
  return latest;
}
