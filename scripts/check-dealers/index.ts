/**
 * Dealer check: compares the figures every page shows with figures worked
 * out straight from the database, for every dealer, in one run.
 *
 *   npm run check:dealers                     every dealer, latest 2 months + All Months
 *   npm run check:dealers -- --dealer=151209500212
 *   npm run check:dealers -- --months=3 --as=dealer
 *
 * Options:
 *   --dealer=<fps>[,<fps>]   only these dealers
 *   --months=<n>             how many of the latest ration months to check (default 2), plus All Months
 *   --as=admin|dealer|both   whose view to check (default both)
 *   --headed                 show the browser window
 *
 * Needs the app (npm run dev) and the backend running, and in .env.local:
 *   CHECK_APP_URL            default http://localhost:3000
 *   CHECK_ADMIN_USER / CHECK_ADMIN_PASSWORD
 *                            the admin login: views every dealer's data (all schemes)
 *   CHECK_DEALER_LOGINS      "fps:password,fps:password": dealers whose own login
 *                            is checked too (with their Profile scheme choice)
 *   CHECK_BACKEND_ENV        path of the backend's .env, for SUPABASE_URL and
 *                            SUPABASE_SERVICE_ROLE_KEY (default ../fps-manager-ration-backend/.env)
 *   CHECK_CHROME_PATH        a Chrome/Chromium to drive (found by itself when left out)
 *
 * The database is only read. In the browser the script only opens pages,
 * picks months and switches tabs; it never presses a button that saves.
 */
import { config } from "dotenv";
import fs from "fs";
import os from "os";
import path from "path";
import { chromium, type Page } from "playwright-core";
import * as X from "./expected";
import * as UI from "./ui";

config({ path: path.resolve(process.cwd(), ".env.local") });
config({ path: path.resolve(process.cwd(), process.env.CHECK_BACKEND_ENV || "../fps-manager-ration-backend/.env") });

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const APP = (process.env.CHECK_APP_URL || "http://localhost:3000").replace(/\/$/, "");
const MONTHS = Math.max(1, Number(arg("months") || 2));
const AS = (arg("as") || "both") as "admin" | "dealer" | "both";
const ONLY = arg("dealer")?.split(",").filter(Boolean) ?? null;

// ---------------------------------------------------------------- database (read only)

