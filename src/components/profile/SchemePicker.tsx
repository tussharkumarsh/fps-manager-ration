"use client";

import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/store/useStore";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import { myCustomers } from "@/lib/familySummary";
import { schemeCounts } from "@/lib/schemes";
import { cn, formatNumber } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";

/**
 * Profile → which schemes Customer Master, Dashboard, Transactions and Reports show. The choices are the
 * schemes found on the dealer's own uploaded cards (AAY, PHH, NPH, …).
 */
export default function SchemePicker() {
  const { t } = useTranslation();
  const { customers, transactions, settings } = useStore();
  const { schemes: saved, save } = useSchemePrefs();
  const [picked, setPicked] = useState<string[]>(saved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Follow the saved list once it loads from the server.
  const savedKey = saved.join("|");
  useEffect(() => setPicked(saved), [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const options = useMemo(() => {
    // The same cards Customer Master lists, so the counts match it.
    const own = myCustomers(customers, transactions, settings.fpsId);
    return schemeCounts(own.length > 0 ? own : customers, saved);
  }, [customers, transactions, settings.fpsId, saved]);

  const changed = [...picked].sort().join("|") !== [...saved].sort().join("|");
  const toggle = (s: string) => {
    setMessage(null);
    setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));
  };

  const handleSave = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await save(picked);
      setMessage({ ok: true, text: t("profile.schemesSaved") });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card p-5">
      <h3 className="text-sm font-semibold text-gray-900">{t("profile.schemesTitle")}</h3>
      <p className="text-xs text-gray-500 mt-0.5">{t("profile.schemesSub")}</p>

      {options.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">{t("profile.schemesNone")}</p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Chip active={picked.length === 0} onClick={() => { setMessage(null); setPicked([]); }}>
            {t("profile.schemesAll")}
          </Chip>
          {options.map((o) => (
            <Chip key={o.scheme} active={picked.includes(o.scheme)} onClick={() => toggle(o.scheme)}
              title={t("profile.schemesCards", { count: formatNumber(o.count) })}>
              {o.scheme}
              <span className={cn("font-mono text-[11px]", picked.includes(o.scheme) ? "text-white/70" : "text-gray-400")}>
                {formatNumber(o.count)}
              </span>
            </Chip>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button onClick={handleSave} disabled={busy || !changed} className="btn-primary">
          {busy ? t("profile.schemesSaving") : t("profile.schemesSave")}
        </button>
        {message && (
          <span className={cn("text-sm", message.ok ? "text-emerald-700" : "text-red-700")}>
            {message.ok ? "✓" : "✕"} {message.text}
          </span>
        )}
      </div>
    </div>
  );
}

function Chip({ active, onClick, title, children }: { active: boolean; onClick: () => void; title?: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={title} aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
        active ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
      )}>
      {active && <span aria-hidden>✓</span>}
      {children}
    </button>
  );
}
