import type { GoshwaraStartEntries } from "@/types";

/** Opening and received per item key, as typed in the goshwara's start-of-month table. */
export type StockDraft = Record<string, { opening: string; received: string }>;

/**
 * The start-of-month table's figures: the dealer's saved figures where he
 * saved some, the government register's for every other item (one that came
 * into the register after he saved still gets its column).
 */
export function startStockDraft(
  register: Record<string, { opening: number; received: number }>,
  saved: GoshwaraStartEntries | null
): StockDraft {
  const draft: StockDraft = {};
  for (const [key, f] of Object.entries(register)) draft[key] = { opening: String(f.opening), received: String(f.received) };
  for (const [key, f] of Object.entries(saved ?? {})) draft[key] = { opening: String(f.opening), received: String(f.received) };
  return draft;
}

/** The table's figures as numbers, for saving (a blank or bad field is 0). */
export function draftEntries(draft: StockDraft): GoshwaraStartEntries {
  return Object.fromEntries(
    Object.entries(draft).map(([key, d]) => [key, { opening: Number(d.opening) || 0, received: Number(d.received) || 0 }])
  );
}
