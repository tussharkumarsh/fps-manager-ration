"use client";

import { CountUp } from "@/components/ui/motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { useOtherShops } from "@/store/useOtherShops";
import { ShopDialog } from "@/components/otherShops/ShopDialog";
import { ShopCard, type ShopCardData } from "@/components/otherShops/ShopCard";
import { useBeneficiaryImports } from "@/hooks/useBeneficiaryImports";
import { homeFpsOf, seenOtherShops } from "@/lib/otherShops";
import { inVisibleSchemes, transactionsInSchemes } from "@/lib/schemes";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import SchemeFilterNote from "@/components/schemes/SchemeFilterNote";
import { relevantShopIds } from "@/lib/shopCards";
import { myCustomers } from "@/lib/familySummary";
import { masterCountsBySource } from "@/lib/fpsSummary";
import { EmptyState } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";


const officeCodeOf = (fps: string) => fps.slice(0, 7);

/** The portal could not be reached (network/TLS failure, timeout or a 5xx). */
const PORTAL_DOWN = /failed to reach epos|fetch failed|timeout|timed out|status 5\d\d/i;

/** One office's result of "Fetch from portal"; `detail` is the technical error, shown on hover. */
type SyncLine = { code: string; ok: boolean; text: string; down?: boolean; detail?: string };

