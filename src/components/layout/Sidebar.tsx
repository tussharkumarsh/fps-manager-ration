"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { cn } from "@/lib/utils";
import LanguageSwitcher from "./LanguageSwitcher";
import AppLogo from "./AppLogo";
import NavIcon from "./NavIcon";

type NavItem = { href: string; label: string; icon: string };

/**
 * Desktop and tablet landscape: a fixed column that can shrink to icons.
 * Phone and tablet portrait (below lg): hidden off-screen and opened as a drawer from the top bar.
 */
export default function Sidebar({ mobileOpen = false, onClose }: { mobileOpen?: boolean; onClose?: () => void }) {
  const pathname = usePathname();
  const { sidebarOpen: desktopOpen, toggleSidebar, viewingDealer, clearViewingDealer } = useStore();
  // The phone drawer is always shown full width, whatever the desktop setting is.
  const sidebarOpen = desktopOpen || mobileOpen;
  const { data: session } = useSession();
  const { t } = useTranslation();
  const isAdmin = session?.role === "admin";

  const groups: { label: string; items: NavItem[] }[] = [
    {
      label: t("sidebar.groupDaily"),
      items: [
        { href: "/dashboard", label: t("nav.dashboard"), icon: "dashboard" },
        { href: "/transactions", label: t("nav.transactions"), icon: "transactions" },
        { href: "/customers", label: t("nav.customers"), icon: "customers" },
        { href: "/inventory", label: t("nav.inventory"), icon: "inventory" },
        { href: "/reports", label: t("nav.reports"), icon: "reports" },
      ],
    },
    {
      label: t("sidebar.groupData"),
      items: [
        { href: "/other-shops", label: t("nav.otherShops"), icon: "otherShops" },
        { href: "/sync", label: t("nav.sync"), icon: "sync" },
      ],
    },
    {
      label: t("sidebar.groupAccount"),
      items: [{ href: "/profile", label: t("nav.profile"), icon: "profile" }],
    },
    ...(isAdmin
      ? [{
          label: t("sidebar.groupAdmin"),
          items: [
            { href: "/dealers", label: t("nav.dealers"), icon: "dealers" },
            { href: "/settings", label: t("nav.settings"), icon: "settings" },
          ],
        }]
      : []),
  ];

  const name = session?.displayName || session?.fpsId || "";
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

  const handleSignOut = () => {
    // Belt-and-suspenders alongside syncSessionIdentity: wipes this
    // account's cached data immediately on sign-out rather than waiting for
    // the next login to detect the identity change — matters most on a
    // shared computer.
    useStore.getState().syncSessionIdentity("");
    signOut({ callbackUrl: "/login" });
  };

  return (
    <aside
      className={cn(
        "no-print flex flex-col border-r border-black/10 transition-all duration-200 flex-shrink-0",
        "fixed inset-y-0 left-0 z-40 w-72 bg-[#f5f5f7] shadow-xl lg:static lg:z-auto lg:translate-x-0 lg:bg-[#f5f5f7]/80 lg:shadow-none lg:backdrop-blur-xl",
        mobileOpen ? "translate-x-0" : "-translate-x-full",
        desktopOpen ? "lg:w-60" : "lg:w-16"
      )}
    >
      {/* Header */}
      <div className={cn("flex items-center gap-2.5 py-4", sidebarOpen ? "px-4" : "flex-col px-2")}>
        <AppLogo size="sm" className="bg-blue-600 text-white" />
        {sidebarOpen && (
          <span className="flex-1 text-apple-label font-semibold text-[15px] tracking-tight whitespace-nowrap">
            {t("sidebar.appName")}
          </span>
        )}
        <button
          onClick={toggleSidebar}
          className="hidden h-7 w-7 items-center justify-center rounded-md text-apple-secondary transition-colors hover:bg-black/5 lg:flex"
          aria-label={desktopOpen ? t("sidebar.collapse") : t("sidebar.expand")}
          title={desktopOpen ? t("sidebar.collapse") : t("sidebar.expand")}
        >
          <NavIcon name={desktopOpen ? "collapse" : "expand"} className="h-4 w-4" />
        </button>
        <button
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-apple-secondary transition-colors hover:bg-black/5 lg:hidden"
          aria-label={t("sidebar.closeMenu")}
        >
          <NavIcon name="close" className="h-5 w-5" />
        </button>
      </div>

      {/* Viewing-as-dealer banner */}
      {viewingDealer && (
        sidebarOpen ? (
          <div className="mx-3 mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-900">
            <div className="flex items-center gap-1.5 font-medium text-amber-700">
              <NavIcon name="eye" className="h-3.5 w-3.5" />
              {t("sidebar.viewing")}
            </div>
            <div className="mt-0.5 truncate text-[13px] font-semibold">{viewingDealer.displayName}</div>
            <div className="font-mono text-amber-700">{viewingDealer.fpsId}</div>
            <button
              onClick={clearViewingDealer}
              className="mt-2 w-full rounded-full bg-white px-2 py-1 text-[11px] font-medium text-amber-900 shadow-sm hover:bg-amber-100"
            >
              {t("sidebar.exitView")}
            </button>
          </div>
        ) : (
          <button
            onClick={clearViewingDealer}
            className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200"
            title={`${t("sidebar.viewing")}: ${viewingDealer.displayName} — ${t("sidebar.exitView")}`}
            aria-label={t("sidebar.exitView")}
          >
            <NavIcon name="eye" className="h-4 w-4" />
          </button>
        )
      )}

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2 pb-3 space-y-4">
        {groups.map((g) => (
          <div key={g.label}>
            {sidebarOpen ? (
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-apple-tertiary">{g.label}</div>
            ) : (
              <div className="mx-3 mb-2 border-t border-black/5" />
            )}
            <div className="space-y-0.5">
              {g.items.map((item) => {
                const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    title={item.label}
                    className={cn(
                      "flex items-center gap-3 rounded-lg py-2.5 text-[14px] font-medium lg:py-2 lg:text-[13px] transition-colors duration-150",
                      sidebarOpen ? "px-3" : "justify-center px-0",
                      isActive
                        ? "bg-white text-blue-700 shadow-sm"
                        : "text-apple-label hover:bg-black/5"
                    )}
                  >
                    <NavIcon name={item.icon} className={cn("h-5 w-5", isActive ? "text-blue-600" : "text-apple-secondary")} />
                    {sidebarOpen && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer: language, who is signed in, sign out */}
      <div className="border-t border-black/10 px-2 py-3 space-y-3">
        <LanguageSwitcher compact={!sidebarOpen} />
        <div className={cn("flex items-center gap-2.5", sidebarOpen ? "px-1" : "flex-col")}>
          <Link href="/profile" title={name}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-semibold text-blue-700">
            {initials}
          </Link>
          {sidebarOpen && (
            <div className="min-w-0 flex-1 text-[11px]">
              <div className="truncate text-[13px] font-medium text-apple-label">{session?.displayName || "—"}</div>
              {session?.fpsId && <div className="font-mono text-apple-tertiary">FPS {session.fpsId}</div>}
            </div>
          )}
          <button
            onClick={handleSignOut}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-red-600 transition-colors hover:bg-red-50"
            title={t("sidebar.signOut")}
            aria-label={t("sidebar.signOut")}
          >
            <NavIcon name="signOut" className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </aside>
  );
}
