"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import TopBar from "@/components/layout/TopBar";
import BottomNav from "@/components/layout/BottomNav";
import { useLoadAllHistory } from "@/hooks/useLoadAllHistory";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const isLoginPage = pathname === "/login";
  useLoadAllHistory();

  // Close the phone menu after moving to another page, or with Escape.
  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  if (isLoginPage) {
    return <main className="w-full flex-1 overflow-auto">{children}</main>;
  }

  return (
    <>
      <TopBar menuOpen={menuOpen} onToggleMenu={() => setMenuOpen((v) => !v)} onClose={() => setMenuOpen(false)} />
      {menuOpen && (
        <div className="no-print fixed inset-0 z-30 bg-black/25 backdrop-blur-sm lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden />
      )}
      <main className="page min-h-0 min-w-0 flex-1 overflow-auto">{children}</main>
      <BottomNav />
    </>
  );
}
