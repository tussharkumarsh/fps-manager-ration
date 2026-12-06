"use client";

import Link from "next/link";
import { useSchemePrefs } from "@/store/useSchemePrefs";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { cn } from "@/lib/utils";

/** "Showing only these schemes: … · Change in Profile", when a scheme choice is in force. */
export default function SchemeFilterNote({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { schemes } = useSchemePrefs();
  if (schemes.length === 0) return null;
  return (
    <p className={cn("no-print text-xs text-gray-500", className)}>
      {t("customers.schemeFilterNote", { schemes: schemes.join(", ") })} ·{" "}
      <Link href="/profile" className="font-medium text-blue-600 hover:underline">{t("customers.schemeFilterChange")}</Link>
    </p>
  );
}
