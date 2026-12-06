"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn, formatNumber } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/useTranslation";

/**
 * Scheme chips ("All schemes", AAY, PHH, …) with a Save button. Used by
 * Profile for the signed-in account and by Dealers for an admin setting a
 * dealer's choice.
 */
export default function SchemeChoice({ options, saved, onSave, compact }: {
  /** The schemes to offer, with how many cards each has. */
  options: { scheme: string; count: number }[];
  /** The saved choice; empty means every scheme. */
  saved: string[];
  onSave: (schemes: string[]) => Promise<void>;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string[]>(saved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Follow the saved list when it loads or changes.
  const savedKey = saved.join("|");
  useEffect(() => setPicked(saved), [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const changed = [...picked].sort().join("|") !== [...saved].sort().join("|");
  const toggle = (s: string) => {
    setMessage(null);
    setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));
  };

  const handleSave = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await onSave(picked);
      setMessage({ ok: true, text: t("profile.schemesSaved") });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {options.length === 0 ? (
        <p className={cn("text-sm text-gray-500", !compact && "mt-4")}>{t("profile.schemesNone")}</p>
      ) : (
        <div className={cn("flex flex-wrap gap-2", !compact && "mt-4")}>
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

      {/* Nothing to choose and nothing saved: no Save button. */}
      {(options.length > 0 || saved.length > 0) && (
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
      )}
    </>
  );
}

function Chip({ active, onClick, title, children }: { active: boolean; onClick: () => void; title?: string; children: ReactNode }) {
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
