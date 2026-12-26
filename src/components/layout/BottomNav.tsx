"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import NavIcon from "@/components/layout/NavIcon";
import { useSlidingPill } from "@/components/ui/motion";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { cn } from "@/lib/utils";

/** Phones and small tablets: the five daily pages, one thumb-tap away. The rest are in the top menu. */
export default function BottomNav() {
  const pathname = usePathname();
  const { t, language } = useTranslation();
  const { ref, style } = useSlidingPill<HTMLDivElement>(`${pathname}|${language}`);
  const items = ["dashboard", "transactions", "customers", "inventory", "reports"] as const;
  return (
    <nav className="no-print z-20 flex-shrink-0 border-t border-gray-200 bg-white px-2 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden">
      <div ref={ref} className="relative mx-auto grid max-w-xl grid-cols-5">
        <span aria-hidden className="slide-pill rounded-2xl bg-blue-50" style={style} />
        {items.map((name) => {
          const on = pathname === `/${name}` || pathname.startsWith(`/${name}/`);
          return (
            <Link key={name} href={`/${name}`} data-on={on} aria-current={on ? "page" : undefined}
              className={cn("relative flex h-[3.25rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors active:scale-95",
                on ? "text-blue-700" : "text-gray-500")}>
              <NavIcon name={name} className="h-[1.35rem] w-[1.35rem]" />
              <span className="w-full truncate text-center text-[11px] font-medium">{t(`nav.${name}`)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
