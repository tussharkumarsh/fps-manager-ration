"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui";
import { CountUp, Ring, Segmented } from "@/components/ui/motion";
import { ShopTag } from "@/components/otherShops/ShopDialog";
import { useStore } from "@/store/useStore";
import { cn, formatMonth, formatNumber } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { FamilySummary, PastOtherShopFamily, SchemeCount } from "@/lib/familySummary";
import { orderedSchemes, schemeColor } from "@/lib/schemes";

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** Adds per-scheme counts together. */
const sumBy = (...counts: Record<string, number>[]) => {
  const out: Record<string, number> = {};
  for (const by of counts) for (const [k, v] of Object.entries(by)) out[k] = (out[k] ?? 0) + v;
  return out;
};

/** Every registered family, active and disabled (as on Customer Master). */
const allRegistered = (s: FamilySummary): SchemeCount => ({
  total: s.registered.total + s.disabledRegistered.total,
  phh: s.registered.phh + s.disabledRegistered.phh,
  aay: s.registered.aay + s.disabledRegistered.aay,
  by: sumBy(s.registered.by, s.disabledRegistered.by),
});

/** One line per scheme (PHH, AAY, NPH, …); with `of`, "count / of" and a bar. */
function SchemeRows({ count, of }: { count: SchemeCount; of?: SchemeCount }) {
  const schemes = orderedSchemes(of?.by ?? count.by, count.by);
  return (
    <div className="mt-3 space-y-2">
      {schemes.map((scheme) => {
        const n = count.by[scheme] ?? 0;
        const whole = of?.by[scheme] ?? 0;
        return (
          <div key={scheme}>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate font-medium text-gray-600">{scheme}</span>
              <span className="font-mono font-semibold text-gray-800 whitespace-nowrap">
                {formatNumber(n)}
                {of && <span className="font-normal text-gray-400"> / {formatNumber(whole)}</span>}
              </span>
            </div>
            {of && (
              <div className="mt-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                <div className={cn("bar-grow h-full rounded-full", schemeColor(scheme).bar)} style={{ width: `${pct(n, whole)}%` }} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Spells out how the family figures add up: every family served at this
 * shop is exactly one of own customer, disabled, other shop or own card
 * not in master; registered = active + disabled; and active = took ration
 * + not taken.
 */
function FamilyEquations({ s, fileMode }: { s: FamilySummary; fileMode: boolean }) {
  const { t } = useTranslation();
  const n = (v: number) => <b className="font-semibold text-gray-900">{formatNumber(v)}</b>;
  return (
    <details className="group mt-4 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
      <summary className="cursor-pointer select-none font-medium text-gray-500 hover:text-gray-700">
        {t("dashboard.showMath")}
      </summary>
      <div className="mt-2 space-y-1.5">
      <div>
        {n(s.servedByScheme.total)} {t("dashboard.eqServedAtShop")} ={" "}
        <span className="text-emerald-700">{n(s.collected.total)} {t("dashboard.eqMyCustomers")}</span>
        {" + "}<span className="text-amber-700">{n(s.disabledServed.total)} {t("dashboard.eqDisabled")}</span>
        {" + "}<span className="text-cyan-700">{n(s.otherShop.total)} {t("dashboard.eqOtherShop")}</span>
        {" + "}<span className="text-indigo-700">{n(s.unlisted.total)} {t(fileMode ? "dashboard.eqNotInFile" : "dashboard.eqNotInMaster")}</span>
      </div>
      <div>
        {n(allRegistered(s).total)} {t("dashboard.eqRegistered")} ={" "}
        <span className="text-gray-800">{n(s.registered.total)} {t("dashboard.eqActive")}</span>
        {" + "}<span className="text-amber-700">{n(s.disabledRegistered.total)} {t("dashboard.eqDisabled")}</span>
      </div>
      <div>
        {n(s.registered.total)} {t("dashboard.eqActive")} ={" "}
        <span className="text-emerald-700">{n(s.collected.total)} {t("dashboard.eqTook")}</span>
        {" + "}<span className="text-red-600">{n(s.pending.total)} {t("dashboard.eqNotTaken")}</span>
      </div>
      </div>
    </details>
  );
}

/**
 * Ration coverage: families that took ration here (own customers + disabled
 * cards still served + other-shop + own cards not in the latest file / master)
 * as a share of every registered family, drawn as a ring with the parts that make it up.
 */
function CoverageCard({ s, fileMode, dealersWithoutList }: { s: FamilySummary; fileMode: boolean; dealersWithoutList: string[] }) {
  const { t } = useTranslation();
  const registered = allRegistered(s).total;
  const took = s.collected.total + s.disabledServed.total + s.otherShop.total + s.unlisted.total;
  const value = registered > 0 ? (took / registered) * 100 : 0;
  const parts = [
    { label: t("dashboard.eqMyCustomers"), count: s.collected.total, bar: "bg-blue-500", ring: "stroke-blue-500" },
    // Shown only when some disabled card took ration, as in the sum below.
    ...(s.disabledServed.total > 0
      ? [{ label: t("dashboard.eqDisabled"), count: s.disabledServed.total, bar: "bg-amber-400", ring: "stroke-amber-400" }]
      : []),
    { label: t("dashboard.eqOtherShop"), count: s.otherShop.total, bar: "bg-cyan-400", ring: "stroke-cyan-400" },
    { label: t(fileMode ? "dashboard.eqNotInFile" : "dashboard.eqNotInMaster"), count: s.unlisted.total, bar: "bg-indigo-400", ring: "stroke-indigo-400" },
  ];
  return (
    <div className="glow mb-5 flex flex-wrap items-center gap-x-10 gap-y-6 rounded-2xl p-6 sm:p-8">
      <Ring parts={parts.map((p) => ({ key: p.label, share: registered > 0 ? p.count / registered : 0, className: p.ring }))}>
        <span className="text-3xl font-bold tracking-tight font-mono text-gray-900"><CountUp text={registered > 0 ? `${value.toFixed(2)}%` : "—"} /></span>
      </Ring>
      <div className="min-w-[240px] flex-1">
        <div className="text-2xl font-semibold tracking-tight text-gray-900">{t("dashboard.coverage")}</div>
        <div className="mt-1 text-sm text-gray-600">
          {registered > 0
            ? t("dashboard.coverageSub", { took: formatNumber(took), registered: formatNumber(registered) })
            : t("dashboard.coverageNoList")}
        </div>
        {dealersWithoutList.length > 0 && (
          <div className="mt-1 text-xs text-amber-700">
            {t("dashboard.coverageExcludes", { dealers: dealersWithoutList.join(", ") })}
          </div>
        )}
        <div className="stagger mt-5 flex flex-wrap gap-2 text-sm">
          {parts.map((p) => (
            <span key={p.label} className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3.5 py-1.5 text-gray-600 shadow-sm">
              <span className={cn("h-2.5 w-2.5 rounded-full", p.bar)} />
              {p.label} <b className="font-mono text-gray-900">{formatNumber(p.count)}</b>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

type ListTab = "pending" | "otherShop" | "unlisted" | "disabled";
/** "ALL" or one scheme name (PHH, AAY, NPH, …). */
type SchemeFilter = string;

export function FamilySummarySection({
  summary, coverage, dealersWithoutList, isAllMonths, monthCount, pastOtherShop, fileMode = false, children,
}: {
  summary: FamilySummary; isAllMonths: boolean; monthCount: number;
  /** The families the coverage percentage is about: `summary` without dealers that have no customer list. */
  coverage: FamilySummary;
  dealersWithoutList: string[];
  /** Other shops' families that came before but not in this period; listed under Not Taken, never counted in it. */
  pastOtherShop: PastOtherShopFamily[];
  /** The dealer's customers are his latest government file's cards. */
  fileMode?: boolean;
  /** Shown between the summary and the family lists (the dashboard puts stock there). */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const unlistedLabel = t(fileMode ? "dashboard.notInFileFamilies" : "dashboard.unlistedFamilies");
  const [tab, setTab] = useState<ListTab>("pending");
  const ownFps = useStore((st) => st.viewingDealer?.fpsId ?? st.settings.fpsId);
  const [schemeFilter, setSchemeFilter] = useState<SchemeFilter>("ALL");
  const [expanded, setExpanded] = useState(false);

  const s = summary;
  const totalServed = s.servedByScheme.total;
  // Scheme buttons over the family lists: every scheme in this summary.
  const listSchemes = useMemo(
    () => orderedSchemes(s.servedByScheme.by, s.registered.by, s.disabledRegistered.by, Object.fromEntries(pastOtherShop.map((f) => [f.scheme, 1]))),
    [s, pastOtherShop]
  );
  const pickedScheme = schemeFilter === "ALL" || listSchemes.includes(schemeFilter) ? schemeFilter : "ALL";

  // Other-shop families per home shop, most families first.
  const otherShopsByHome = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of s.otherShopFamilies) m.set(f.homeFps, (m.get(f.homeFps) || 0) + 1);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [s]);

  const rows = useMemo(() => {
    const keep = (scheme: string) => pickedScheme === "ALL" || scheme === pickedScheme;
    if (tab === "pending") {
      return s.pendingCustomers.filter((c) => keep(c.scheme)).map((c) => ({
        key: c.srcNo, name: c.name, srcNo: c.srcNo, scheme: c.scheme, extra: c.mobile || "",
      }));
    }
    if (tab === "otherShop") {
      return s.otherShopFamilies.filter((f) => keep(f.scheme)).map((f) => ({
        key: f.srcNo, name: f.name || "—", srcNo: f.srcNo, scheme: f.scheme,
        extra: `${f.transactions} ${t("dashboard.txns")}`, shop: f.homeFps,
      }));
    }
    if (tab === "unlisted") {
      return s.unlistedFamilies.filter((f) => keep(f.scheme)).map((f) => ({
        key: f.srcNo, name: f.name || "—", srcNo: f.srcNo, scheme: f.scheme,
        extra: `${f.transactions} ${t("dashboard.txns")}`, shop: "",
      }));
    }
    return s.disabledFamilies.filter((f) => keep(f.scheme)).map((f) => ({
      key: f.customer.srcNo, name: f.customer.name, srcNo: f.customer.srcNo, scheme: f.scheme,
      extra: `${f.transactions} ${t("dashboard.txns")}${f.customer.disabledReason ? ` · ${f.customer.disabledReason}` : ""}`,
    }));
  }, [s, tab, pickedScheme, t]);

  const pastRows = tab === "pending" ? pastOtherShop.filter((f) => pickedScheme === "ALL" || f.scheme === pickedScheme) : [];

  const LIMIT = 24;
  const visible = expanded ? rows : rows.slice(0, LIMIT);

  const tabs: { key: ListTab; label: string; count: number; tone: string }[] = [
    { key: "pending", label: t("dashboard.notTaken"), count: s.pending.total, tone: "text-red-600" },
    { key: "otherShop", label: t("dashboard.otherShopFamilies"), count: s.otherShop.total, tone: "text-cyan-700" },
    { key: "unlisted", label: unlistedLabel, count: s.unlisted.total, tone: "text-indigo-700" },
    { key: "disabled", label: t("dashboard.disabledFamilies"), count: s.disabledServed.total, tone: "text-amber-700" },
  ];
  const rowTone: Record<ListTab, string> = {
    pending: "bg-red-50", otherShop: "bg-cyan-50", unlisted: "bg-indigo-50", disabled: "bg-amber-50",
  };

  const openList = (next: ListTab) => {
    setTab(next);
    setExpanded(false);
    document.getElementById("family-lists")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <>
      <div className="card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h3 className="section-title">{t("dashboard.familySummary")}</h3>
          <div className="text-xs text-gray-500">
            {t("dashboard.familiesServed", { count: formatNumber(totalServed) })} ·{" "}
            {t("dashboard.transactionsCount", { count: formatNumber(s.transactions) })}
          </div>
        </div>

        <CoverageCard s={coverage} fileMode={fileMode} dealersWithoutList={dealersWithoutList} />

        {/* The three figures a dealer looks at first */}
        <div className="stagger grid grid-cols-1 md:grid-cols-3 gap-4">
          <FigureBox label={t("dashboard.registeredFamilies")} value={allRegistered(s).total}
            sub={t("dashboard.activeAndDisabled", {
              active: formatNumber(s.registered.total), disabled: formatNumber(s.disabledRegistered.total),
            })}>
            <SchemeRows count={allRegistered(s)} />
          </FigureBox>
          <FigureBox label={t("dashboard.tookRation")} value={s.collected.total} tone="text-emerald-700"
            sub={t("dashboard.ofActivePct", {
              count: formatNumber(s.registered.total), pct: pct(s.collected.total, s.registered.total),
            })}>
            <SchemeRows count={s.collected} of={s.registered} />
          </FigureBox>
          <FigureBox label={t("dashboard.notTaken")} value={s.pending.total} tone="text-red-600"
            sub={`${pct(s.pending.total, s.registered.total)}% · ${t("dashboard.seeList")}`}
            onClick={() => openList("pending")} active={tab === "pending"}>
            <SchemeRows count={s.pending} of={s.registered} />
            {pastOtherShop.length > 0 && (
              <div className="mt-3 text-xs text-cyan-800">{t("dashboard.pastOtherShopMore", { count: formatNumber(pastOtherShop.length) })}</div>
            )}
          </FigureBox>
        </div>

        {/* Others served at this shop: small, each opens its list */}
        <div className="mt-7">
          <div className="text-sm font-medium text-gray-600 mb-2">{t("dashboard.alsoServed")}</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {([
              { key: "otherShop", label: t("dashboard.otherShopFamilies"), sub: t("dashboard.otherShopSub"), count: s.otherShop.total, dot: "bg-cyan-500" },
              { key: "unlisted", label: unlistedLabel, sub: t(fileMode ? "dashboard.notInFileSub" : "dashboard.unlistedSub"), count: s.unlisted.total, dot: "bg-indigo-500" },
              { key: "disabled", label: t("dashboard.disabledFamilies"), sub: t("dashboard.disabledSub"), count: s.disabledServed.total, dot: "bg-amber-500" },
            ] as const).map((x) => (
              <button key={x.key} onClick={() => openList(x.key)} title={x.sub}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition hover:bg-gray-50",
                  tab === x.key ? "border-blue-300 bg-blue-50/40" : "border-gray-100"
                )}>
                <span className="flex min-w-0 items-center gap-2">
                  <span className={cn("h-2 w-2 flex-shrink-0 rounded-full", x.dot)} />
                  <span className="truncate text-xs text-gray-700">{x.label}</span>
                </span>
                <span className="font-mono text-sm font-semibold text-gray-900">{formatNumber(x.count)}</span>
              </button>
            ))}
          </div>
        </div>

        <FamilyEquations s={s} fileMode={fileMode} />

        {isAllMonths && monthCount > 1 && (
          <p className="mt-3 text-xs text-gray-500">{t("dashboard.allMonthsNote")}</p>
        )}
      </div>

      {children}

      <div id="family-lists" className="card p-5 scroll-mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap gap-1.5">
            {tabs.map((tb) => (
              <button key={tb.key} onClick={() => { setTab(tb.key); setExpanded(false); }}
                className={cn(
                  "rounded-full px-3.5 py-2 text-xs font-medium transition-colors",
                  tab === tb.key ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                )}>
                {tb.label}
                <span className={cn("ml-1.5 font-mono", tab === tb.key ? "text-white/80" : tb.tone)}>{formatNumber(tb.count)}</span>
              </button>
            ))}
          </div>
          <Segmented value={pickedScheme} onChange={(f) => { setSchemeFilter(f); setExpanded(false); }}
            options={["ALL", ...listSchemes].map((f) => ({ value: f, label: f === "ALL" ? t("dashboard.all") : f }))} />
        </div>

        {/* Other-shop families: which shops they belong to */}
        {tab === "otherShop" && otherShopsByHome.length > 0 && (
          <div className="mb-4 rounded-xl bg-gray-50 px-3 py-2.5">
            <div className="text-xs font-medium text-gray-500 mb-1.5">{t("dashboard.homeShops")}</div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
              {otherShopsByHome.map(([fps, count]) => (
                <span key={fps || "unknown"} className="inline-flex items-center gap-1.5">
                  <ShopTag fps={fps} className="text-left text-cyan-800" />
                  <span className="font-mono text-gray-500">{formatNumber(count)}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {rows.length === 0 ? (
          <div className="text-center text-xs text-gray-400 py-6">{t("dashboard.noneHere")}</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
            {visible.map((r) => (
              <div key={r.key} className="lift rounded-xl bg-gray-50 px-3 py-2.5 text-xs">
                <div className="flex justify-between items-center gap-2">
                  <span className="font-medium text-gray-900 truncate">{r.name}</span>
                  <Badge text={r.scheme} />
                </div>
                <div className="flex justify-between gap-2 mt-0.5 text-gray-500">
                  <span className="font-mono">{r.srcNo}</span>
                  {r.extra && <span className="truncate text-right">{r.extra}</span>}
                </div>
                {"shop" in r && (
                  // Wraps rather than truncates: a long shop name must stay readable.
                  <div className="mt-1 break-words text-cyan-800">
                    {r.shop
                      ? <ShopTag fps={String(r.shop)} className="min-w-0 text-left" />
                      : <span className="text-indigo-700">{t("reports.ownShop")} · <span className="font-mono">{ownFps}</span></span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {rows.length > LIMIT && (
          <button onClick={() => setExpanded((v) => !v)} className="mt-3 text-xs font-medium text-blue-600 hover:underline">
            {expanded ? t("dashboard.showLess") : t("dashboard.showAll", { count: formatNumber(rows.length) })}
          </button>
        )}

        {pastRows.length > 0 && (
          <div className="mt-6">
            <h4 className="text-sm font-semibold text-gray-900">
              {t("dashboard.pastOtherShop")} <span className="ml-1 font-mono text-cyan-700">{formatNumber(pastRows.length)}</span>
            </h4>
            <p className="mb-3 mt-0.5 text-xs text-gray-500">{t("dashboard.pastOtherShopSub")}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
              {pastRows.map((f) => (
                <div key={f.srcNo} className="lift rounded-xl bg-cyan-50/60 px-3 py-2.5 text-xs">
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-medium text-gray-900 truncate">{f.name || "—"}</span>
                    <Badge text={f.scheme} />
                  </div>
                  <div className="flex justify-between gap-2 mt-0.5 text-gray-500">
                    <span className="font-mono">{f.srcNo}</span>
                    <span className="truncate text-right">{f.mobile}</span>
                  </div>
                  <div className="mt-1 text-gray-600">{t("dashboard.lastTookHere", { month: f.lastMonth, count: f.months })}</div>
                  <div className="mt-1 break-words text-cyan-800"><ShopTag fps={f.homeFps} className="min-w-0 text-left" /></div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

/** One headline family figure; clickable when it opens a list. */
function FigureBox({ label, value, sub, tone, onClick, active, children }: {
  label: string; value: number; sub?: string; tone?: string;
  onClick?: () => void; active?: boolean; children?: ReactNode;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick}
      className={cn(
        "stat-tile lift text-left",
        active && "ring-2 ring-blue-300"
      )}>
      <div className="text-sm text-gray-600">{label}</div>
      <div className={cn("mt-1 text-4xl font-bold tracking-tight font-mono", tone ?? "text-gray-900")}><CountUp text={formatNumber(value)} /></div>
      {sub && <div className="mt-0.5 text-xs text-gray-400">{sub}</div>}
      {children}
    </Tag>
  );
}


export function MonthWiseFamilyTable({
  rows, selected, onSelect, fileMode = false,
}: {
  rows: { month: string; summary: FamilySummary }[];
  selected: string;
  onSelect: (month: string) => void;
  fileMode?: boolean;
}) {
  const { t } = useTranslation();
  const th = "px-3 py-2 text-right font-semibold whitespace-nowrap";
  const td = "px-3 py-2 text-right font-mono whitespace-nowrap";
  return (
    <div className="card p-5">
      <h3 className="section-title">{t("dashboard.monthWise")}</h3>
      <p className="text-xs text-gray-400 mt-0.5 mb-3">{t("dashboard.monthWiseNote")}</p>
      <div className="overflow-x-auto -mx-5 px-5">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-gray-50 text-gray-500">
              <th className="px-3 pt-2 text-left font-semibold" rowSpan={2}>{t("dashboard.month")}</th>
              <th className={cn(th, "text-center text-gray-700 border-b border-gray-200")} colSpan={5}>
                {t("dashboard.servedAtShop")}
              </th>
              <th className="w-3" rowSpan={2} />
              <th className={cn(th, "text-center text-gray-700 border-b border-gray-200")} colSpan={4}>
                {t("dashboard.masterGroup")}
              </th>
            </tr>
            <tr className="bg-gray-50 text-gray-500 border-b border-gray-200">
              <th className={cn(th, "text-gray-800")}>{t("dashboard.total")}</th>
              <th className={cn(th, "text-emerald-700")}>= {t("dashboard.myCustomers")}</th>
              <th className={cn(th, "text-amber-700")}>+ {t("dashboard.disabledShort")}</th>
              <th className={cn(th, "text-cyan-700")}>+ {t("dashboard.otherShopShort")}</th>
              <th className={cn(th, "text-indigo-700")}>+ {t(fileMode ? "dashboard.notInFileShort" : "dashboard.notInMasterShort")}</th>
              <th className={th}>{t("dashboard.registeredShort")}</th>
              <th className={cn(th, "text-gray-800")}>{t("dashboard.activeShort")}</th>
              <th className={cn(th, "text-emerald-700")}>= {t("dashboard.tookRation")}</th>
              <th className={cn(th, "text-red-600")}>+ {t("dashboard.notTaken")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ month, summary: s }) => {
              const split = (c: SchemeCount) => orderedSchemes(c.by).map((k) => `${k} ${c.by[k]}`).join(" · ");
              return (
                <tr key={month} onClick={() => onSelect(month)}
                  className={cn(
                    "border-b border-gray-100 cursor-pointer hover:bg-blue-50/60",
                    month === selected && "bg-blue-50"
                  )}>
                  <td className="px-3 py-2 font-medium text-gray-800 whitespace-nowrap">{formatMonth(month)}</td>
                  <td className={cn(td, "font-semibold text-gray-900")} title={split(s.servedByScheme)}>
                    {formatNumber(s.servedByScheme.total)}
                  </td>
                  <td className={cn(td, "text-emerald-700")} title={split(s.collected)}>{formatNumber(s.collected.total)}</td>
                  <td className={td} title={split(s.disabledServed)}>{formatNumber(s.disabledServed.total)}</td>
                  <td className={td} title={split(s.otherShop)}>{formatNumber(s.otherShop.total)}</td>
                  <td className={td} title={split(s.unlisted)}>{formatNumber(s.unlisted.total)}</td>
                  <td />
                  <td className={td} title={split(allRegistered(s))}>{formatNumber(allRegistered(s).total)}</td>
                  <td className={cn(td, "text-gray-800")} title={split(s.registered)}>{formatNumber(s.registered.total)}</td>
                  <td className={cn(td, "text-emerald-700")} title={split(s.collected)}>
                    {formatNumber(s.collected.total)}
                    <span className="ml-1 text-gray-400">{pct(s.collected.total, s.registered.total)}%</span>
                  </td>
                  <td className={cn(td, "font-semibold text-red-600")} title={split(s.pending)}>{formatNumber(s.pending.total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