async function rows<T>(table: string, query: string): Promise<T[]> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not found (see CHECK_BACKEND_ENV)");
  const out: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${url}/rest/v1/${table}?${query}&limit=1000&offset=${offset}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`);
    const page = (await res.json()) as T[];
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

interface DealerRow { fps_id: string; username: string; display_name: string | null; visible_schemes: string[] | null }

// ---------------------------------------------------------------- comparing

interface Result { where: string; what: string; expected: unknown; shown: unknown }
const results: { checks: number; diffs: Result[] } = { checks: 0, diffs: [] };

const fmt = (v: unknown) => (typeof v === "number" ? String(X.round(v)) : JSON.stringify(v));
function same(where: string, what: string, expected: unknown, shown: unknown) {
  results.checks++;
  const ok =
    typeof expected === "number" && typeof shown === "number"
      ? Math.abs(expected - shown) < 0.01
      : JSON.stringify(expected) === JSON.stringify(shown);
  if (!ok) results.diffs.push({ where, what, expected, shown });
}
function sameItems(where: string, what: string, expected: Record<string, number>, shown: Record<string, number>) {
  for (const k of Array.from(new Set([...Object.keys(expected), ...Object.keys(shown)]))) {
    same(where, `${what} ${k}`, expected[k] ?? 0, shown[k] ?? 0);
  }
}

// ---------------------------------------------------------------- browser

function chromePath(): string {
  if (process.env.CHECK_CHROME_PATH) return process.env.CHECK_CHROME_PATH;
  const candidates: string[] = [];
  const pw = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".cache"), "ms-playwright");
  if (fs.existsSync(pw)) {
    for (const d of fs.readdirSync(pw).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
      candidates.push(path.join(pw, d, "chrome-win64", "chrome.exe"), path.join(pw, d, "chrome-linux", "chrome"));
    }
  }
  candidates.push(
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  );
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("No Chrome/Chromium found: set CHECK_CHROME_PATH");
  return found;
}

// ---------------------------------------------------------------- one dealer, one viewer

interface Viewer { kind: "admin" | "dealer"; user: string; password: string; visible: string[] }

async function checkDealer(page: Page, dealer: DealerRow, viewer: Viewer, data: Awaited<ReturnType<typeof loadDealer>>) {
  const fps = dealer.fps_id;
  const tag = (m: string) => `${fps} · ${viewer.kind === "admin" ? "admin view" : "own login"} · ${m === "ALL" ? "All Months" : m}`;
  const { list } = X.dealerCards(data.cards, data.tx, fps);
  const listed = X.cardsInSchemes(list, viewer.visible);
  const txVis = X.inSchemes(data.tx, data.cards, viewer.visible);

  const where = await UI.shownFps(page);
  same(tag("-"), "dealer on screen", fps, where);
  if (where !== fps) return;

  const cust = await UI.readCustomers(page);
  same(tag("-"), "Customers › Active", listed.filter((c) => !c.disabled).length, cust.active);
  same(tag("-"), "Customers › Registered", listed.length, cust.registered);

  for (const month of data.months) {
    const t = tag(month);
    const txP = month === "ALL" ? txVis : txVis.filter((x) => X.rationMonthOf(x) === month);
    process.stdout.write(`   ${t} …`);

    // Dashboard
    const expDash = X.dashboardFigures(txP, listed);
    const dash = await UI.readDashboard(page, month);
    for (const k of Object.keys(expDash) as (keyof X.DashboardFigures)[]) same(t, `Dashboard › ${k}`, expDash[k], dash[k]);

    // Transactions
    const expTiles = X.tiles(txP);
    const tx = await UI.readTransactions(page, month);
    same(t, "Transactions › transactions", expTiles.transactions, tx.transactions);
    same(t, "Transactions › families", expTiles.families, tx.families);
    same(t, "Transactions › amount", expTiles.amount, tx.amount);
    sameItems(t, "Transactions › item", expTiles.items, tx.items);

    // Reports › Daily Summary
    const expDaily = X.dailySummary(txP);
    const daily = await UI.readDailySummary(page, APP, month);
    if (!daily) same(t, "Daily Summary › table", "shown", "missing");
    else {
      same(t, "Daily Summary › item columns", Object.keys(expDaily.total.items).sort(), [...daily.itemColumns].sort());
      same(t, "Daily Summary › dates", Object.keys(expDaily.rows).sort(), Object.keys(daily.rows).sort());
      for (const [day, e] of Object.entries(expDaily.rows)) {
        const s = daily.rows[day];
        if (!s) continue;
        same(t, `Daily Summary › ${day} txns`, e.transactions, s.transactions);
        same(t, `Daily Summary › ${day} families`, e.families, s.families);
        same(t, `Daily Summary › ${day} amount`, e.amount, s.amount);
        sameItems(t, `Daily Summary › ${day}`, e.items, s.items);
      }
      same(t, "Daily Summary › TOTAL txns", expDaily.total.transactions, daily.total?.transactions ?? null);
      same(t, "Daily Summary › TOTAL families", expDaily.total.families, daily.total?.families ?? null);
      same(t, "Daily Summary › TOTAL amount", expDaily.total.amount, daily.total?.amount ?? null);
      sameItems(t, "Daily Summary › TOTAL", expDaily.total.items, daily.total?.items ?? {});
    }

    // Reports › Pending List
    same(t, "Pending List › count", list.length === 0 ? "no list" : expDash.notTaken, await UI.readPending(page, APP, month));

    // Reports › Multiple Transactions
    const expMulti = X.multiTransactions(txP);
    const multi = await UI.readMulti(page, APP, month);
    same(t, "Multiple › transactions", expMulti.transactions, multi.transactions);
    same(t, "Multiple › families", expMulti.families, multi.families);
    same(t, "Multiple › families label", expMulti.months > 1 ? "Family-months" : "Families", multi.familiesLabel);
    same(t, "Multiple › single", expMulti.single, multi.single);
    same(t, "Multiple › multi", expMulti.multi, multi.multi);
    same(t, "Multiple › extra", expMulti.extra, multi.extra);
    if (expMulti.months > 1) same(t, "Multiple › different families", expMulti.distinctFamilies, multi.distinctFamilies);

    if (month !== "ALL") {
      const register = X.registerLedger(data.register.get(month) ?? []);
      // Reports › Goshwara › Daily Goshwara (every scheme: it is a stock register)
      const monthAll = data.tx.filter((x) => X.rationMonthOf(x) === month);
      const expG = X.dailyGoshwara(monthAll, register, data.start.get(month) ?? null);
      const g = await UI.readDailyGoshwara(page, APP, month);
      if (!g) same(t, "Daily Goshwara › table", "shown", "missing");
      else {
        same(t, "Daily Goshwara › card qty", expG.cards, g.cards);
        for (const [item, s] of Object.entries(g.items)) {
          const e = expG.items[item] ?? { start: 0, given: 0, remain: 0 };
          same(t, `Daily Goshwara › ${item} start`, e.start, s.start);
          same(t, `Daily Goshwara › ${item} given`, e.given, s.given);
          same(t, `Daily Goshwara › ${item} remain`, e.remain, s.remain);
        }
      }

      // Inventory (only items the government register has; others come from SCM)
      if (Object.keys(register).length > 0) {
        const inv = await UI.readInventory(page, month);
        if (!inv) same(t, "Inventory › ledger", "shown", "missing");
        else {
          for (const [item, e] of Object.entries(register)) {
            const s = inv.rows[item];
            if (!s) { same(t, `Inventory › ${item}`, "row shown", "missing"); continue; }
            same(t, `Inventory › ${item} allotted`, e.allotted, s.allotted);
            same(t, `Inventory › ${item} opening`, e.opening, s.opening);
            same(t, `Inventory › ${item} received`, e.received, s.received);
            same(t, `Inventory › ${item} distributed`, e.issued, s.distributed);
            same(t, `Inventory › ${item} closing`, e.closing, s.closing);
          }
        }
      }
    }
    process.stdout.write(" done\n");
  }
}

async function loadDealer(fps: string) {
  const tx = await rows<X.TxRow>(
    "transactions",
    `fps_id=eq.${fps}&select=src_no,scheme,date,year,month,wheat,rice,sugar,jowar,saree,amount,portability,extra_items,row_key&order=row_key`
  );
  const cards = await rows<X.CardRow>(
    "customers",
    `fps_id=eq.${fps}&select=src_no,scheme,scheme_name,disabled,source_fps_id,portal_synced_at&order=src_no`
  );
  const monthsWithData = Array.from(new Set(tx.map(X.rationMonthOf))).sort().reverse();
  const months = [...monthsWithData.slice(0, MONTHS), "ALL"];
  const register = new Map<string, X.RegisterRow[]>();
  const start = new Map<string, X.StartEntries>();
  for (const m of months.filter((m) => m !== "ALL")) {
    const [y, mm] = m.split("-");
    register.set(m, await rows<X.RegisterRow>("gov_stock_register", `fps_id=eq.${fps}&year=eq.${y}&month=eq.${parseInt(mm, 10)}&select=*`));
    const saved = await rows<{ entries: X.StartEntries }>("goshwara_start_stock", `fps_id=eq.${fps}&year=eq.${y}&month=eq.${parseInt(mm, 10)}&select=entries`);
    if (saved[0]?.entries) start.set(m, saved[0].entries);
  }
  return { tx, cards, months, register, start };
}

async function main() {
  const dealers = (await rows<DealerRow>("users", "role=eq.dealer&active=eq.true&select=fps_id,username,display_name,visible_schemes&order=fps_id"))
    .filter((d) => !ONLY || ONLY.includes(d.fps_id));
  const dealerLogins = new Map(
    (process.env.CHECK_DEALER_LOGINS || "").split(",").map((s) => s.trim()).filter(Boolean)
      .map((s) => [s.slice(0, s.indexOf(":")), s.slice(s.indexOf(":") + 1)] as const)
  );
  const admin = process.env.CHECK_ADMIN_USER && process.env.CHECK_ADMIN_PASSWORD
    ? { user: process.env.CHECK_ADMIN_USER, password: process.env.CHECK_ADMIN_PASSWORD }
    : null;
  if (AS !== "dealer" && !admin) console.log("! CHECK_ADMIN_USER / CHECK_ADMIN_PASSWORD not set: admin views skipped");

  const browser = await chromium.launch({ executablePath: chromePath(), headless: !process.argv.includes("--headed") });
  const skipped: string[] = [];
  try {
    for (const dealer of dealers) {
      console.log(`\n▶ ${dealer.fps_id} ${dealer.display_name ?? ""}`);
      const data = await loadDealer(dealer.fps_id);
      console.log(`   ${data.tx.length} transactions, ${data.cards.length} cards in the database; months: ${data.months.join(", ")}`);
      const viewers: Viewer[] = [];
      if (AS !== "dealer" && admin) viewers.push({ kind: "admin", ...admin, visible: [] });
      if (AS !== "admin") {
        const pw = dealerLogins.get(dealer.fps_id) ?? dealerLogins.get(dealer.username);
        if (pw) viewers.push({ kind: "dealer", user: dealer.username, password: pw, visible: dealer.visible_schemes ?? [] });
        else skipped.push(dealer.fps_id);
      }
      for (const viewer of viewers) {
        const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
        const page = await context.newPage();
        page.setDefaultTimeout(120000);
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        try {
          await UI.login(page, APP, viewer.user, viewer.password);
          if (viewer.kind === "admin") await UI.viewDealer(page, dealer.fps_id);
          await checkDealer(page, dealer, viewer, data);
        } catch (e) {
          same(`${dealer.fps_id} · ${viewer.kind}`, "run", "finished", `stopped: ${(e as Error).message.split("\n")[0]}`);
        }
        for (const e of errors) same(`${dealer.fps_id} · ${viewer.kind}`, "page error", "none", e.slice(0, 200));
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  console.log(`\n${results.checks} checks, ${results.diffs.length} difference(s)`);
  for (const d of results.diffs) console.log(`  ✗ [${d.where}] ${d.what}: expected ${fmt(d.expected)}, shown ${fmt(d.shown)}`);
  if (skipped.length) console.log(`\n(own login not checked for ${skipped.join(", ")}: add it to CHECK_DEALER_LOGINS)`);
  process.exit(results.diffs.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
