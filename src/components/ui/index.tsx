"use client";

import { useState, useMemo, useEffect, useRef, type ReactNode } from "react";
import { cn, formatNumber } from "@/lib/utils";
import { CountUp, useSlidingPill } from "@/components/ui/motion";
import { searchRows } from "@/lib/tableSearch";
import NavIcon from "@/components/layout/NavIcon";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { StockFigure } from "@/types";

// ─── KPI Card ───
/**
 * The app's figure card: a label, a big number and an optional line under
 * it. `accent` (a Tailwind border-l-* colour) draws a coloured left edge
 * instead of the dot; `children` adds content below (e.g. a PHH/AAY split).
 * Clickable when `onClick` is set; `active` rings the selected one.
 */
export function KPICard({
  label,
  value,
  sub,
  color = "blue",
  icon,
  onClick,
  active,
  accent,
  valueClassName,
  children,
}: {
  label: string;
  value: string | number;
  sub?: ReactNode;
  color?: string;
  icon?: string;
  onClick?: () => void;
  active?: boolean;
  accent?: string;
  valueClassName?: string;
  children?: ReactNode;
}) {
  const colorMap: Record<string, string> = {
    blue: "bg-blue-600",
    green: "bg-emerald-500",
    yellow: "bg-amber-500",
    red: "bg-red-500",
    purple: "bg-violet-500",
    cyan: "bg-cyan-500",
  };

  return (
    <div
      onClick={onClick}
      className={cn(
        "card",
        accent ? cn("p-4 border-l-4", accent) : "p-5",
        onClick && "cursor-pointer transition-shadow hover:shadow-apple-lg",
        active && "ring-2 ring-blue-600"
      )}
    >
      <div className="flex items-center gap-1.5 text-sm font-medium text-apple-secondary">
        {!accent && <span className={cn("h-2 w-2 rounded-full flex-shrink-0", colorMap[color] || "bg-blue-600")} />}
        {icon && <span className="mr-1">{icon}</span>}
        {label}
      </div>
      <div className={cn("mt-1.5 text-[28px] leading-tight font-semibold tracking-tight font-mono", valueClassName ?? "text-apple-label")}>
        {typeof value === "number" ? formatNumber(value) : value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-apple-tertiary">{sub}</div>}
      {children}
    </div>
  );
}

// ─── Mini Stat ───
/** A small figure in a tile, for rows of related numbers inside a card. */
export function MiniStat({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="stat-tile lift">
      <div className="text-xs text-gray-500">{label}</div>
      <div className={cn("mt-1 text-2xl font-semibold font-mono", tone ?? "text-gray-900")}>
        <CountUp text={typeof value === "number" ? formatNumber(value) : value} />
      </div>
    </div>
  );
}

// ─── Stat ───
/** A labelled figure inside a card section (label above, value and any detail below). */
export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-gray-400">{label}</div>
      <div className="font-mono text-sm font-semibold text-gray-800 break-words">{children}</div>
    </div>
  );
}

// ─── Badge ───
export function Badge({ text, variant }: { text: string; variant?: string }) {
  const v = variant || text;
  const styles: Record<string, string> = {
    PHH: "bg-blue-100 text-blue-800",
    AAY: "bg-amber-100 text-amber-800",
    Authenticated: "bg-emerald-100 text-emerald-800",
    OTP: "bg-violet-100 text-violet-800",
    IRIS: "bg-pink-100 text-pink-800",
    Self: "bg-gray-100 text-gray-600",
    Collected: "bg-emerald-100 text-emerald-800",
    Pending: "bg-red-100 text-red-800",
    success: "bg-emerald-100 text-emerald-800",
    error: "bg-red-100 text-red-800",
  };

  return (
    <span
      className={cn(
        "inline-flex px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap",
        styles[v] || "bg-gray-100 text-gray-600"
      )}
    >
      {text}
    </span>
  );
}

