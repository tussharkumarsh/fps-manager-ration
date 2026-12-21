/**
 * What the app keeps in the browser's localStorage between visits.
 *
 * The customer master is deliberately not kept: it is reloaded from the
 * server on every login (useLoadAllHistory), and with thousands of cards it
 * outgrows the browser's ~5 MB localStorage quota — a write past the quota
 * throws on every store update. Transactions are not kept either: the
 * database is their only source of truth. The dealer an admin is viewing is
 * kept, so a reload stays on that dealer; signing out or another account
 * signing in clears it (useStore.syncSessionIdentity).
 */
export const PERSIST_VERSION = 1;

export function persistedSlice<
  S extends { settings: unknown; syncLogs: unknown; scmSyncLogs: unknown; lastSessionKey: unknown; viewingDealer: unknown },
>(state: S) {
  return {
    settings: state.settings,
    syncLogs: state.syncLogs,
    scmSyncLogs: state.scmSyncLogs,
    lastSessionKey: state.lastSessionKey,
    viewingDealer: state.viewingDealer,
  };
}

/** Upgrades a state saved by an older version: version 0 still carried the customers. */
export function migratePersisted(persisted: unknown, version: number): unknown {
  if (version < 1 && persisted && typeof persisted === "object") {
    const { customers: _dropped, ...rest } = persisted as Record<string, unknown>;
    return rest;
  }
  return persisted;
}

/** "2026-12": the key `chosenIn` holds for a calendar month. */
export const monthKey = (now: { year: string; month: string }) => `${now.year}-${Number(now.month)}`;

/**
 * The month/year that Inventory and Sync open on is kept in the browser.
 * Once the calendar month has moved on since it was chosen (e.g. from
 * December 2026 into January 2027), it is moved to the current month, so
 * those pages never open on last month by default. A month the dealer
 * chose during the current calendar month is left as it is.
 */
export function rollSettingsMonth<S extends { month: string; year: string; chosenIn?: string }>(
  settings: S,
  now: { year: string; month: string }
): S {
  const key = monthKey(now);
  if (settings.chosenIn === key) return settings;
  return { ...settings, month: String(Number(now.month)), year: now.year, chosenIn: key };
}
