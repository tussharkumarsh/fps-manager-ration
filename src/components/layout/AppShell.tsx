"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "@/components/layout/Sidebar";
import AppLogo from "@/components/layout/AppLogo";
import NavIcon from "@/components/layout/NavIcon";
import { useLoadAllHistory } from "@/hooks/useLoadAllHistory";
import { useTranslation } from "@/lib/i18n/useTranslation";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const isLoginPage = pathname === "/login";
  useLoadAllHistory();

  // Close the phone menu after moving to another page.
  useEffect(() => setMenuOpen(false), [pathname]);

  if (isLoginPage) {
    return <main className="flex-1 overflow-auto w-full">{children}</main>;
  }

  return (
    <>
      <Sidebar mobileOpen={menuOpen} onClose={() => setMenuOpen(false)} />
      {menuOpen && (
        <div className="no-print fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phone/tablet top bar: the sidebar is hidden there and opens from this button. */}
        <header className="no-print flex items-center gap-2 border-b border-black/10 bg-[#f5f5f7]/90 px-3 py-2 backdrop-blur-xl lg:hidden">
          <button
            onClick={() => setMenuOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-apple-label hover:bg-black/5"
            aria-label={t("sidebar.openMenu")}
          >
            <NavIcon name="menu" className="h-6 w-6" />
          </button>
          <AppLogo size="sm" className="bg-blue-600 text-white" />
          <span className="text-[15px] font-semibold tracking-tight text-apple-label">{t("sidebar.appName")}</span>
        </header>
        <main className="min-w-0 flex-1 overflow-auto">{children}</main>
      </div>
    </>
  );
}
