"use client";

import { CountUp } from "@/components/ui/motion";
import { useMemo, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { cn, getMonthName } from "@/lib/utils";
import { customerMasterCards } from "@/lib/familySummary";
import { apiFetch } from "@/lib/apiFetch";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { inVisibleSchemes, transactionsInSchemes } from "@/lib/schemes";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import SchemeFilterNote from "@/components/schemes/SchemeFilterNote";

type Scope = "transactions" | "customers" | "inventory" | "all";

export default function SettingsPage() {
  const { data: session, status } = useSession();
  const { t } = useTranslation();
  const { settings, updateSettings, transactions, customers, syncLogs, viewingDealer } = useStore();
  const [dangerMessage, setDangerMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [dangerBusy, setDangerBusy] = useState<Scope | null>(null);

  // Data overview: what is loaded now (every dealer, or the dealer being
  // viewed), counted as Customer Master counts it, and also the schemes
  // picked in Profile.
  const { schemes: visibleSchemes } = useSchemePrefs();
  const overviewFpsId = session?.role === "admin" && !viewingDealer ? null : viewingDealer?.fpsId ?? settings.fpsId;
  const overview = useMemo(() => {
    const mine = customerMasterCards(customers, transactions, overviewFpsId);
    if (visibleSchemes.length === 0) return { transactions: transactions.length, customers: mine.length, scheme: null };
    return {
      transactions: transactions.length,
      customers: mine.length,
      scheme: {
        transactions: transactionsInSchemes(transactions, customers, visibleSchemes).length,
        customers: mine.filter((c) => inVisibleSchemes(c, visibleSchemes)).length,
      },
    };
  }, [customers, transactions, overviewFpsId, visibleSchemes]);

  if (status === "loading") return null;
  if (session?.role !== "admin") {
    return (
      <div className="p-6">
        <div className="card p-6 max-w-md text-sm text-gray-600">{t("settings.adminOnly")}</div>
      </div>
    );
  }

  // The deletes below and the FPS rows always concern the signed-in account
  // (the server takes the FPS from the session), never the dealer being viewed.
  const loginFpsId = session.fpsId || "—";
  const loginDistCode = session.distCode || "—";

  /** Runs one server-side delete after a confirm; `after` updates what this browser holds. */
  const runDelete = async (scope: Scope, confirmText: string, url: string, done: string, after: () => void) => {
    if (!confirm(confirmText)) return;
    setDangerBusy(scope);
    setDangerMessage(null);
    try {
      const res = await apiFetch(url, { method: "DELETE" });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed");
      after();
      if (scope !== "all") setDangerMessage({ ok: true, text: done });
      // A factory reset reloads the page; its button stays busy until then.
      if (scope !== "all") setDangerBusy(null);
    } catch (err) {
      setDangerMessage({ ok: false, text: err instanceof Error ? err.message : "Failed" });
      setDangerBusy(null);
    }
  };

  const actions: { scope: Scope; label: string; desc: string; run: () => void }[] = [
    {
      scope: "transactions", label: t("sync.clearAllTransactions"), desc: t("settings.clearTransactionsDesc"),
      run: () => runDelete("transactions", t("settings.confirmClearTxns"), "/api/transactions/all", t("settings.clearedTxns"),
        () => useStore.getState().clearTransactions()),
    },
    {
      scope: "customers", label: t("dealers.clearAllCustomers"), desc: t("settings.clearCustomersDesc"),
      run: () => runDelete("customers", t("settings.confirmClearCustomers"), "/api/customers?all=true", t("settings.clearedCustomers"),
        () => useStore.getState().setCustomers([])),
    },
    {
      scope: "inventory", label: t("dealers.clearInventory"), desc: t("settings.clearInventoryDesc"),
      run: () => runDelete("inventory", t("settings.confirmClearInventory"), "/api/inventory", t("settings.clearedInventory"),
        () => { useStore.getState().setInventoryItems([]); useStore.getState().setInventoryLedger([]); }),
    },
    {
      scope: "all", label: t("settings.factoryReset"), desc: t("settings.factoryResetDesc"),
      run: () => runDelete("all", t("settings.confirmReset"), "/api/reset-all", "",
        () => { localStorage.removeItem("fps-manager-storage"); window.location.reload(); }),
    },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-3xl">
      <div>
        <h1 className="page-title">{t("settings.title")}</h1>
        <p className="text-sm text-gray-500 mt-1">{t("settings.subtitle")}</p>
        <SchemeFilterNote className="mt-1" />
      </div>

      {/* Shop details */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-4 border-b border-gray-100">
          <h3 className="section-title">{t("settings.fpsConfiguration")}</h3>
          <span className="text-xs text-gray-400">{t("settings.autoSaved")}</span>
        </div>
        <div className="p-5 space-y-4">
          <Field label={t("settings.fpsName")}>
            <input value={settings.fpsName || ""} onChange={(e) => updateSettings({ fpsName: e.target.value })}
              placeholder="My Fair Price Shop" className="input-field" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label={t("settings.defaultMonth")}>
              <select value={settings.month} onChange={(e) => updateSettings({ month: e.target.value })} className="input-field">
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>{getMonthName(i + 1)}</option>
                ))}
              </select>
            </Field>
            <Field label={t("settings.defaultYear")}>
              <input value={settings.year} inputMode="numeric" onChange={(e) => updateSettings({ year: e.target.value })} className="input-field" />
            </Field>
          </div>
        </div>
        <dl className="divide-y divide-gray-100 border-t border-gray-100 text-sm">
          {[
            { label: t("sync.fpsIdLabel"), value: loginFpsId },
            { label: t("sync.districtCodeLabel"), value: loginDistCode },
          ].map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-4 px-5 py-3">
              <dt className="text-gray-500">{r.label} <span className="text-xs text-gray-400">{t("sync.fromLogin")}</span></dt>
              <dd className="font-mono text-gray-900">{r.value || "—"}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Data overview */}
      <div className="card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4">
          <span className="text-sm font-semibold text-gray-900">{t("settings.dataOverview")}</span>
          <span className="text-xs text-gray-500">
            {viewingDealer ? `${viewingDealer.displayName} · FPS ${viewingDealer.fpsId}` : t("settings.overviewAllDealers")}
          </span>
        </div>
        <div className="grid grid-cols-3 divide-x divide-gray-100">
          {[
            { label: t("nav.transactions"), value: overview.transactions, inSchemes: overview.scheme?.transactions },
            { label: t("nav.customers"), value: overview.customers, inSchemes: overview.scheme?.customers },
            { label: t("settings.syncLogs"), value: syncLogs.length, inSchemes: undefined },
          ].map((x) => (
            <div key={x.label} className="p-5">
              <div className="text-xs text-gray-500">{x.label}</div>
              <div className="mt-1 text-2xl font-semibold font-mono text-gray-900"><CountUp text={x.value.toLocaleString("en-IN")} /></div>
              {x.inSchemes !== undefined && (
                <div className="mt-1 text-xs text-gray-500 truncate" title={t("sync.inYourSchemes", { schemes: visibleSchemes.join(", ") })}>
                  {visibleSchemes.join(", ")}: <b className="font-mono text-gray-700">{x.inSchemes.toLocaleString("en-IN")}</b>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* About: developer detail, folded away */}
      <details className="card group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
          <div>
            <div className="text-sm font-semibold text-gray-900">{t("settings.techStack")}</div>
            <div className="text-xs text-gray-500 mt-0.5">{t("settings.techStackSub")}</div>
          </div>
          <span className="text-xs text-gray-400 transition-transform group-open:rotate-180">▾</span>
        </summary>
        <div className="flex flex-wrap gap-2 px-5 pb-5">
          {[
            "Next.js 16 + TypeScript",
            "Express + Node.js (Backend API)",
            "Supabase (PostgreSQL)",
            "NextAuth.js",
            "Tailwind CSS",
            "Recharts",
            "Zustand",
            "SheetJS (Excel import)",
            "jsPDF (PDF export)",
            "English / हिंदी / मराठी",
            "Vercel",
          ].map((tech) => (
            <span key={tech} className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-700">{tech}</span>
          ))}
        </div>
      </details>

      {/* Danger zone */}
      <div className="card overflow-hidden border border-red-100">
        <div className="px-5 py-4 border-b border-red-100 bg-red-50/50">
          <h3 className="text-sm font-semibold text-red-800">{t("settings.dangerZone")}</h3>
          <p className="text-xs text-red-700/80 mt-0.5">{t("settings.dangerZoneDesc", { fpsId: loginFpsId })}</p>
          {!viewingDealer && visibleSchemes.length > 0 && (
            <p className="text-xs font-medium text-red-800 mt-1">{t("settings.dangerAllSchemes")}</p>
          )}
        </div>
        {/* While a dealer is viewed, clearing here would only empty this browser's
            copy of his data: his own data is cleared from Dealers → Manage data. */}
        {viewingDealer ? (
          <div className="px-5 py-4 text-sm text-gray-600">
            {t("settings.dangerViewingDealer", { name: viewingDealer.displayName })}
          </div>
        ) : (
        <div className="divide-y divide-gray-100">
          {actions.map((a) => (
            <div key={a.scope} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <div className="min-w-0 max-w-lg">
                <div className="text-sm font-medium text-gray-900">{a.label}</div>
                <div className="text-xs text-gray-500">{a.desc}</div>
              </div>
              <button onClick={a.run} disabled={dangerBusy !== null}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-medium transition disabled:opacity-50",
                  a.scope === "all" ? "bg-red-600 text-white hover:bg-red-700" : "border border-red-200 text-red-700 hover:bg-red-50"
                )}>
                {dangerBusy === a.scope
                  ? a.scope === "all" ? t("settings.resetting") : t("settings.clearing")
                  : a.scope === "all" ? t("settings.factoryReset") : t("settings.clear")}
              </button>
            </div>
          ))}
        </div>
        )}
        {dangerMessage && (
          <div className={cn("mx-5 mb-4 px-3 py-2 rounded-lg text-sm", dangerMessage.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}>
            {dangerMessage.ok ? "✓" : "✕"} {dangerMessage.text}
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="text-xs font-medium text-gray-600 block mb-1">{label}</label>
      {children}
    </div>
  );
}
