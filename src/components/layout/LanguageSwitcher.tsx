"use client";

import { useTranslation } from "@/lib/i18n/useTranslation";
import { LANGUAGES } from "@/lib/i18n/translations";
import { cn } from "@/lib/utils";

/** EN / हिं / मर. `onInk` is for the dark header; otherwise it sits on a light page. */
export default function LanguageSwitcher({ onInk = true }: { onInk?: boolean }) {
  const { language, setLanguage } = useTranslation();

  return (
    <div className={cn("flex w-fit rounded border", onInk ? "border-gray-600" : "border-gray-400")}>
      {LANGUAGES.map((lang) => {
        const on = language === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            onClick={() => setLanguage(lang.code)}
            aria-pressed={on}
            title={lang.label}
            className={cn(
              "h-8 min-w-[2.25rem] px-2 text-xs font-medium transition-colors",
              onInk
                ? on ? "bg-white text-gray-900" : "text-gray-300 hover:text-white"
                : on ? "bg-gray-900 text-white" : "text-gray-600 hover:text-gray-900"
            )}
          >
            {lang.label}
          </button>
        );
      })}
    </div>
  );
}
