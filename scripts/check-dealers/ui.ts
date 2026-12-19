/**
 * Reads the figures the app shows, page by page, in a real browser. It only
 * opens pages, picks months and switches report tabs: it never presses Save,
 * Disable, Fetch or any other button that changes data.
 */
import type { Page } from "playwright-core";
import { itemName } from "./expected";

export const parseNum = (s: string | undefined | null): number | null => {
  if (s == null) return null;
  const m = s.replace(/[,₹\s]/g, "").match(/^-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

const mainText = async (page: Page) => (await page.locator("main").innerText()).replace(/\r/g, "");
const grab = (text: string, re: RegExp) => parseNum(text.match(re)?.[1]);

/** Waits until the main area has no loading overlay or "Loading…" text left. */
export async function settle(page: Page, extraMs = 1500) {
  for (let i = 0; i < 120; i++) {
    const busy = await page.evaluate(() =>
      !!document.querySelector('[role="status"][aria-label="Loading"].opacity-100') ||
      (document.querySelector("main")?.textContent ?? "").includes("Loading…")
    );
    if (!busy) break;
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(extraMs);
}

export async function login(page: Page, baseUrl: string, user: string, password: string) {
  await page.goto(`${baseUrl}/login`);
  await page.fill("#identifier", user);
  await page.fill("#password", password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/dashboard/, { timeout: 90000 });
  // Labels are read in English.
  const en = page.locator('button[title="EN"]').first();
  if (await en.count()) await en.click();
  await settle(page, 3000);
}

/** As the admin: Dealers → "View data" on one dealer. */
export async function viewDealer(page: Page, fpsId: string) {
  await page.locator('a[href="/dealers"]').first().click();
  await page.waitForURL(/dealers/);
  await settle(page, 2000);
  await page
    .locator("tr, .card, li, div")
    .filter({ hasText: fpsId })
    .filter({ has: page.getByRole("button", { name: "View data" }) })
    .last()
    .getByRole("button", { name: "View data" })
    .click();
  await page.waitForURL(/dashboard/);
  await settle(page, 3000);
}

async function go(page: Page, path: string) {
  const link = page.locator(`a[href="${path}"]`).first();
  await link.click();
  await page.waitForURL(new RegExp(path.replace("/", "\\/")));
  await settle(page);
}

/** The FPS the page says it is showing ("FPS 151209500212 · …"), to be sure the right dealer is on screen. */
export async function shownFps(page: Page): Promise<string | null> {
  return (await mainText(page)).match(/FPS (\d{6,})/)?.[1] ?? null;
}

const monthSelect = (page: Page) =>
  page.locator("main select").filter({ has: page.locator('option[value="ALL"]') }).first();

export interface DashboardRead {
  familiesServed: number | null;
  transactions: number | null;
  registered: number | null;
  active: number | null;
  disabled: number | null;
  took: number | null;
  notTaken: number | null;
  otherShop: number | null;
  notInList: number | null;
  disabledServed: number | null;
}

export async function readDashboard(page: Page, month: string): Promise<DashboardRead> {
  await go(page, "/dashboard");
  await monthSelect(page).selectOption(month);
  await settle(page);
  const t = await mainText(page);
  const reg = t.match(/Registered Families\n([\d,]+)\n([\d,]+) active · ([\d,]+) disabled/);
  return {
    familiesServed: grab(t, /([\d,]+) families served · [\d,]+ transactions/),
    transactions: grab(t, /[\d,]+ families served · ([\d,]+) transactions/),
    registered: parseNum(reg?.[1]),
    active: parseNum(reg?.[2]),
    disabled: parseNum(reg?.[3]),
    took: grab(t, /Took Ration\n([\d,]+)/),
    notTaken: grab(t, /Not Taken\n([\d,]+)/),
    otherShop: grab(t, /Other-Shop Families\n([\d,]+)/),
    notInList: grab(t, /(?:Not in Your Latest File|Own Cards Not in Master)\n([\d,]+)/),
    disabledServed: grab(t, /Disabled Families\n([\d,]+)/),
  };
}

export interface TilesRead {
  transactions: number | null;
  families: number | null;
  amount: number | null;
  items: Record<string, number>;
}

export async function readTransactions(page: Page, month: string): Promise<TilesRead> {
  await go(page, "/transactions");
  await monthSelect(page).selectOption(month);
  await settle(page);
  const t = await mainText(page);
  // The tiles: "Transactions" up to "Amount" and its value, before the "N records" line.
  const block = t.match(/\nTransactions\n[\d,]+\nFamilies\n[\s\S]*?\nAmount\n[^\n]+/)?.[0] ?? "";
  const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
  const out: TilesRead = { transactions: null, families: null, amount: null, items: {} };
  for (let i = 0; i + 1 < lines.length; i++) {
    const label = lines[i];
    const value = parseNum(lines[i + 1]);
    if (value === null || parseNum(label) !== null) continue;
    if (label === "Transactions") out.transactions = value;
    else if (label === "Families") out.families = value;
    else if (label === "Amount") out.amount = value;
    else out.items[itemName(label)] = value;
    i++;
  }
  return out;
}

async function reportTab(page: Page, baseUrl: string, month: string, tab: string) {
  if (!page.url().includes(`/reports?month=${month}`)) {
    await page.goto(`${baseUrl}/reports?month=${month}`);
    await settle(page, 3000);
  }
  await page.getByRole("button", { name: tab, exact: true }).first().click();
  await settle(page, 1000);
}

/** A table's header rows and body rows, across every page of its pager ("Next →"). */
async function allPages(page: Page, headerHas: string) {
  const first = await tableRows(page, headerHas);
  if (!first) return null;
  for (let i = 0; i < 200; i++) {
    const next = page.locator("main button", { hasText: "Next →" }).first();
    if (!(await next.count()) || (await next.isDisabled())) break;
    await next.click();
    await page.waitForTimeout(300);
    const more = await tableRows(page, headerHas);
    if (more) first.rows.push(...more.rows);
  }
  return first;
}

async function tableRows(page: Page, headerHas: string) {
  return page.evaluate((headerHas) => {
    const table = Array.from(document.querySelectorAll("main table")).find((t) =>
      Array.from(t.querySelectorAll("thead th")).some((th) => (th as HTMLElement).innerText.trim() === headerHas)
    );
    if (!table) return null;
    const head = Array.from(table.querySelectorAll("thead tr")).map((tr) =>
      Array.from(tr.querySelectorAll("th")).map((th) => (th as HTMLElement).innerText.trim())
    );
    const rows = Array.from(table.querySelectorAll("tbody tr, tfoot tr")).map((tr) =>
      Array.from(tr.querySelectorAll("td, th")).map((td) => (td as HTMLElement).innerText.trim())
    );
    return { head, rows };
  }, headerHas);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "18 Dec 2026" → "2026-12-18". */
const isoDay = (s: string) => {
  const m = s.match(/^(\d{1,2}) ([A-Z][a-z]{2})\w* (\d{4})/);
  return m ? `${m[3]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
};

export interface DailyRead {
  rows: Record<string, { transactions: number | null; families: number | null; amount: number | null; items: Record<string, number> }>;
  total: { transactions: number | null; families: number | null; amount: number | null; items: Record<string, number> } | null;
  itemColumns: string[];
}

export async function readDailySummary(page: Page, baseUrl: string, month: string): Promise<DailyRead | null> {
  await reportTab(page, baseUrl, month, "Daily Summary");
  const table = await allPages(page, "Total Txns");
  if (!table) return null;
  const head = table.head[table.head.length - 1];
  const col = (name: string) => head.indexOf(name);
  const itemCols = head.map((h, i) => [h, i] as const).filter(([h]) => /^TOTAL /.test(h) && !/Amount/.test(h));
  const read = (cells: string[]) => ({
    transactions: parseNum(cells[col("Total Txns")]),
    families: parseNum(cells[col("Families Served")]),
    amount: parseNum(cells[head.findIndex((h) => /Amount/.test(h))]),
    items: Object.fromEntries(itemCols.map(([h, i]) => [itemName(h.replace(/^TOTAL /, "")), parseNum(cells[i]) ?? 0])),
  });
  const out: DailyRead = { rows: {}, total: null, itemColumns: itemCols.map(([h]) => itemName(h.replace(/^TOTAL /, ""))) };
  for (const cells of table.rows) {
    if (cells[0] === "TOTAL") out.total = read(cells);
    else {
      const day = isoDay(cells[0]);
      if (day) out.rows[day] = read(cells);
    }
  }
  return out;
}

/** Pending List: the count, or "no list" when the dealer has no customer list yet. */
export async function readPending(page: Page, baseUrl: string, month: string): Promise<number | "no list" | null> {
  await reportTab(page, baseUrl, month, "Pending List");
  const t = await mainText(page);
  if (/No customer list yet/.test(t)) return "no list";
  return grab(t, /([\d,]+) customers have not collected/);
}

export interface MultiRead {
  transactions: number | null;
  families: number | null;
  familiesLabel: string | null;
  single: number | null;
  multi: number | null;
  extra: number | null;
  distinctFamilies: number | null;
}

export async function readMulti(page: Page, baseUrl: string, month: string): Promise<MultiRead> {
  await reportTab(page, baseUrl, month, "Multiple Transactions");
  const t = await mainText(page);
  const fam = t.match(/\n(Families|Family-months)\n([\d,]+)\nSingle-transaction/);
  return {
    transactions: grab(t, /\nTransactions\n([\d,]+)\n(?:Families|Family-months)/),
    families: parseNum(fam?.[2]),
    familiesLabel: fam?.[1] ?? null,
    single: grab(t, /Single-transaction families\n([\d,]+)/),
    multi: grab(t, /Multiple-transaction families\n([\d,]+)/),
    extra: grab(t, /Extra transactions\n([\d,]+)/),
    distinctFamilies: grab(t, /([\d,]+) different families in all/),
  };
}

export interface GoshwaraRead {
  items: Record<string, { start: number | null; given: number | null; remain: number | null }>;
  cards: number | null;
}

/** Goshwara → Daily Goshwara: the TOTAL row (start stock, given, remaining, card qty). */
export async function readDailyGoshwara(page: Page, baseUrl: string, month: string): Promise<GoshwaraRead | null> {
  await reportTab(page, baseUrl, month, "Goshwara");
  const table = await tableRows(page, "Remain Stock");
  if (!table) return null;
  const items = table.head[table.head.length - 1].map((h) => itemName(h));
  const n = items.length / 3;
  const names = items.slice(0, n);
  const total = table.rows.find((r) => r[0] === "TOTAL");
  if (!total) return null;
  const nums = total.slice(1).map(parseNum);
  const tail = nums.slice(-3 * n);
  const out: GoshwaraRead = { items: {}, cards: nums[nums.length - 3 * n - 1] ?? null };
  names.forEach((name, i) => (out.items[name] = { start: tail[i], given: tail[n + i], remain: tail[2 * n + i] }));
  return out;
}

export interface InventoryRead {
  rows: Record<string, { allotted: number | null; opening: number | null; received: number | null; distributed: number | null; closing: number | null }>;
  fromRegister: boolean;
}

/** Inventory → Monthly Stock Ledger for one month ("YYYY-MM"). */
export async function readInventory(page: Page, month: string): Promise<InventoryRead | null> {
  await go(page, "/inventory");
  const [y, m] = month.split("-");
  await page.locator('main select[aria-label="Year"]').selectOption(y);
  await page.locator("main select").filter({ has: page.locator('option[value="12"]') }).first().selectOption(String(parseInt(m, 10)));
  await settle(page, 2500);
  const t = await mainText(page);
  const table = await tableRows(page, "Closing");
  if (!table) return null;
  const head = table.head[table.head.length - 1];
  const at = (name: string) => head.indexOf(name);
  const rows: InventoryRead["rows"] = {};
  for (const cells of table.rows) {
    const name = itemName(cells[0]?.split("\n")[0] ?? "");
    if (!name) continue;
    // "—" is how the ledger shows nothing (0).
    const first = (i: number) => {
      const v = cells[i]?.split("\n")[0]?.trim();
      return v === "—" ? 0 : parseNum(v);
    };
    rows[name] = {
      allotted: first(at("Allotted")),
      opening: first(at("Opening")),
      received: first(at("Received")),
      distributed: first(at("Distributed")),
      closing: first(at("Closing")),
    };
  }
  return { rows, fromRegister: /Figures from the government stock register/.test(t) };
}

/** Customer Master: "Active a / registered". */
export async function readCustomers(page: Page): Promise<{ active: number | null; registered: number | null }> {
  await go(page, "/customers");
  const t = await mainText(page);
  const m = t.match(/Active\n([\d,]+) \/ ([\d,]+)/);
  return { active: parseNum(m?.[1]), registered: parseNum(m?.[2]) };
}
