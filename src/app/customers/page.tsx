"use client";

import { CountUp } from "@/components/ui/motion";
import NavIcon from "@/components/layout/NavIcon";
import { useState, useMemo, useRef, Fragment } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { Badge, EmptyState, MonthFilter, Pagination } from "@/components/ui";
import { DisableCustomerDialog, EditMobileDialog } from "@/components/customers/CustomerDialogs";
import { useBeneficiaryImports } from "@/hooks/useBeneficiaryImports";
import { usePatchCustomer } from "@/hooks/usePatchCustomer";
import { cn, formatNumber, formatDate, formatMonth, getCurrentMonth, getDistinctMonths, periodLabel, groupBy, lastDispatchedMonth, rationMonth } from "@/lib/utils";
import { apiFetch } from "@/lib/apiFetch";
import { withView } from "@/lib/viewParam";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { Customer, FamilyMember, Transaction } from "@/types";
import { ShopTag } from "@/components/otherShops/ShopDialog";
import { useOtherShops } from "@/store/useOtherShops";
import { homeFpsOf, shopDisplayName } from "@/lib/otherShops";
import { customerMasterCards, hiddenFromMaster, isOwnCard } from "@/lib/familySummary";
import { isNotInLatestFile, latestBySource } from "@/lib/fpsSummary";
import { inVisibleSchemes, schemeOf } from "@/lib/schemes";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import SchemeFilterNote from "@/components/schemes/SchemeFilterNote";
import { itemLabel, itemsIn, sumItems } from "@/lib/commodities";

const PAGE_SIZE = 25;

/** In the admin all-dealers list each card also names its dealer. */
type CustomerWithDealer = Customer & { dealerName?: string; fpsId?: string };

/**
 * The FPS a card belongs to, from the latest of its transactions whose
 * portability column names another shop ("" = this shop's own card).
 */
function latestHomeFps(txns: Transaction[]): string {
  let home = "";
  let at = "";
  for (const t of txns) {
    const fps = homeFpsOf(t);
    if (fps && t.date >= at) {
      home = fps;
      at = t.date;
    }
  }
  return home;
}