export default function OtherShopsPage() {
  const { t } = useTranslation();
  const { data: session } = useSession();
  const { settings, viewingDealer, transactions, customers } = useStore();
  const {
    shops, seen, directory, profiles, loading, error, readOnly, syncOffice, reloadDirectory, loadProfiles, saveProfiles,
  } = useOtherShops();
  const [uploading, setUploading] = useState(false);
  const [uploadLine, setUploadLine] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncLines, setSyncLines] = useState<SyncLine[]>([]);
  const [filter, setFilter] = useState<"all" | "missing" | "noPortal">("all");
  const aggregateMode = session?.role === "admin" && !viewingDealer;
  const ownFps = viewingDealer?.fpsId ?? settings.fpsId;

  const { imports } = useBeneficiaryImports(viewingDealer?.fpsId, !aggregateMode);

  // Schemes picked in Profile: families, transactions and master counts are
  // for those cards only. The list of shops itself stays whole.
  const { schemes: visibleSchemes } = useSchemePrefs();
  const schemeTxns = useMemo(
    () => transactionsInSchemes(transactions, customers, visibleSchemes),
    [transactions, customers, visibleSchemes]
  );
  const schemeCustomers = useMemo(
    () => customers.filter((c) => inVisibleSchemes(c, visibleSchemes)),
    [customers, visibleSchemes]
  );
  const schemeSeen = useMemo(
    () => (visibleSchemes.length === 0 ? seen : seenOtherShops(schemeTxns, customers, ownFps || undefined)),
    [visibleSchemes, seen, schemeTxns, customers, ownFps]
  );
  // The government's figures are split into AAY and PHH only: follow the
  // choice when it picks just one of them.
  const govSchemes = useMemo(() => {
    const picked = (["AAY", "PHH"] as const).filter((s) => visibleSchemes.includes(s));
    return picked.length === 1 ? [...picked] : undefined;
  }, [visibleSchemes]);

  // Shops related to this dealer — the only ones a shop report is kept for.
  const relevant = useMemo(
    () => relevantShopIds({
      seen: seen.map((x) => x.shopFpsId),
      saved: shops.map((x) => x.shopFpsId),
      ownFps,
      importSources: imports.map((i) => i.sourceFpsId),
    }),
    [seen, shops, ownFps, imports]
  );
  const relevantKey = Array.from(relevant).sort().join(",");
  useEffect(() => {
    if (!aggregateMode && relevant.size > 0) loadProfiles(Array.from(relevant));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aggregateMode, relevantKey]);

  // This dealer's own shop: his customers (his latest government file's
  // cards, as on Customer Master) and his own cards' transactions
  // (portability "Self").
  const ownActivity = useMemo(() => {
    let txns = 0;
    let last = "";
    for (const tx of schemeTxns) {
      if (homeFpsOf(tx)) continue;
      txns++;
      if (tx.date > last) last = tx.date;
    }
    const mine = myCustomers(customers, transactions, ownFps);
    const families = mine.filter((c) => inVisibleSchemes(c, visibleSchemes)).length;
    return { families, transactions: txns, lastDate: last };
  }, [schemeTxns, transactions, customers, visibleSchemes, ownFps]);

  // One card per shop: own shop first, then every other related shop.
  const cards = useMemo<ShopCardData[]>(() => {
    const savedMap = new Map(shops.map((x) => [x.shopFpsId, x]));
    const seenMap = new Map(schemeSeen.map((x) => [x.shopFpsId, x]));
    const uploadMap = new Map(imports.map((i) => [i.sourceFpsId, i]));
    const master = masterCountsBySource(schemeCustomers, imports, ownFps);
    const others = Array.from(relevant)
      .filter((id) => id !== ownFps)
      .map((id) => {
        const sn = seenMap.get(id);
        return {
          fps: id, own: false,
          families: sn?.families ?? 0, transactions: sn?.transactions ?? 0, lastDate: sn?.lastDate ?? "",
          saved: savedMap.get(id), portal: directory.get(id), report: profiles.get(id),
          upload: uploadMap.get(id), master: master.get(id),
        };
      })
      .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.fps.localeCompare(b.fps));
    const own: ShopCardData = {
      fps: ownFps, own: true, ...ownActivity,
      portal: directory.get(ownFps), report: profiles.get(ownFps),
      upload: uploadMap.get(ownFps), master: master.get(ownFps),
    };
    return ownFps ? [own, ...others] : others;
  }, [relevant, ownFps, schemeSeen, shops, directory, profiles, imports, schemeCustomers, ownActivity]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter((c) =>
      [
        c.fps, c.saved?.shopName, c.saved?.dealerName, c.saved?.mobile, c.saved?.altMobile, c.saved?.address, c.saved?.notes,
        c.portal?.ownerName, c.portal?.afsoName, c.report?.dealerName, c.report?.mobile, c.report?.village, c.report?.licenseNo,
        c.upload?.sourceFpsName,
      ].some((v) => (v || "").toLowerCase().includes(q))
    );
  }, [cards, query]);

  const ownCard = cards.find((c) => c.own);
  const otherCards = cards.filter((c) => !c.own);
  const savedCount = otherCards.filter((c) => c.saved).length;
  const unsaved = otherCards.length - savedCount;
  const notInPortal = otherCards.filter((c) => !c.portal).length;
  const withReport = otherCards.filter((c) => c.report).length;
  const shownOthers = filtered.filter((c) => !c.own && (
    filter === "missing" ? !c.saved : filter === "noPortal" ? !c.portal : true
  ));
  const showOwn = Boolean(ownCard && filter === "all" && filtered.includes(ownCard));

  // The portal lists shops per AFSO office (first 7 digits of the FPS number):
  // fetch the dealer's own office plus every office an other shop belongs to.
  const officeCodes = useMemo(() => {
    const set = new Set<string>();
    if (/^\d{12}$/.test(ownFps)) set.add(officeCodeOf(ownFps));
    for (const c of cards) if (/^\d{7,}$/.test(c.fps)) set.add(officeCodeOf(c.fps));
    return Array.from(set).sort();
  }, [cards, ownFps]);

  // A government "FPS Wise Scheme Wise UID Count" report: keep only the
  // shops related to this dealer.
  const uploadReport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || readOnly) return;
    setUploading(true);
    setUploadLine(null);
    try {
      const XLSX = await import("xlsx");
      const { isShopReport, parseShopReport } = await import("@/lib/shopReport");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      if (!isShopReport(wb)) throw new Error(t("otherShops.notShopReport"));
      const { meta, shops: all } = parseShopReport(wb);
      if (!meta) throw new Error(t("otherShops.notShopReport"));
      const mine = all.filter((x) => relevant.has(x.shopFpsId));
      const r = mine.length > 0 ? await saveProfiles(mine) : { saved: 0, skippedOlder: 0 };
      await loadProfiles(Array.from(relevant), true);
      setUploadLine({
        ok: true,
        text: t("otherShops.reportSaved", {
          tfso: meta.tfso || file.name, date: meta.updatedOn, saved: r.saved, total: all.length,
          unrelated: all.length - mine.length, older: r.skippedOlder,
        }),
      });
    } catch (err) {
      setUploadLine({ ok: false, text: err instanceof Error ? err.message : "Upload failed" });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const fetchFromPortal = async () => {
    if (syncing || readOnly) return;
    setSyncing(true);
    setSyncLines([]);
    const lines: SyncLine[] = [];
    for (const code of officeCodes) {
      try {
        const count = await syncOffice(code);
        lines.push({ code, ok: true, text: t("otherShops.officeFetched", { code, count }) });
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        const down = PORTAL_DOWN.test(detail);
        const changed = /non-JSON/i.test(detail);
        lines.push({
          code, ok: false, down, detail,
          text: t(down ? "otherShops.portalDown" : changed ? "otherShops.portalChanged" : "otherShops.fetchFailed", { code }),
        });
      }
      setSyncLines([...lines]);
    }
    // Every office failed because the portal is unreachable: say it once.
    if (lines.length > 1 && lines.every((l) => l.down)) {
      setSyncLines([{ code: "all", ok: false, down: true, detail: lines[0].detail, text: t("otherShops.portalDownAll") }]);
    }
    await reloadDirectory();
    setSyncing(false);
  };

  if (aggregateMode) {
    return (
      <div className="p-6">
        <h1 className="page-title mb-2">{t("otherShops.title")}</h1>
        <EmptyState icon="otherShops" title={t("otherShops.title")} description={t("otherShops.pickDealer")} />
      </div>
    );
  }

  const pct = otherCards.length ? Math.round((savedCount / otherCards.length) * 100) : 0;
  const filters: { key: typeof filter; label: string; count: number }[] = [
    { key: "all", label: t("otherShops.allShops"), count: otherCards.length },
    { key: "missing", label: t("otherShops.detailsMissing"), count: unsaved },
    { key: "noPortal", label: t("otherShops.notInPortal"), count: notInPortal },
  ];

  return (
    <div className="p-6 space-y-5 max-w-6xl">
      {/* Header */}
      <div className="flex justify-between items-start flex-wrap gap-3">
        <div className="max-w-2xl">
          <h1 className="page-title">{t("otherShops.title")}</h1>
          <p className="text-sm text-gray-500 mt-1">{t("otherShops.subtitle")}</p>
          <SchemeFilterNote className="mt-1" />
        </div>
        {!readOnly && (
          <button onClick={() => setEditing("")} className="btn-primary">+ {t("otherShops.addShop")}</button>
        )}
      </div>

      {/* Summary */}
      <div className="card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-gray-100">
        <div className="p-4">
          <div className="text-xs text-gray-500">{t("otherShops.otherShopsTotal")}</div>
          <div className="mt-1 text-2xl font-semibold font-mono text-gray-900"><CountUp text={otherCards.length} /></div>
        </div>
        <div className="p-4">
          <div className="text-xs text-gray-500">{t("otherShops.detailsSaved")}</div>
          <div className="mt-1 text-2xl font-semibold font-mono text-gray-900">
            <CountUp text={savedCount} /><span className="text-sm font-normal text-gray-400"> / {otherCards.length}</span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-gray-100 overflow-hidden">
            <div className="bar-grow h-full bg-emerald-500" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-gray-500">{t("otherShops.inPortal")}</div>
          <div className="mt-1 text-2xl font-semibold font-mono text-gray-900">
            <CountUp text={otherCards.length - notInPortal} /><span className="text-sm font-normal text-gray-400"> / {otherCards.length}</span>
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-gray-500">{t("otherShops.withReport")}</div>
          <div className="mt-1 text-2xl font-semibold font-mono text-gray-900">
            <CountUp text={withReport} /><span className="text-sm font-normal text-gray-400"> / {otherCards.length}</span>
          </div>
        </div>
      </div>

      {/* Update data: the dealer only; an admin views read-only. */}
      {!readOnly && (<div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-medium text-gray-900">{t("otherShops.updateData")}</div>
          <div className="text-xs text-gray-500">
            {notInPortal > 0 ? t("otherShops.notInPortalHint", { count: notInPortal }) : t("otherShops.updateDataHint")}
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={fetchFromPortal} disabled={syncing || officeCodes.length === 0}
            className="btn-secondary"
            title={t("otherShops.fetchHint", { codes: officeCodes.join(", ") })}>
            {syncing ? t("otherShops.fetching") : t("otherShops.fetchFromPortal")}
          </button>
          <label className={cn("btn-secondary cursor-pointer", uploading && "opacity-50 pointer-events-none")}
            title={t("otherShops.uploadReportHint")}>
            {uploading ? t("otherShops.uploading") : t("otherShops.uploadReport")}
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={uploadReport} disabled={uploading} />
          </label>
        </div>
        {(syncLines.length > 0 || uploadLine) && (
          <div className="w-full space-y-1 border-t border-gray-100 pt-3 text-xs">
            {syncLines.map((l) => (
              <div key={l.code} title={l.detail}
                className={l.ok ? "text-emerald-700" : l.down ? "text-amber-700" : "text-red-700"}>
                {l.ok ? "✓" : l.down ? "!" : "✕"} {l.text}
              </div>
            ))}
            {uploadLine && (
              <div className={uploadLine.ok ? "text-emerald-700" : "text-red-700"}>{uploadLine.ok ? "✓" : "✕"} {uploadLine.text}</div>
            )}
          </div>
        )}
      </div>)}

      {error && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button key={f.key} onClick={() => setFilter(f.key)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium transition",
                filter === f.key ? "bg-blue-600 text-white" : "bg-white text-gray-600 hover:bg-gray-100 shadow-sm"
              )}>
              {f.label} <span className={cn("ml-1 font-mono", filter === f.key ? "text-white/80" : "text-gray-400")}>{f.count}</span>
            </button>
          ))}
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("otherShops.search")}
          className="input-field sm:max-w-xs" />
      </div>

      {/* Shops */}
      {loading && cards.length === 0 ? (
        <div className="card p-10 text-center text-sm text-gray-400">…</div>
      ) : !showOwn && shownOthers.length === 0 ? (
        <div className="card p-10 text-center text-sm text-gray-400">{t("otherShops.noShops")}</div>
      ) : (
        <div className="space-y-4">
          {showOwn && ownCard && <ShopCard d={ownCard} readOnly={readOnly} schemes={govSchemes} />}
          {shownOthers.length > 0 && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {shownOthers.map((c) => (
                <ShopCard key={c.fps} d={c} readOnly={readOnly} schemes={govSchemes} onEdit={() => setEditing(c.fps)} />
              ))}
            </div>
          )}
        </div>
      )}

      {editing !== null && <ShopDialog shopFpsId={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
