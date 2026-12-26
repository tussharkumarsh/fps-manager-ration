"use client";

import NavIcon from "@/components/layout/NavIcon";
import { useState, type ReactNode } from "react";
import { cn, formatDate, formatNumber, dateOnly } from "@/lib/utils";
import { Stat } from "@/components/ui";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { callMobile } from "@/lib/shopCards";
import type { BeneficiaryImport, FpsDirectoryEntry, OtherShop, ShopProfile } from "@/types";

export interface ShopCardData {
  fps: string;
  own: boolean;
  families: number;
  transactions: number;
  lastDate: string;
  saved?: OtherShop;
  portal?: FpsDirectoryEntry;
  report?: ShopProfile;
  upload?: BeneficiaryImport;
  /** Master vs the latest beneficiary file of this shop. */
  master?: { inMaster: number; notInLatest: number };
}

const n = (v: number | null | undefined) => (v === null || v === undefined ? "—" : formatNumber(v));
const first = (...vals: (number | null | undefined)[]) => vals.find((v) => v !== null && v !== undefined) ?? null;

function stamp(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <div className="pt-3 mt-3 border-t border-gray-100 first:mt-0 first:pt-0 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 mb-2">
        <span className="text-xs font-semibold text-gray-500">{title}</span>
        {sub && <span className="text-xs text-gray-400">{sub}</span>}
      </div>
      {children}
    </div>
  );
}

function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 border-t border-gray-200 pt-2">
      <div className="text-xs text-gray-500 truncate">{label}</div>
      <div className="font-mono text-base font-semibold text-gray-900 truncate">{value}</div>
      {sub && <div className="text-xs text-gray-400 truncate">{sub}</div>}
    </div>
  );
}

function Tag({ tone, children }: { tone: "green" | "amber" | "gray" | "blue"; children: ReactNode }) {
  const tones = {
    green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
    gray: "bg-gray-100 text-gray-600",
    blue: "bg-blue-600 text-white",
  };
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}

/**
 * One shop at a glance: name, contact and four key figures. The full
 * government report, beneficiary file and activity open under "Show details".
 */