export default function CustomersPage() {
  const { data: session } = useSession();
  const { t } = useTranslation();
  const { customers: masterCustomers, transactions, importCustomers, addCustomer, deleteCustomer, viewingDealer, settings, setCustomers } = useStore();
  const dealerFpsId = viewingDealer?.fpsId ?? settings.fpsId;
  const isAdmin = session?.role === "admin";
  const readOnly = isAdmin;
  const showDealerColumn = isAdmin && !viewingDealer;
  const patchCustomer = usePatchCustomer();
  // Schemes picked in Profile; empty = show every scheme.
  const { schemes: visibleSchemes } = useSchemePrefs();
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [newSrc, setNewSrc] = useState("");
  const [newName, setNewName] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [cardFilter, setCardFilter] = useState<
    "all" | "active" | "disabled" | "otherShop" | "unlisted" | "otherFps" | "notInLatest"
  >("all");
  // Latest beneficiary-file upload per source FPS (the FPS-wise summary).
  const { imports, reload: loadImports } = useBeneficiaryImports(viewingDealer?.fpsId);
  const { byFps: shopsByFps, directory: shopDirectory } = useOtherShops();
  const [disableTarget, setDisableTarget] = useState<Customer | null>(null);
  const [mobileTarget, setMobileTarget] = useState<Customer | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // The month the figures are for; who the customers are never depends on it.
  const [monthFilter, setMonthFilter] = useState("ALL");
  const monthOptions = useMemo(() => getDistinctMonths(transactions), [transactions]);
  const scopedTransactions = useMemo(
    () => (monthFilter === "ALL" ? transactions : transactions.filter((tx) => rationMonth(tx) === monthFilter)),
    [transactions, monthFilter]
  );
  const allTxnsBySrcNo = useMemo(() => groupBy(transactions, (tx) => tx.srcNo), [transactions]);
  const txnsBySrcNo = useMemo(() => groupBy(scopedTransactions, (tx) => tx.srcNo), [scopedTransactions]);

  // A dealer sees only the master cards with at least one transaction in
  // the database; cards that never took ration are left out of the list and
  // every count. Until transactions load there is nothing to check against,
  // so the full master shows. The admin's all-dealers view is every
  // dealer's list put together the same way.
  const registeredCustomers = useMemo(
    () => customerMasterCards(masterCustomers, transactions, showDealerColumn ? null : dealerFpsId),
    [showDealerColumn, masterCustomers, transactions, dealerFpsId]
  );
  // Only the schemes picked in Profile are listed and counted.
  const allCustomers = useMemo(
    () => registeredCustomers.filter((c) => inVisibleSchemes(c, visibleSchemes)),
    [registeredCustomers, visibleSchemes]
  );
  const hidden = showDealerColumn
    ? { count: 0, mode: "transactions" as const }
    : hiddenFromMaster(masterCustomers, transactions, dealerFpsId);
  // With the dealer's own government file uploaded, his customers are that
  // file's cards; master cards outside it are listed under "not in your
  // latest file" instead.
  const fileMode = hidden.mode === "file";

  // Cards from another FPS's beneficiary file: kept for names, never counted.
  const otherFpsCards = useMemo(
    () => (showDealerColumn ? [] : masterCustomers.filter((c) => !isOwnCard(c, dealerFpsId) && inVisibleSchemes(c, visibleSchemes))),
    [showDealerColumn, masterCustomers, dealerFpsId, visibleSchemes]
  );
  // Own cards (that took ration) missing from their FPS's latest uploaded file.
  const notInLatestCards = useMemo(() => {
    const latest = latestBySource(imports);
    return allCustomers.filter((c) => isNotInLatestFile(c, latest, dealerFpsId));
  }, [allCustomers, imports, dealerFpsId]);

  // Families that took ration here but aren't in Customer Master, built
  // from their transactions: other shops' cards (portability names another
  // FPS), and this shop's own cards missing from the master ("Self").
  const { otherShopFamilies, unlistedCards } = useMemo(() => {
    // Every registered card counts as "in the master", whatever its scheme.
    const master = new Set(registeredCustomers.map((c) => c.srcNo));
    // Another FPS's uploaded file may hold the card: its name, members and
    // file details come from there (transactions carry no name).
    const fullCard = new Map(masterCustomers.map((c) => [c.srcNo, c]));
    const other: (Customer & { notInMaster: true })[] = [];
    const unlisted: (Customer & { notInMaster: true })[] = [];
    for (const [srcNo, txns] of Array.from(txnsBySrcNo.entries())) {
      if (master.has(srcNo)) continue;
      const latest = txns.reduce((max, t) => (t.date > max.date ? t : max));
      const card = fullCard.get(srcNo);
      const row = {
        ...card,
        srcNo,
        name: card?.name || latest.customerName || "",
        scheme: card?.scheme ?? latest.scheme,
        notInMaster: true as const,
      };
      (latestHomeFps(allTxnsBySrcNo.get(srcNo) ?? txns) ? other : unlisted).push(row);
    }
    const bySrc = (a: Customer, b: Customer) => a.srcNo.localeCompare(b.srcNo);
    const shown = (rows: (Customer & { notInMaster: true })[]) => rows.filter((c) => inVisibleSchemes(c, visibleSchemes)).sort(bySrc);
    return { otherShopFamilies: shown(other), unlistedCards: shown(unlisted) };
  }, [registeredCustomers, masterCustomers, txnsBySrcNo, allTxnsBySrcNo, visibleSchemes]);

  const customers = useMemo<(Customer & { notInMaster?: boolean })[]>(() => {
    if (cardFilter === "active") return allCustomers.filter((c) => !c.disabled);
    if (cardFilter === "disabled") return allCustomers.filter((c) => c.disabled);
    if (cardFilter === "otherShop") return otherShopFamilies;
    if (cardFilter === "unlisted") return unlistedCards;
    if (cardFilter === "otherFps") return otherFpsCards;
    if (cardFilter === "notInLatest") return notInLatestCards;
    return allCustomers;
  }, [allCustomers, cardFilter, otherShopFamilies, unlistedCards, otherFpsCards, notInLatestCards]);
  const disabledCount = useMemo(() => allCustomers.filter((c) => c.disabled).length, [allCustomers]);
  const activeCount = allCustomers.length - disabledCount;
  // Active customers who took anything in the selected month (the current
  // one while all months are shown), and over the period shown.
  const tookMonth = monthFilter === "ALL" ? getCurrentMonth() : monthFilter;
  const activeWhoTook = useMemo(() => {
    const count = (txns: Transaction[]) => {
      const took = new Set(txns.map((tx) => tx.srcNo));
      return allCustomers.filter((c) => !c.disabled && took.has(c.srcNo)).length;
    };
    return { month: count(transactions.filter((tx) => rationMonth(tx) === tookMonth)), period: count(scopedTransactions) };
  }, [allCustomers, transactions, scopedTransactions, tookMonth]);

  const customerStats = useMemo(() => {
    return customers.map((c) => {
      const txns = txnsBySrcNo.get(c.srcNo) ?? [];
      const allTxns = allTxnsBySrcNo.get(c.srcNo) ?? [];
      const homeFps = latestHomeFps(allTxns);
      // A card from another FPS's uploaded file belongs to that shop, even
      // before (or without) taking ration here.
      const otherFps = !showDealerColumn && !isOwnCard(c, dealerFpsId);
      return {
        ...c,
        homeFps,
        otherFps,
        /** The shop the card belongs to: from its transactions, else its file; "" for this shop. */
        shopFps: homeFps || (otherFps ? c.sourceFpsId ?? "" : ""),
        txnCount: txns.length,
        /** Per item key, whatever items the card took (see lib/commodities). */
        itemTotals: sumItems(txns),
        takenItems: itemsIn(txns),
        totalAmount: txns.reduce((s, t) => s + t.amount, 0),
        lastDispatched: lastDispatchedMonth(allTxns) || "—",
      };
    });
  }, [customers, txnsBySrcNo, allTxnsBySrcNo, showDealerColumn, dealerFpsId]);

  const filtered = useMemo(() => {
    if (!search) return customerStats;
    const q = search.toLowerCase();
    return customerStats.filter(
      (c) =>
        c.srcNo.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (!!c.shopFps &&
          (c.shopFps.includes(q) || shopDisplayName(c.shopFps, shopsByFps, shopDirectory).toLowerCase().includes(q)))
    );
  }, [customerStats, search, shopsByFps, shopDirectory]);

  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  // Family members aren't in the customer list (it would be several MB);
  // a card's members are read when its row is first opened.
  const [membersByCard, setMembersByCard] = useState<Record<string, FamilyMember[] | "loading" | "error">>({});
  const memberKey = (c: CustomerWithDealer) => `${c.fpsId ?? viewingDealer?.fpsId ?? ""}:${c.srcNo}`;
  const loadMembers = async (c: CustomerWithDealer) => {
    const key = memberKey(c);
    const current = membersByCard[key];
    if (current && current !== "error") return;
    setMembersByCard((m) => ({ ...m, [key]: "loading" }));
    try {
      const res = await apiFetch(
        withView(`/api/customers/members?srcNo=${encodeURIComponent(c.srcNo)}`, c.fpsId ?? viewingDealer?.fpsId)
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed");
      setMembersByCard((m) => ({ ...m, [key]: data.members as FamilyMember[] }));
    } catch {
      setMembersByCard((m) => ({ ...m, [key]: "error" }));
    }
  };

  const toggleExpanded = (c: CustomerWithDealer) => {
    const opening = !expanded.has(c.srcNo);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(c.srcNo)) next.delete(c.srcNo);
      else next.add(c.srcNo);
      return next;
    });
    if (opening && !c.members?.length) loadMembers(c);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    setImportResult("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await apiFetch("/api/import-customers", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (data.success && data.format === "beneficiary_drilldown") {
        setImportResult(t("customers.importMerged", {
          fps: data.meta.sourceFpsId, name: data.meta.sourceFpsName,
          count: formatNumber(data.count), updated: formatNumber(data.updatedCards),
          added: formatNumber(data.newCards), missing: formatNumber(data.missingCards),
        }));
        // Show what was stored (the merge), not the parsed file.
        const fresh = await apiFetch("/api/customers");
        const stored = await fresh.json();
        if (fresh.ok && stored.success) setCustomers(stored.customers);
        loadImports();
      } else if (data.success) {
        importCustomers(data.customers);
        setImportResult(`Imported ${data.count} customers from "${data.sheetName}"`);
      } else {
        setImportResult(`Error: ${data.error}`);
      }
    } catch (err) {
      setImportResult(`Import failed: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleAddCustomer = async () => {
    if (readOnly || !newSrc || !newName) return;
    const srcNo = newSrc.trim();
    const name = newName.trim();
    try {
      const res = await apiFetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ srcNo, name }),
      });
      if (!res.ok) return;
      addCustomer({ srcNo, name });
      setNewSrc("");
      setNewName("");
      setShowAdd(false);
    } catch {
      // Non-fatal — local state stays unchanged so the form can be retried.
    }
  };

  type CardFilter = typeof cardFilter;
  const pickFilter = (f: CardFilter) => { setCardFilter(f); setPage(0); };
  const filterPills: { key: CardFilter; label: string; count: number; hint?: string; tone?: string }[] = [
    { key: "all", label: t("customers.registered"), count: allCustomers.length },
    { key: "active", label: t("customers.active"), count: activeCount },
    { key: "disabled", label: t("customers.disabledCustomers"), count: disabledCount, tone: "text-red-600" },
    ...(!showDealerColumn ? [
      { key: "otherShop" as const, label: t("customers.otherShopFamilies"), count: otherShopFamilies.length, hint: t("customers.otherShopSub") },
      {
        key: "unlisted" as const,
        label: t(fileMode ? "dashboard.notInFileFamilies" : "dashboard.unlistedFamilies"),
        count: unlistedCards.length,
        hint: t(fileMode ? "dashboard.notInFileSub" : "customers.unlistedSub"),
        tone: "text-violet-600",
      },
    ] : []),
    ...(!showDealerColumn && otherFpsCards.length > 0
      ? [{ key: "otherFps" as const, label: t("customers.otherFpsCards"), count: otherFpsCards.length, hint: t("customers.otherFpsCardsSub") }]
      : []),
    ...(!showDealerColumn && !fileMode && imports.length > 0
      ? [{ key: "notInLatest" as const, label: t("customers.notInLatestFile"), count: notInLatestCards.length, hint: t("customers.notInLatestSub"), tone: "text-amber-600" }]
      : []),
  ];
  const activeHint = filterPills.find((p) => p.key === cardFilter)?.hint;
  const coverage = activeCount > 0 ? (activeWhoTook.period / activeCount) * 100 : null;
  const monthPct = activeCount > 0 ? (activeWhoTook.month / activeCount) * 100 : 0;
  const colCount = showDealerColumn ? 13 : 12;
  const importFailed = importResult.startsWith("Error") || importResult.startsWith("Import failed");

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex justify-between items-start flex-wrap gap-3">
        <div className="max-w-3xl">
          <h1 className="page-title">{t("customers.title")}</h1>
          <p className="text-sm text-gray-500 mt-1">{t("customers.subtitle")}</p>
        </div>
        {!readOnly && (
          <div className="flex gap-2">
            <button onClick={() => setShowAdd(!showAdd)} className="btn-secondary">
              {showAdd ? t("common.cancel") : t("customers.addCustomer")}
            </button>
            <label className={cn("btn-primary cursor-pointer", importing && "opacity-50 pointer-events-none")}>
              {importing ? t("customers.importing") : t("customers.importExcel")}
              <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
                onChange={handleImport} disabled={importing} />
            </label>
          </div>
        )}
      </div>

      {readOnly && (
        <div className="px-4 py-3 rounded-xl text-sm bg-amber-50 text-amber-800">
          {viewingDealer
            ? t("common.readOnlyBanner", { name: viewingDealer.displayName })
            : t("common.readOnlyCollective")}
        </div>
      )}

      {importResult && (
        <div className={cn("flex items-start justify-between gap-3 px-4 py-3 rounded-xl text-sm",
          importFailed ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700")}>
          <span>{importFailed ? "✕" : "✓"} {importResult}</span>
          <button onClick={() => setImportResult("")} className="opacity-60 hover:opacity-100" aria-label={t("common.cancel")}>✕</button>
        </div>
      )}

      {/* Add customer form */}
      {showAdd && (
        <div className="card p-4">
          <h3 className="section-title mb-3">{t("customers.addNewCustomer")}</h3>
          <div className="flex gap-3 items-end flex-wrap">
            <div className="flex-1 min-w-[180px]">
              <label className="text-xs font-medium text-gray-500 block mb-1">{t("customers.srcNoLabel")}</label>
              <input value={newSrc} onChange={(e) => setNewSrc(e.target.value)}
                placeholder="272004850xxx" className="input-field" />
            </div>
            <div className="flex-1 min-w-[180px]">
              <label className="text-xs font-medium text-gray-500 block mb-1">{t("customers.customerNameLabel")}</label>
              <input value={newName} onChange={(e) => setNewName(e.target.value)}
                placeholder="CUSTOMER NAME" className="input-field" />
            </div>
            <button onClick={handleAddCustomer} className="btn-primary" disabled={!newSrc || !newName}>
              {t("common.add")}
            </button>
          </div>
        </div>
      )}

      {/* Summary */}
      <div className="card grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-gray-100">
        <div className="p-4">
          <div className="text-xs text-gray-500">{t("customers.active")}</div>
          <div className="mt-1 text-2xl font-semibold font-mono text-gray-900">
            <CountUp text={formatNumber(activeCount)} />
            <span className="text-sm font-normal text-gray-400"> / {formatNumber(allCustomers.length)}</span>
          </div>
          <div className="mt-1 text-xs text-gray-500">
            {disabledCount > 0 ? <span className="text-red-600">{formatNumber(disabledCount)} {t("customers.disabledCustomers").toLowerCase()}</span> : t("customers.registered")}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-gray-500">{t("customers.tookThisMonth", { month: formatMonth(tookMonth) })}</div>
          <div className="mt-1 text-2xl font-semibold font-mono text-gray-900">
            <CountUp text={formatNumber(activeWhoTook.month)} />
            <span className="text-sm font-normal text-gray-400"> / {formatNumber(activeCount)}</span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-gray-100 overflow-hidden">
            <div className="bar-grow h-full bg-emerald-500" style={{ width: `${monthPct}%` }} />
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-gray-500">{t("customers.coverage")} · {periodLabel(monthFilter, t("dashboard.allMonths"))}</div>
          <div className="mt-1 text-2xl font-semibold font-mono text-gray-900"><CountUp text={coverage === null ? "—" : `${coverage.toFixed(1)}%`} /></div>
          <div className="mt-1 text-xs text-gray-500">{t("customers.coverageSub")}</div>
        </div>
      </div>

      {hidden.count > 0 && (
        <p className="text-xs text-gray-500">
          {t(fileMode ? "customers.hiddenNotInFile" : "customers.hiddenNoTxn", { count: formatNumber(hidden.count) })}
        </p>
      )}
      <SchemeFilterNote />

      {/* Customer list */}
      {customers.length === 0 && cardFilter === "all" ? (
        <EmptyState
          icon="customers"
          title={t("customers.noCustomersTitle")}
          description={t("customers.noCustomersDesc")}
        />
      ) : (
        <div className="card overflow-hidden">
          {/* Filters */}
          <div className="p-4 space-y-3 border-b border-gray-100">
            <div className="flex flex-wrap gap-1.5">
              {filterPills.map((p) => (
                <button key={p.key} onClick={() => pickFilter(p.key)} title={p.hint}
                  className={cn(
                    "pill",
                    cardFilter === p.key ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  )}>
                  {p.label}
                  <span className={cn("ml-1.5 font-mono", cardFilter === p.key ? "text-white/80" : p.tone ?? "text-gray-400")}>
                    {formatNumber(p.count)}
                  </span>
                </button>
              ))}
            </div>
            {activeHint && <p className="text-xs text-gray-500">{activeHint}</p>}
            <div className="flex justify-between items-center gap-3 flex-wrap">
              <input
                placeholder={t("customers.searchPlaceholder")}
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                className="input-field sm:w-80"
              />
              <div className="flex items-center gap-3">
                <span className="text-xs text-gray-500">{formatNumber(filtered.length)} {t("customers.records")}</span>
                <MonthFilter value={monthFilter} onChange={(v) => { setMonthFilter(v); setPage(0); }}
                  options={monthOptions} allLabel={t("dashboard.allMonths")} />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="table-head">
                  <th className="px-2 py-2.5 w-8"></th>
                  {showDealerColumn && <th className="px-3 py-2.5 text-left whitespace-nowrap">{t("customers.dealer")}</th>}
                  <th className="px-3 py-2.5 text-left whitespace-nowrap">{t("customers.rationCardNo")}</th>
                  <th className="px-3 py-2.5 text-left whitespace-nowrap">{t("customers.familyHead")}</th>
                  <th className="px-3 py-2.5 text-left whitespace-nowrap">{t("customers.scheme")}</th>
                  <th className="px-3 py-2.5 text-left whitespace-nowrap">{t("customers.status")}</th>
                  <th className="px-3 py-2.5 text-left whitespace-nowrap">{t("customers.homeShop")}</th>
                  <th className="px-3 py-2.5 text-left whitespace-nowrap">{t("customers.mobile")}</th>
                  <th className="px-3 py-2.5 text-left whitespace-nowrap">{t("customers.lastDispatched")}</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">{t("customers.txns")}</th>
                  <th className="px-3 py-2.5 text-left whitespace-nowrap">{t("customers.rationTaken")}</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">₹</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">{t("customers.action")}</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((c) => {
                  const dealer = c as CustomerWithDealer;
                  const isOpen = expanded.has(c.srcNo);
                  const loaded = c.members?.length ? c.members : membersByCard[memberKey(dealer)];
                  const members = Array.isArray(loaded) ? loaded : [];
                  const memberTotal = c.memberCount || c.members?.length || 0;
                  const taken = c.takenItems;
                  return (
                    <Fragment key={`${dealer.dealerName || ""}-${c.srcNo}`}>
                      <tr
                        className={cn(
                          "border-b border-gray-100 cursor-pointer transition-colors hover:bg-blue-50/40",
                          isOpen && "bg-blue-50/40",
                          c.disabled && "opacity-60"
                        )}
                        onClick={() => toggleExpanded(dealer)}
                      >
                        <td className="px-2 py-2.5 text-center">
                          <span className={cn("inline-block text-xs text-gray-400 transition-transform", isOpen && "rotate-90")}>▶</span>
                        </td>
                        {showDealerColumn && (
                          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-gray-600">{dealer.dealerName || "—"}</td>
                        )}
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="font-mono text-xs text-gray-900">{c.srcNo}</div>
                          {c.sNo != null && <div className="text-xs text-gray-400">{t("customers.sNo")} {c.sNo}</div>}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="text-gray-900 font-medium">{c.name || "—"}</div>
                          <div className="text-xs text-gray-400">
                            {[c.areaType, memberTotal ? `${memberTotal} ${t("customers.members").toLowerCase()}` : ""].filter(Boolean).join(" · ") || " "}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {readOnly || c.notInMaster ? (
                            schemeOf(c) ? <Badge text={schemeOf(c)} /> : <span className="text-xs text-gray-400">{t("customers.otherScheme")}</span>
                          ) : (
                            <select
                              value={c.scheme || ""}
                              onChange={(e) => patchCustomer(c.srcNo, { scheme: e.target.value } as Partial<Customer>)}
                              className="input-field text-xs py-1 w-28"
                            >
                              <option value="">{c.schemeName && c.schemeName !== "PHH" && c.schemeName !== "AAY" ? c.schemeName : t("customers.otherScheme")}</option>
                              <option value="PHH">PHH</option>
                              <option value="AAY">AAY</option>
                            </select>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-xs">
                          {c.notInMaster
                            ? <Badge text={t("customers.notInMaster")} />
                            : c.disabled
                              ? <span title={c.disabledReason || ""}><Badge text={t("customers.disabled")} variant="error" /></span>
                              : <span className="text-gray-600">{c.status || "—"}</span>}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-xs" onClick={(e) => e.stopPropagation()}>
                          {c.shopFps
                            ? <ShopTag fps={c.shopFps} className="text-cyan-800" />
                            : <span className="text-gray-400">{t("reports.ownShop")}</span>}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1.5">
                            <span className={cn("font-mono text-xs", c.mobile ? "text-gray-700" : "text-gray-300")}>{c.mobile || "—"}</span>
                            {!readOnly && !c.notInMaster && (
                              <button
                                onClick={() => setMobileTarget(c)}
                                className="-my-2 rounded-full p-2.5 text-xs text-gray-400 hover:bg-gray-100 hover:text-blue-600"
                                title={t("customers.editMobile")}
                                aria-label={t("customers.editMobile")}
                              >
                                <NavIcon name="edit" className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-xs text-gray-600">{c.lastDispatched}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs">{c.txnCount}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-xs text-gray-600">
                          {taken.length === 0 ? <span className="text-gray-300">—</span> : taken.map((key, k) => (
                            <span key={key}>
                              {k > 0 && <span className="text-gray-300"> · </span>}
                              {itemLabel(key, t)} <b className="font-mono text-gray-800">{formatNumber(c.itemTotals[key])}</b>
                            </span>
                          ))}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs">{c.totalAmount ? formatNumber(c.totalAmount) : "—"}</td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {!readOnly && c.notInMaster && !c.homeFps && (
                            <button
                              onClick={() => {
                                setNewSrc(c.srcNo);
                                setNewName(c.name || "");
                                setShowAdd(true);
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              className="rounded-full bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
                            >
                              + {t("customers.addToMaster")}
                            </button>
                          )}
                          {!readOnly && !c.notInMaster && (
                            <div className="-mr-2 flex items-center justify-end gap-1">
                              {c.disabled ? (
                                <button onClick={() => patchCustomer(c.srcNo, { disabled: false, disabledReason: "", disabledAt: "" })}
                                  className="rounded-full px-2.5 py-2 text-xs font-medium text-emerald-600 hover:bg-emerald-50 hover:text-emerald-800">
                                  {t("customers.enable")}
                                </button>
                              ) : c.otherFps ? null : (
                                // Disabling marks this shop's own card inactive; another FPS's card isn't one.
                                <button onClick={() => setDisableTarget(c)}
                                  className="rounded-full px-2.5 py-2 text-xs font-medium text-gray-500 hover:bg-amber-50 hover:text-amber-700">
                                  {t("customers.disable")}
                                </button>
                              )}
                              <button onClick={async () => {
                                if (!confirm(`Delete ${c.name}?`)) return;
                                const res = await apiFetch(`/api/customers?srcNo=${encodeURIComponent(c.srcNo)}`, { method: "DELETE" });
                                if (res.ok) deleteCustomer(c.srcNo);
                              }} className="rounded-full px-2.5 py-2 text-xs font-medium text-gray-400 hover:bg-red-50 hover:text-red-600">
                                {t("common.delete")}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-gray-50/70 border-b border-gray-100">
                          <td colSpan={colCount} className="px-6 py-4">
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                              <Detail label={t("customers.sourceFps")}>
                                {c.sourceFpsId && c.sourceFpsId !== dealerFpsId
                                  ? <span onClick={(e) => e.stopPropagation()}><ShopTag fps={c.sourceFpsId} className="text-cyan-800" /></span>
                                  : c.sourceFpsId ? t("customers.ownFps") : "—"}
                              </Detail>
                              <Detail label={t("customers.areaType")}>{c.areaType || "—"}</Detail>
                              <Detail label={t("customers.updated")}>{c.portalSyncedAt ? formatDate(c.portalSyncedAt) : "—"}</Detail>
                              <Detail label={t("customers.approvalDate")}>{c.approvalDate || "—"}</Detail>
                              <Detail label={t("customers.approvedBy")}>{c.approvedBy || "—"}</Detail>
                              <Detail label={t("customers.fileMobile")}>{c.portalMobile || "—"}</Detail>
                            </div>
                            {c.disabled && c.disabledReason && (
                              <div className="mt-3 text-xs text-red-700">{t("customers.disabled")}: {c.disabledReason}</div>
                            )}

                            <div className="mt-4 text-xs font-semibold text-gray-500 mb-2">
                              {t("customers.familyMembers")} ({members.length || memberTotal})
                            </div>
                            {loaded === "loading" && <div className="text-xs text-gray-400 py-2">…</div>}
                            {loaded === "error" && (
                              <button onClick={() => loadMembers(dealer)} className="text-xs text-red-600 hover:underline py-2">
                                {t("customers.membersLoadFailed")}
                              </button>
                            )}
                            {!loaded && memberTotal === 0 && <div className="text-xs text-gray-400">—</div>}
                            {members.length > 0 && (
                              <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                                <table className="w-full border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-gray-50 text-gray-500">
                                      <th className="px-3 py-2 text-left whitespace-nowrap">#</th>
                                      <th className="px-3 py-2 text-left whitespace-nowrap">Name</th>
                                      <th className="px-3 py-2 text-left whitespace-nowrap">Relation</th>
                                      <th className="px-3 py-2 text-right whitespace-nowrap">Age</th>
                                      <th className="px-3 py-2 text-left whitespace-nowrap">Gender</th>
                                      <th className="px-3 py-2 text-left whitespace-nowrap">UID</th>
                                      <th className="px-3 py-2 text-left whitespace-nowrap">Mobile</th>
                                      <th className="px-3 py-2 text-left whitespace-nowrap">Member ID</th>
                                      <th className="px-3 py-2 text-left whitespace-nowrap">Father / Mother</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {members.map((m, mi) => (
                                      <tr key={mi} className="border-t border-gray-100">
                                        <td className="px-3 py-2 font-mono text-gray-500">{m.msNo}</td>
                                        <td className="px-3 py-2">
                                          <div className="text-gray-900">{m.nameEng}{m.hofn && <span className="ml-1 text-gray-400">({m.hofn})</span>}</div>
                                          {m.nameLL && <div className="text-gray-500">{m.nameLL}</div>}
                                        </td>
                                        <td className="px-3 py-2">{m.relation ? <Badge text={m.relation} /> : "—"}</td>
                                        <td className="px-3 py-2 text-right font-mono">{m.age || "—"}</td>
                                        <td className="px-3 py-2">{m.gender || "—"}</td>
                                        <td className="px-3 py-2 font-mono">{m.uid || "—"}</td>
                                        <td className="px-3 py-2 font-mono">{m.mobile || "—"}</td>
                                        <td className="px-3 py-2 font-mono">{m.memberId || "—"}</td>
                                        <td className="px-3 py-2 text-gray-600">
                                          {[m.fatherName, m.motherName].filter(Boolean).join(" / ") || "—"}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                {paged.length === 0 && (
                  <tr>
                    <td colSpan={colCount} className="px-4 py-12 text-center text-gray-400">
                      {t("customers.noRecordsFound")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 pb-3">
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </div>
      )}

      {disableTarget && <DisableCustomerDialog customer={disableTarget} onClose={() => setDisableTarget(null)} />}
      {mobileTarget && <EditMobileDialog customer={mobileTarget} onClose={() => setMobileTarget(null)} />}
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-gray-400">{label}</div>
      <div className="font-medium text-gray-800 break-words">{children}</div>
    </div>
  );
}
