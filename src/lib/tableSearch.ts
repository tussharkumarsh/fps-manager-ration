/**
 * The rows a table's search box keeps: those where any of the given fields
 * contains the query (case ignored). An empty query keeps every row. Pages
 * use it too, so totals above a table match the rows the search left.
 */
export function searchRows<T extends object>(rows: T[], keys: readonly string[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((row) =>
    keys.some((k) => String((row as Record<string, unknown>)[k] ?? "").toLowerCase().includes(q))
  );
}

/**
 * Transactions newest first: by date and time ("YYYY-MM-DD HH:mm"), then by
 * the portal's serial number (1 is the month's latest). A copy; the input is
 * left as it is.
 */
export function newestFirst<T extends { date: string; slNo?: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.date.localeCompare(a.date) || (a.slNo ?? 0) - (b.slNo ?? 0));
}