export function ShopCard({ d, onEdit, readOnly, schemes }: {
  d: ShopCardData;
  onEdit?: () => void;
  readOnly: boolean;
  /**
   * Only these of the government's two schemes were chosen in Profile: the
   * card and unit figures are theirs. Unset shows the whole shop.
   */
  schemes?: ("AAY" | "PHH")[];
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { saved, portal, report, upload } = d;
  const name = saved?.shopName || report?.dealerName || upload?.sourceFpsName || portal?.ownerName || "";
  const person = saved?.dealerName || (report?.dealerName !== name ? report?.dealerName : "") || "";
  const call = callMobile({ saved: saved?.mobile, report: report?.mobile, masked: portal?.mobileMasked });
  const place = [report?.village, report?.tehsil].filter(Boolean).join(", ") || [portal?.afsoName, portal?.distName].filter(Boolean).join(", ");
  const mapUrl = portal && portal.latitude !== null && portal.longitude !== null
    ? `https://www.google.com/maps?q=${portal.latitude},${portal.longitude}` : "";
  const f = upload?.footer;

  const split = schemes && schemes.length > 0 ? schemes : null;
  const sumOf = (pick: (s: "AAY" | "PHH") => number | null | undefined) =>
    split!.reduce((sum, s) => sum + (pick(s) ?? 0), 0);
  const reportCards = report ? (split ? sumOf((s) => report.counts[s === "AAY" ? "aay" : "phh"].rcs) : report.counts.total.rcs) : null;
  const reportUnits = report ? (split ? sumOf((s) => report.counts[s === "AAY" ? "aay" : "phh"].units) : report.counts.total.units) : null;
  const uploadCards = upload ? (split ? sumOf((s) => (s === "AAY" ? upload.aayCards : upload.phhCards)) : first(f?.totalCards, upload.cards)) : null;
  // The file and the portal give no per-scheme members or card count.
  const cards = first(reportCards, uploadCards, split ? null : portal?.totalCards);
  const members = first(reportUnits, split ? null : first(f?.totalMembers, upload?.members));
  const hasInfo = Boolean(report?.licenseNo || report?.shopType || report?.shopNo || saved?.address || saved?.notes || saved?.altMobile);

  return (
    <div className={cn("card p-4 flex flex-col", d.own && "ring-2 ring-blue-200")}>
      {/* Header */}
      <div className="flex items-start gap-3">
        <div className={cn(
          "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl text-lg",
          d.own ? "bg-blue-100" : "bg-gray-100"
        )}><NavIcon name="otherShops" className="h-5 w-5 text-gray-700" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-base font-semibold text-gray-900 break-words">
              {name || <span className="text-gray-400 font-normal">{t("otherShops.unknownShop")}</span>}
            </span>
            {d.own && <Tag tone="blue">{t("otherShops.yourShop")}</Tag>}
          </div>
          <div className="mt-0.5 text-xs text-gray-500">
            <span className="font-mono">FPS {d.fps}</span>
            {person && <> · {person}</>}
          </div>
          {!d.own && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {saved ? <Tag tone="green">✓ {t("otherShops.detailsSaved")}</Tag> : <Tag tone="amber">{t("otherShops.detailsMissing")}</Tag>}
              {!portal && <Tag tone="gray">{t("otherShops.notInPortal")}</Tag>}
            </div>
          )}
        </div>
        {!d.own && onEdit && (
          <button onClick={onEdit}
            className={cn(
              "flex-shrink-0 rounded-full px-3 py-1 text-xs font-medium transition",
              !saved && !readOnly ? "border border-gray-900 text-gray-900 hover:bg-gray-900 hover:text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            )}>
            {readOnly ? t("otherShops.view") : saved ? t("otherShops.edit") : t("otherShops.addDetails")}
          </button>
        )}
      </div>

      {/* Contact */}
      {(call.number || place) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
          {call.number && (
            call.masked
              ? <span className="inline-flex items-center gap-1.5 font-mono text-gray-400" title={t("otherShops.maskedHint")}><NavIcon name="phone" className="h-3.5 w-3.5" /> {call.number}</span>
              : <a href={`tel:${call.number}`} className="inline-flex items-center gap-1.5 font-mono text-blue-600 hover:underline"><NavIcon name="phone" className="h-3.5 w-3.5" /> {call.number}</a>
          )}
          {place && <span className="inline-flex items-center gap-1.5"><NavIcon name="pin" className="h-3.5 w-3.5" /> {place}</span>}
          {mapUrl && <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{t("otherShops.openMap")} ↗</a>}
        </div>
      )}

      {/* Key figures */}
      {/* Other shops sit two to a row on wide screens: 2×2 there, so dates fit. */}
      <div className={cn("mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2", !d.own && "xl:grid-cols-2")}>
        <Figure label={t("otherShops.cards")} value={n(cards)} />
        <Figure label={t("otherShops.units")} value={n(members)} />
        <Figure
          label={t(d.own ? "otherShops.yourCustomers" : "otherShops.families")}
          value={n(d.families)}
          sub={`${n(d.transactions)} ${t("otherShops.transactions").toLowerCase()}`}
        />
        <Figure label={t("otherShops.lastSeen")} value={d.lastDate ? formatDate(dateOnly(d.lastDate)) : "—"} />
      </div>

      {/* Details */}
      <button onClick={() => setOpen((v) => !v)}
        className="mt-3 self-start text-xs font-medium text-blue-600 hover:underline"
        aria-expanded={open}>
        {open ? t("otherShops.hideDetails") : t("otherShops.showDetails")} {open ? "▴" : "▾"}
      </button>

      {open && (
        <div className="mt-3 rounded-xl border border-gray-100 p-3">
          {hasInfo && (
            <Section title={t("otherShops.shopInfo")}>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {report?.licenseNo && <Stat label={t("otherShops.license")}>{report.licenseNo}</Stat>}
                {report?.shopType && <Stat label={t("otherShops.shopType")}>{report.shopType}</Stat>}
                {report?.shopNo && <Stat label={t("otherShops.shopNo")}>{report.shopNo}</Stat>}
                {saved?.altMobile && (
                  <Stat label={t("otherShops.altMobile")}>
                    <a href={`tel:${saved.altMobile}`} className="text-blue-600 hover:underline">{saved.altMobile}</a>
                  </Stat>
                )}
              </div>
              {saved?.address && <div className="mt-2 text-xs text-gray-600">{saved.address}</div>}
              {saved?.notes && <div className="mt-1 text-xs text-gray-400">{saved.notes}</div>}
            </Section>
          )}

          <Section title={t("otherShops.govReport")} sub={report ? `${t("otherShops.asOf")} ${report.reportUpdatedOn}` : undefined}>
            {report ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Stat label={t("otherShops.cards")}>
                  {n(reportCards)}
                  <span className="block text-xs font-normal text-gray-500">AAY {n(report.counts.aay.rcs)} · PHH {n(report.counts.phh.rcs)}</span>
                </Stat>
                <Stat label={t("otherShops.units")}>
                  {n(reportUnits)}
                  <span className="block text-xs font-normal text-gray-500">AAY {n(report.counts.aay.units)} · PHH {n(report.counts.phh.units)}</span>
                </Stat>
                <Stat label="*M1ANARC">{n(split ? sumOf((s) => report.counts[s === "AAY" ? "aay" : "phh"].m1anarc) : report.counts.total.m1anarc)}</Stat>
                <Stat label="*ANAM">{n(split ? sumOf((s) => report.counts[s === "AAY" ? "aay" : "phh"].anam) : report.counts.total.anam)}</Stat>
              </div>
            ) : (
              <div className="text-xs text-gray-400">{t("otherShops.noReport")}</div>
            )}
          </Section>

          <Section title={t("otherShops.beneficiaryFile")} sub={upload ? `${t("otherShops.uploaded")} ${stamp(upload.importedAt)}` : undefined}>
            {upload && f ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <Stat label={t("otherShops.cards")}>
                    {n(uploadCards)}
                    <span className="block text-xs font-normal text-gray-500">AAY {n(upload.aayCards)} · PHH {n(upload.phhCards)}</span>
                  </Stat>
                  <Stat label={t("customers.hof")}>
                    <span className="text-pink-700">F {n(f.femaleHof)}</span> · <span className="text-blue-700">M {n(f.maleHof)}</span>
                  </Stat>
                  <Stat label={t("customers.members")}>
                    {n(f.totalMembers ?? upload.members)}
                    <span className="block text-xs font-normal text-gray-500">F {n(f.female)} · M {n(f.male)}</span>
                  </Stat>
                  <Stat label="UID">
                    <span className="text-emerald-700">{n(f.validUid)}</span>
                    <span className="block text-xs font-normal text-gray-500">{t("customers.invalid")} {n(f.invalidUid)}</span>
                  </Stat>
                  <Stat label={t("customers.mobile")}>
                    <span className="text-emerald-700">{n(f.validMobile)}</span>
                    <span className="block text-xs font-normal text-gray-500">{t("customers.invalid")} {n(f.invalidMobile)}</span>
                  </Stat>
                  <Stat label={t("customers.ageGroups")}>
                    <span className="block text-xs font-normal text-gray-600">0–5: {n(f.age0to5)} · 5–12: {n(f.age5to12)}</span>
                    <span className="block text-xs font-normal text-gray-600">12–60: {n(f.age12to60)} · 60+: {n(f.age60plus)}</span>
                  </Stat>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                  <span>{t("customers.inMaster")} <b className="font-mono">{n(d.master?.inMaster ?? 0)}</b></span>
                  <span>{t("customers.newThisUpload")} <b className="font-mono text-emerald-700">{n(upload.newCards)}</b></span>
                  <span>{t("customers.updatedThisUpload")} <b className="font-mono">{n(upload.updatedCards)}</b></span>
                  <span>{t("customers.notInLatestFile")} <b className="font-mono text-amber-700">{n(d.master?.notInLatest ?? 0)}</b></span>
                </div>
              </>
            ) : (
              <div className="text-xs text-gray-400">{t("otherShops.noBeneficiaryFile")}</div>
            )}
          </Section>

          {portal && (
            <Section title={t("otherShops.fromPortal")}>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600">
                {portal.ownerName && <span>{t("otherShops.owner")}: <b>{portal.ownerName}</b></span>}
                <span>{t("otherShops.portalCards")}: <b className="font-mono">{n(portal.totalCards)}</b></span>
              </div>
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
