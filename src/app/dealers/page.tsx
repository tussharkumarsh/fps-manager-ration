"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { apiFetch } from "@/lib/apiFetch";
import { useStore } from "@/store/useStore";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";
import DealerSchemes from "@/components/dealers/DealerSchemes";

interface DealerProfile {
  fpsId: string;
  distCode: string;
  username: string;
  displayName: string;
  role: "dealer" | "admin";
  createdAt: string;
  active: boolean;
  /** Schemes the account shows; none means every scheme. */
  visibleSchemes?: string[];
}

type ClearScope = "transactions" | "customers" | "inventory" | "all";
type Message = { ok: boolean; text: string };

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

export default function DealersPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const { t } = useTranslation();
  const setViewingDealer = useStore((s) => s.setViewingDealer);

  const [dealers, setDealers] = useState<DealerProfile[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ fpsId: "", distCode: "", username: "", password: "", displayName: "" });
  const [creating, setCreating] = useState(false);
  const [createMessage, setCreateMessage] = useState<Message | null>(null);

  const [editingFpsId, setEditingFpsId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ distCode: "", username: "", displayName: "", role: "dealer" as "dealer" | "admin", active: true });
  const [saving, setSaving] = useState(false);
  const [rowMessage, setRowMessage] = useState<{ fpsId: string } & Message | null>(null);
  const [deletingFpsId, setDeletingFpsId] = useState<string | null>(null);

  // The dealer whose "Manage data" panel is open.
  const [manageFpsId, setManageFpsId] = useState<string | null>(null);
  // The dealer whose scheme choice is open.
  const [schemesFpsId, setSchemesFpsId] = useState<string | null>(null);
  const [clearBusyScope, setClearBusyScope] = useState<ClearScope | null>(null);

  const isAdmin = session?.role === "admin";

  const loadDealers = async () => {
    setLoadError("");
    try {
      const res = await apiFetch("/api/admin/dealers");
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to load dealers");
      setDealers(data.users);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load dealers");
    }
  };

  useEffect(() => {
    if (isAdmin) loadDealers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateMessage(null);
    setCreating(true);
    try {
      const res = await apiFetch("/api/admin/dealers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to create dealer");
      setCreateMessage({ ok: true, text: t("dealers.created", { name: form.username }) });
      setForm({ fpsId: "", distCode: "", username: "", password: "", displayName: "" });
      setShowAdd(false);
      loadDealers();
    } catch (err) {
      setCreateMessage({ ok: false, text: err instanceof Error ? err.message : "Failed to create dealer" });
    } finally {
      setCreating(false);
    }
  };

  const handleView = (dealer: DealerProfile) => {
    setViewingDealer({ fpsId: dealer.fpsId, distCode: dealer.distCode, displayName: dealer.displayName });
    router.push("/dashboard");
  };

  const startEdit = (dealer: DealerProfile) => {
    setManageFpsId(null);
    setSchemesFpsId(null);
    setEditingFpsId(dealer.fpsId);
    setEditForm({
      distCode: dealer.distCode,
      username: dealer.username,
      displayName: dealer.displayName,
      role: dealer.role,
      active: dealer.active,
    });
    setRowMessage(null);
  };

  const handleSaveEdit = async (fpsId: string) => {
    setSaving(true);
    setRowMessage(null);
    try {
      const res = await apiFetch(`/api/admin/dealers/${encodeURIComponent(fpsId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to save changes");
      setEditingFpsId(null);
      loadDealers();
    } catch (err) {
      setRowMessage({ fpsId, ok: false, text: err instanceof Error ? err.message : "Failed to save changes" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (dealer: DealerProfile) => {
    if (!confirm(t("dealers.confirmDelete", { name: dealer.displayName, fps: dealer.fpsId }))) return;
    setDeletingFpsId(dealer.fpsId);
    setRowMessage(null);
    try {
      const res = await apiFetch(`/api/admin/dealers/${encodeURIComponent(dealer.fpsId)}`, { method: "DELETE" });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to delete");
      setManageFpsId(null);
      loadDealers();
    } catch (err) {
      setRowMessage({ fpsId: dealer.fpsId, ok: false, text: err instanceof Error ? err.message : "Failed to delete" });
    } finally {
      setDeletingFpsId(null);
    }
  };

  const clearKeys: Record<ClearScope, { confirm: `dealers.${string}`; done: `dealers.${string}` }> = {
    transactions: { confirm: "dealers.confirmClearTxns", done: "dealers.clearedTxns" },
    customers: { confirm: "dealers.confirmClearCustomers", done: "dealers.clearedCustomers" },
    inventory: { confirm: "dealers.confirmClearInventory", done: "dealers.clearedInventory" },
    all: { confirm: "dealers.confirmClearAll", done: "dealers.clearedAll" },
  };

  const handleClearData = async (dealer: DealerProfile, scope: ClearScope) => {
    const vars = { name: dealer.displayName, fps: dealer.fpsId };
    if (!confirm(t(clearKeys[scope].confirm, vars))) return;

    setClearBusyScope(scope);
    setRowMessage(null);
    try {
      const res = await apiFetch(`/api/admin/dealers/${encodeURIComponent(dealer.fpsId)}/data?scope=${scope}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to clear data");
      setRowMessage({ fpsId: dealer.fpsId, ok: true, text: t(clearKeys[scope].done, vars) });
    } catch (err) {
      setRowMessage({ fpsId: dealer.fpsId, ok: false, text: err instanceof Error ? err.message : "Failed to clear data" });
    } finally {
      setClearBusyScope(null);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!dealers || !q) return dealers ?? [];
    return dealers.filter((d) =>
      [d.fpsId, d.distCode, d.username, d.displayName].some((v) => (v || "").toLowerCase().includes(q))
    );
  }, [dealers, query]);

  if (status === "loading") return null;
  if (!isAdmin) {
    return (
      <div className="p-6">
        <div className="card p-6 max-w-md text-sm text-gray-600">{t("dealers.adminOnly")}</div>
      </div>
    );
  }

  const counts = {
    total: dealers?.length ?? 0,
    active: dealers?.filter((d) => d.active).length ?? 0,
    dealers: dealers?.filter((d) => d.role === "dealer").length ?? 0,
    admins: dealers?.filter((d) => d.role === "admin").length ?? 0,
  };

  return (
    <div className="p-6 space-y-5 max-w-5xl">
      {/* Header */}
      <div className="flex justify-between items-start flex-wrap gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{t("dealers.title")}</h1>
          <p className="text-sm text-gray-500 mt-1">{t("dealers.subtitle")}</p>
        </div>
        <button onClick={() => { setShowAdd(!showAdd); setCreateMessage(null); }} className={showAdd ? "btn-secondary" : "btn-primary"}>
          {showAdd ? t("common.cancel") : t("dealers.addDealer")}
        </button>
      </div>

      {createMessage && (
        <div className={cn("px-4 py-3 rounded-xl text-sm", createMessage.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}>
          {createMessage.ok ? "✓" : "✕"} {createMessage.text}
        </div>
      )}

      {/* Add dealer */}
      {showAdd && (
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-gray-900">{t("dealers.addNewDealer")}</h3>
          <p className="text-xs text-gray-500 mt-0.5 mb-4">{t("dealers.addHint")}</p>
          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t("dealers.fpsId")}>
              <input required value={form.fpsId} inputMode="numeric" className="input-field font-mono"
                onChange={(e) => setForm((f) => ({ ...f, fpsId: e.target.value }))} />
            </Field>
            <Field label={t("dealers.districtCode")}>
              <input required value={form.distCode} inputMode="numeric" className="input-field font-mono"
                onChange={(e) => setForm((f) => ({ ...f, distCode: e.target.value }))} />
            </Field>
            <Field label={t("dealers.displayName")}>
              <input required value={form.displayName} className="input-field"
                onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))} />
            </Field>
            <Field label={t("dealers.username")}>
              <input required value={form.username} autoComplete="off" className="input-field"
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))} />
            </Field>
            <Field label={t("dealers.password")} hint={t("profile.pwHint")}>
              <input required type="password" minLength={6} value={form.password} autoComplete="new-password" className="input-field"
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
            </Field>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" disabled={creating} className="btn-primary">
                {creating ? t("dealers.creating") : t("dealers.createDealer")}
              </button>
              <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary">{t("common.cancel")}</button>
            </div>
          </form>
        </div>
      )}

      {/* Summary */}
      {dealers && (
        <div className="card grid grid-cols-2 sm:grid-cols-4 divide-x divide-gray-100">
          {[
            { label: t("dealers.totalAccounts"), value: counts.total },
            { label: t("profile.active"), value: counts.active },
            { label: t("profile.roleDealer"), value: counts.dealers },
            { label: t("profile.roleAdmin"), value: counts.admins },
          ].map((x) => (
            <div key={x.label} className="p-4">
              <div className="text-xs text-gray-500">{x.label}</div>
              <div className="mt-1 text-2xl font-semibold font-mono text-gray-900">{x.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Accounts */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900">{t("dealers.allAccounts")}</h3>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("dealers.search")}
            className="input-field sm:w-72" />
        </div>
        {loadError && <div className="m-5 text-sm px-4 py-3 rounded-xl bg-red-50 text-red-700">{loadError}</div>}
        {!dealers && !loadError && <div className="p-6 text-sm text-gray-500">{t("common.loading")}</div>}
        {dealers && filtered.length === 0 && (
          <div className="p-10 text-center text-sm text-gray-400">{t("customers.noRecordsFound")}</div>
        )}

        <ul className="divide-y divide-gray-100">
          {filtered.map((d) => {
            const isSelf = d.fpsId === session?.fpsId;
            const isEditing = editingFpsId === d.fpsId;
            const managing = manageFpsId === d.fpsId;
            const choosingSchemes = schemesFpsId === d.fpsId;
            const schemes = d.visibleSchemes ?? [];
            const msg = rowMessage?.fpsId === d.fpsId ? rowMessage : null;
            return (
              <li key={d.fpsId} className={cn("px-5 py-4", !d.active && "bg-gray-50/60")}>
                {/* Who */}
                <div className="flex flex-wrap items-center gap-4">
                  <div className={cn(
                    "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                    d.role === "admin" ? "bg-violet-100 text-violet-700" : "bg-blue-100 text-blue-700"
                  )}>
                    {initialsOf(d.displayName || d.username)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-gray-900">{d.displayName || d.username}</span>
                      {isSelf && <Tag className="bg-gray-900 text-white">{t("dealers.you")}</Tag>}
                      <Tag className={d.role === "admin" ? "bg-violet-50 text-violet-700" : "bg-blue-50 text-blue-700"}>
                        {d.role === "admin" ? t("profile.roleAdmin") : t("profile.roleDealer")}
                      </Tag>
                      <Tag className={d.active ? "bg-emerald-50 text-emerald-700" : "bg-gray-200 text-gray-600"}>
                        {d.active ? t("profile.active") : t("profile.inactive")}
                      </Tag>
                    </div>
                    <div className="mt-0.5 text-xs text-gray-500">
                      @{d.username} · <span className="font-mono">FPS {d.fpsId}</span> · {t("dealers.districtCode")} <span className="font-mono">{d.distCode}</span>
                    </div>
                    {d.role === "dealer" && (
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-gray-500">
                        <span>{t("dealers.schemes")}:</span>
                        {schemes.length === 0 ? (
                          <span className="text-gray-400">{t("profile.schemesAll")}</span>
                        ) : (
                          schemes.map((s) => <Tag key={s} className="bg-gray-100 text-gray-700">{s}</Tag>)
                        )}
                      </div>
                    )}
                  </div>
                  {/* Actions */}
                  {!isEditing && (
                    <div className="flex flex-wrap items-center gap-2">
                      {d.role === "dealer" && (
                        <button onClick={() => handleView(d)} className="btn-primary text-xs px-3 py-1.5">
                          {t("dealers.viewData")}
                        </button>
                      )}
                      {!isSelf && (
                        <button onClick={() => startEdit(d)} className="btn-secondary text-xs px-3 py-1.5">{t("common.edit")}</button>
                      )}
                      {d.role === "dealer" && (
                        <button onClick={() => { setSchemesFpsId(choosingSchemes ? null : d.fpsId); setManageFpsId(null); }}
                          aria-expanded={choosingSchemes}
                          className={cn("rounded-full px-3 py-1.5 text-xs font-medium transition",
                            choosingSchemes ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-100")}>
                          {t("dealers.schemes")} {choosingSchemes ? "▴" : "▾"}
                        </button>
                      )}
                      {(d.role === "dealer" || !isSelf) && (
                        <button onClick={() => { setManageFpsId(managing ? null : d.fpsId); setSchemesFpsId(null); setRowMessage(null); }}
                          aria-expanded={managing}
                          className={cn("rounded-full px-3 py-1.5 text-xs font-medium transition",
                            managing ? "bg-red-50 text-red-700" : "text-gray-500 hover:bg-gray-100")}>
                          {t("dealers.manage")} {managing ? "▴" : "▾"}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Edit */}
                {isEditing && (
                  <div className="mt-4 rounded-xl border border-gray-200 p-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <Field label={t("dealers.displayName")}>
                        <input className="input-field" value={editForm.displayName}
                          onChange={(e) => setEditForm((f) => ({ ...f, displayName: e.target.value }))} />
                      </Field>
                      <Field label={t("dealers.username")}>
                        <input className="input-field" value={editForm.username}
                          onChange={(e) => setEditForm((f) => ({ ...f, username: e.target.value }))} />
                      </Field>
                      <Field label={t("dealers.districtCode")}>
                        <input className="input-field font-mono" value={editForm.distCode}
                          onChange={(e) => setEditForm((f) => ({ ...f, distCode: e.target.value }))} />
                      </Field>
                      <Field label={t("profile.role")}>
                        <select className="input-field" value={editForm.role}
                          onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value as "dealer" | "admin" }))}>
                          <option value="dealer">{t("profile.roleDealer")}</option>
                          <option value="admin">{t("profile.roleAdmin")}</option>
                        </select>
                      </Field>
                      <Field label={t("dealers.status")}>
                        <label className="flex h-[38px] items-center gap-2 text-sm text-gray-700">
                          <input type="checkbox" checked={editForm.active}
                            onChange={(e) => setEditForm((f) => ({ ...f, active: e.target.checked }))} />
                          {t("profile.active")}
                        </label>
                      </Field>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <button onClick={() => handleSaveEdit(d.fpsId)} disabled={saving} className="btn-primary">
                        {saving ? t("dealers.saving") : t("common.save")}
                      </button>
                      <button onClick={() => setEditingFpsId(null)} className="btn-secondary">{t("common.cancel")}</button>
                    </div>
                  </div>
                )}

                {/* Scheme choice */}
                {choosingSchemes && !isEditing && (
                  <DealerSchemes fpsId={d.fpsId} name={d.displayName || d.username} saved={schemes} onSaved={loadDealers} />
                )}

                {/* Manage data: every destructive action, each explained */}
                {managing && (
                  <div className="mt-4 rounded-xl border border-red-100">
                    <div className="px-4 py-3 border-b border-red-100 bg-red-50/50 rounded-t-xl">
                      <div className="text-sm font-medium text-red-800">{t("dealers.dangerTitle")}</div>
                      <div className="text-xs text-red-700/80 mt-0.5">{t("dealers.clearDataFor", { name: d.displayName })}</div>
                    </div>
                    <div className="divide-y divide-gray-100">
                      {d.role === "dealer" && ([
                        { scope: "transactions", label: t("sync.clearAllTransactions"), desc: t("dealers.clearTxnsDesc") },
                        { scope: "customers", label: t("dealers.clearAllCustomers"), desc: t("dealers.clearCustomersDesc") },
                        { scope: "inventory", label: t("dealers.clearInventory"), desc: t("dealers.clearInventoryDesc") },
                        { scope: "all", label: t("settings.factoryReset"), desc: t("dealers.factoryResetDesc") },
                      ] as const).map((x) => (
                        <DangerRow key={x.scope} label={x.label} desc={x.desc}
                          strong={x.scope === "all"}
                          busy={clearBusyScope === x.scope}
                          busyLabel={x.scope === "all" ? t("settings.resetting") : t("settings.clearing")}
                          disabled={clearBusyScope !== null}
                          onClick={() => handleClearData(d, x.scope)} />
                      ))}
                      {!isSelf && (
                        <DangerRow label={t("dealers.deleteAccount")} desc={t("dealers.deleteDesc")} strong
                          busy={deletingFpsId === d.fpsId} busyLabel={t("dealers.deleting")}
                          disabled={deletingFpsId !== null || clearBusyScope !== null}
                          onClick={() => handleDelete(d)} />
                      )}
                    </div>
                  </div>
                )}

                {msg && (
                  <div className={cn("mt-3 px-3 py-2 rounded-lg text-sm", msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}>
                    {msg.ok ? "✓" : "✕"} {msg.text}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label className="text-xs font-medium text-gray-600 block mb-1">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-gray-400">{hint}</p>}
    </div>
  );
}

function Tag({ className, children }: { className: string; children: ReactNode }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", className)}>{children}</span>;
}

function DangerRow({ label, desc, strong, busy, busyLabel, disabled, onClick }: {
  label: string; desc: string; strong?: boolean; busy: boolean; busyLabel: string; disabled: boolean; onClick: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0 max-w-xl">
        <div className="text-sm font-medium text-gray-900">{label}</div>
        <div className="text-xs text-gray-500">{desc}</div>
      </div>
      <button onClick={onClick} disabled={disabled}
        className={cn(
          "rounded-full px-3 py-1.5 text-xs font-medium transition disabled:opacity-50",
          strong ? "bg-red-600 text-white hover:bg-red-700" : "border border-red-200 text-red-700 hover:bg-red-50"
        )}>
        {busy ? busyLabel : label}
      </button>
    </div>
  );
}
