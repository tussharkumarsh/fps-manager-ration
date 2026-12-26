"use client";

import { Segmented } from "@/components/ui/motion";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { LANGUAGES } from "@/lib/i18n/translations";

/** EN / हिं / मर */
export default function LanguageSwitcher() {
  const { language, setLanguage } = useTranslation();
  return (
    <Segmented value={language} onChange={setLanguage} className="flex-nowrap"
      options={LANGUAGES.map((l) => ({ value: l.code, label: l.label, title: l.label }))} />
  );
}