// ─── Stock Card ───
/**
 * An item's received / distributed / balance figures. `source` says what
 * "received" is (see StockFigure); `opening` and `allotted` add a line so
 * that opening + received − distributed can be followed to the balance.
 */
export function StockCard({
  name, unit, received, distributed, balance, balanceLabel, source = "register", opening, allotted,
}: {
  name: string;
  unit: string;
  received: number;
  distributed: number;
  balance: number;
  balanceLabel: string;
  source?: StockFigure["source"];
  opening?: number;
  allotted?: number;
}) {
  const { t } = useTranslation();
  const inLabel = source === "allotment" ? "inventory.allotted" : source === "mixed" ? "inventory.receivedOrAllotted" : "inventory.received";
  // What was there to give out, and how much of it went: the bar.
  const available = (opening ?? 0) + received;
  const pct = available > 0 ? Math.min(100, Math.round((distributed / available) * 100)) : 0;
  const figures = [
    opening !== undefined && { label: t("inventory.opening"), value: opening },
    { label: t(inLabel), value: received },
    { label: t("inventory.distributed"), value: distributed },
  ].filter(Boolean) as { label: string; value: number }[];
  return (
    <div className="stat-tile lift">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-base font-semibold text-gray-900 truncate">{name}</span>
        <span className="text-xs text-gray-400">{unit}</span>
      </div>
      <div className="mt-2 text-xs text-gray-500">{balanceLabel}</div>
      <div className={cn("text-3xl font-semibold font-mono", balance < 0 ? "text-red-600" : "text-gray-900")}>
        <CountUp text={formatNumber(balance)} />
      </div>
      <div className="mt-3 h-2 rounded-full bg-gray-200/70 overflow-hidden">
        <div key={pct} className={cn("bar-grow h-full rounded-full bg-gradient-to-r", balance < 0 ? "from-red-400 to-red-500" : "from-blue-400 to-blue-600")} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1 text-xs text-gray-500">{t("inventory.givenOutPct", { pct })}</div>
      {/* One line per figure, like a page of the stock register. */}
      <div className="mt-3 text-xs">
        {[...figures, ...(allotted !== undefined ? [{ label: t("inventory.allotted"), value: allotted }] : [])].map((f) => (
          <div key={f.label} className="register-row">
            <div className="text-gray-500">{f.label}</div>
            <div className="font-mono text-gray-800">{formatNumber(f.value)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Filters ───
/** Ration-month dropdown: "ALL" or a "YYYY-MM" from getDistinctMonths. */
export function MonthFilter({
  value, onChange, options, allLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  allLabel: string;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="input-field w-44 text-xs sm:w-36">
      <option value="ALL">{allLabel}</option>
      {options.map((m) => (
        <option key={m.value} value={m.value}>{m.label}</option>
      ))}
    </select>
  );
}

export function DateRangeFilter({
  from, to, onFromChange, onToChange,
}: {
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex w-full items-center gap-1 sm:gap-1.5">
      <input type="date" value={from} onChange={(e) => onFromChange(e.target.value)}
        className="input-field min-w-0 flex-1 px-1.5 text-xs sm:w-36 sm:flex-none sm:px-3" aria-label={t("common.fromDate")} />
      <span className="text-xs text-gray-400">{t("common.to")}</span>
      <input type="date" value={to} onChange={(e) => onToChange(e.target.value)}
        className="input-field min-w-0 flex-1 px-1.5 text-xs sm:w-36 sm:flex-none sm:px-3" aria-label={t("common.toDate")} />
    </div>
  );
}

// ─── Pagination ───
/** Prev / Next under a table; `page` is 0-based. Renders nothing for a single page. */
export function Pagination({
  page, totalPages, onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  const { t } = useTranslation();
  if (totalPages <= 1) return null;
  return (
    <div className="flex justify-center items-center gap-3 mt-3">
      <button
        onClick={() => onChange(Math.max(0, page - 1))}
        disabled={page === 0}
        className="btn-secondary text-xs disabled:opacity-40"
      >
        ← {t("common.prev")}
      </button>
      <span className="text-xs text-gray-500">
        {t("common.pageOf", { page: page + 1, total: totalPages })}
      </span>
      <button
        onClick={() => onChange(Math.min(totalPages - 1, page + 1))}
        disabled={page >= totalPages - 1}
        className="btn-secondary text-xs disabled:opacity-40"
      >
        {t("common.next")} →
      </button>
    </div>
  );
}

// ─── Data Table ───
export interface Column<T> {
  key: keyof T | string;
  label: string;
  align?: "left" | "center" | "right";
  mono?: boolean;
  render?: (value: unknown, row: T) => ReactNode;
  sortable?: boolean;
  width?: string;
}

export function DataTable<T extends object>({
  columns,
  data,
  maxHeight = 500,
  pageSize = 25,
  searchable = true,
  emptyMessage,
  search,
  onSearchChange,
}: {
  columns: Column<T>[];
  data: T[];
  maxHeight?: number;
  pageSize?: number;
  searchable?: boolean;
  emptyMessage?: string;
  /** The search text, when the page keeps it (e.g. to total what the search left); else the table keeps its own. */
  search?: string;
  onSearchChange?: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [ownFilter, setOwnFilter] = useState("");
  const filter = search ?? ownFilter;
  const setFilter = (value: string) => (onSearchChange ? onSearchChange(value) : setOwnFilter(value));
  const [page, setPage] = useState(0);

  const filtered = useMemo(
    () => searchRows(data, columns.map((c) => c.key as string), filter),
    [data, filter, columns]
  );

  const sorted = useMemo(() => {
    if (!sortCol) return filtered;
    return [...filtered].sort((a, b) => {
      const va = (a as Record<string, unknown>)[sortCol] ?? "";
      const vb = (b as Record<string, unknown>)[sortCol] ?? "";
      const cmp =
        typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb));
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filtered, sortCol, sortDir]);

  const totalPages = Math.ceil(sorted.length / pageSize);
  // A filter outside the table (e.g. the month) can leave fewer pages than
  // the one being looked at: start again from the first, never an empty one.
  useEffect(() => setPage(0), [filter, data.length]);
  const current = Math.min(page, Math.max(0, totalPages - 1));
  const paged = sorted.slice(current * pageSize, (current + 1) * pageSize);

  const handleSort = (key: string) => {
    if (sortCol === key) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortCol(key);
      setSortDir("asc");
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center gap-3 mb-3">
        {searchable ? (
          <input
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="input-field min-w-0 sm:w-64"
          />
        ) : (
          <div />
        )}
        <span className="whitespace-nowrap text-xs text-gray-500">
          {formatNumber(sorted.length)} {t("customers.records")}
        </span>
      </div>

      <div className="card overflow-hidden">
      <div
        className="overflow-x-auto"
        style={{ maxHeight, overflowY: "auto" }}
      >
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={String(col.key)}
                  onClick={() =>
                    col.sortable !== false && handleSort(String(col.key))
                  }
                  className={cn(
                    "table-head px-3 py-2.5 sticky top-0 z-10 select-none whitespace-nowrap",
                    col.sortable !== false && "cursor-pointer hover:text-apple-label",
                    col.align === "right" && "text-right",
                    col.align === "center" && "text-center"
                  )}
                  style={col.width ? { width: col.width } : undefined}
                >
                  {col.label}
                  {sortCol === String(col.key) && (
                    <span className="ml-1">{sortDir === "asc" ? "↑" : "↓"}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.map((row, i) => (
              <tr
                key={`${current}-${i}`}
                className="row-in border-b border-gray-100 transition-colors last:border-0 hover:bg-blue-50/60"
                style={{ animationDelay: `${Math.min(i, 16) * 18}ms` }}
              >
                {columns.map((col) => (
                  <td
                    key={String(col.key)}
                    className={cn(
                      "px-3 py-2 whitespace-nowrap",
                      col.align === "right" && "text-right",
                      col.align === "center" && "text-center",
                      col.mono && "font-mono text-xs"
                    )}
                  >
                    {col.render
                      ? col.render(
                          (row as Record<string, unknown>)[col.key as string],
                          row
                        )
                      : String(
                          (row as Record<string, unknown>)[col.key as string] ?? ""
                        )}
                  </td>
                ))}
              </tr>
            ))}
            {paged.length === 0 && (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-12 text-center text-gray-400"
                >
                  {emptyMessage ?? t("customers.noRecordsFound")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </div>

      <Pagination page={current} totalPages={totalPages} onChange={setPage} />
    </div>
  );
}

// ─── Tab Group ───
/** A row of tabs. More than four don't fit a phone: there they are one dropdown. */
export function TabGroup({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: { id: string; label: string }[];
  active: string;
  onChange: (id: string) => void;
  /** Names the dropdown for screen readers. */
  label?: string;
}) {
  const asDropdown = tabs.length > 4;
  const { ref, style } = useSlidingPill<HTMLDivElement>(`${active}|${tabs.map((x) => x.label).join()}`);
  return (
    <>
    {asDropdown && (
      <select value={active} onChange={(e) => onChange(e.target.value)} aria-label={label} className="input-field mb-5 font-medium sm:hidden">
        {tabs.map((tab) => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
      </select>
    )}
    <div ref={ref} className={cn("relative mb-5 flex-wrap gap-1", asDropdown ? "hidden sm:flex" : "flex")}>
      <span aria-hidden className="slide-pill rounded-full bg-blue-600 shadow-pill" style={style} />
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          data-on={active === tab.id}
          aria-pressed={active === tab.id}
          className={cn("relative min-h-[2.25rem] whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors",
            active === tab.id ? "text-white" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900")}
        >
          {tab.label}
        </button>
      ))}
    </div>
    </>
  );
}

// ─── Column Picker (multi-select dropdown) ───
export function ColumnPicker({
  label,
  options,
  selected,
  onChange,
  selectAllLabel,
  clearLabel,
}: {
  label: string;
  options: { key: string; label: string; locked?: boolean }[];
  selected: string[];
  onChange: (keys: string[]) => void;
  selectAllLabel: string;
  clearLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const locked = options.filter((o) => o.locked).map((o) => o.key);
  const toggle = (key: string) =>
    onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="btn-secondary text-xs flex items-center gap-1.5"
      >
        {label} ({selected.length}/{options.length})
        <span className="text-gray-400">▾</span>
      </button>
      {open && (
        <div className="absolute left-0 z-20 mt-2 w-60 menu-in rounded-2xl sm:left-auto sm:right-0 bg-white ring-1 ring-gray-200 shadow-apple-lg">
          <div className="flex justify-between border-b border-black/5 px-3 py-2 text-xs">
            <button type="button" onClick={() => onChange(options.map((o) => o.key))} className="text-blue-600 hover:underline">
              {selectAllLabel}
            </button>
            <button type="button" onClick={() => onChange(locked)} className="text-gray-500 hover:underline">
              {clearLabel}
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto py-1">
            {options.map((o) => (
              <label
                key={o.key}
                className={cn(
                  "flex items-center gap-2 mx-1 px-2 py-1.5 rounded-md text-sm",
                  o.locked ? "text-apple-tertiary" : "cursor-pointer hover:bg-gray-100"
                )}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(o.key)}
                  disabled={o.locked}
                  onChange={() => toggle(o.key)}
                  className="rounded border-gray-300 text-blue-600"
                />
                {o.label}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Empty State ───
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  /** A NavIcon name. */
  icon: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="card px-6 py-12 text-center sm:px-12">
      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-blue-50 text-blue-600"><NavIcon name={icon} className="h-8 w-8" /></div>
      <h3 className="section-title mb-1">{title}</h3>
      <p className="text-sm text-gray-500 mx-auto mb-4 max-w-md">{description}</p>
      {action}
    </div>
  );
}
