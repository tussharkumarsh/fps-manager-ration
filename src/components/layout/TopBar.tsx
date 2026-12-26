"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { useStore } from "@/store/useStore";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { cn } from "@/lib/utils";
import { useSlidingPill } from "@/components/ui/motion";
import LanguageSwitcher from "./LanguageSwitcher";
import AppLogo from "./AppLogo";
import NavIcon from "./NavIcon";

type NavItem = { href: string; label: string; icon: string };

/**
 * The app's header: name, language and account on the first line, the pages
 * on the second with a pill that slides to the current one. Below lg the
 * pages move into a menu under the bar.
 */
export default function TopBar({ menuOpen, onToggleMenu, onClose }: { menuOpen: boolean; onToggleMenu: () => void; onClose: () => void }) {
  const pathname = usePathname();
  const { viewingDealer, clearViewingDealer } = useStore();
  const { data: session } = useSession();
  const { t, language } = useTranslation();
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
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");

  const { ref: listRef, style: pill } = useSlidingPill<HTMLDivElement>(`${pathname}|${language}|${isAdmin}`);
  // On a narrow window the row scrolls: keep the current page in view.
  useEffect(() => {
    listRef.current?.querySelector('[data-on="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname, listRef]);

  const handleSignOut = () => {
    // Belt-and-suspenders alongside syncSessionIdentity: wipes this
    // account's cached data immediately on sign-out rather than waiting for
    // the next login to detect the identity change — matters most on a
    // shared computer.
    useStore.getState().syncSessionIdentity("");
    signOut({ callbackUrl: "/login" });
  };

  return (
    <header className="no-print relative z-40 flex-shrink-0 border-b border-gray-200/80 bg-white text-gray-900">
      <div className="mx-auto flex h-14 max-w-[92rem] items-center gap-3 px-4 lg:px-6">
        <button
          type="button"
          onClick={onToggleMenu}
          className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 lg:hidden"
          aria-label={menuOpen ? t("sidebar.closeMenu") : t("sidebar.openMenu")}
          aria-expanded={menuOpen}
        >
          <NavIcon name={menuOpen ? "close" : "menu"} className="h-6 w-6" />
        </button>
        <AppLogo size="sm" className="hidden bg-gradient-to-b from-blue-500 to-blue-700 text-white shadow-apple sm:flex" />
        <span className="whitespace-nowrap text-lg font-semibold tracking-tight">{t("sidebar.appName")}</span>

        {viewingDealer && (
          <div className="ml-2 hidden min-w-0 items-center gap-2 rounded-full bg-amber-50 py-1 pl-3 pr-1 text-xs text-amber-800 md:flex">
            <NavIcon name="eye" className="h-4 w-4" />
            <span className="truncate">{t("sidebar.viewing")}: <b className="font-semibold">{viewingDealer.displayName}</b> <span className="font-mono">{viewingDealer.fpsId}</span></span>
            <button type="button" onClick={clearViewingDealer} className="whitespace-nowrap rounded-full bg-white px-3 py-1 font-medium shadow-sm hover:bg-amber-100">
              {t("sidebar.exitView")}
            </button>
          </div>
        )}

        <div className="ml-auto flex items-center gap-2 sm:gap-4">
          <LanguageSwitcher />
          <Link href="/profile" className="hidden min-w-0 max-w-[16rem] text-right text-xs leading-tight text-gray-500 lg:block">
            <span className="block truncate text-sm font-medium text-gray-900">{session?.displayName || "—"}</span>
            {session?.fpsId && <span className="font-mono">FPS {session.fpsId}</span>}
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600"
            title={t("sidebar.signOut")}
            aria-label={t("sidebar.signOut")}
          >
            <NavIcon name="signOut" className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      <nav className="hidden pb-2 lg:block">
        <div className="mx-auto max-w-[92rem] overflow-x-auto px-3 [scrollbar-width:none]">
          <div ref={listRef} className="relative flex w-max gap-1">
            <span aria-hidden className="slide-pill rounded-full bg-blue-50" style={pill} />
            {groups.flatMap((g) => g.items).map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-on={active}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors focus-visible:-outline-offset-2",
                    active ? "text-blue-700" : "text-gray-500 hover:text-gray-900"
                  )}
                >
                  <NavIcon name={item.icon} className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>

      {menuOpen && (
        <nav className="menu-in absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] overflow-y-auto rounded-b-3xl bg-white px-4 pb-6 shadow-apple-lg lg:hidden">
          {viewingDealer && (
            <button type="button" onClick={() => { clearViewingDealer(); onClose(); }} className="mt-4 flex w-full items-center justify-between gap-3 rounded border border-amber-200 bg-amber-50 px-3 py-2.5 text-left text-sm text-amber-800 md:hidden">
              <span className="min-w-0 truncate">{t("sidebar.viewing")}: {viewingDealer.displayName}</span>
              <span className="whitespace-nowrap font-medium">{t("sidebar.exitView")}</span>
            </button>
          )}
          {groups.map((g) => (
            <div key={g.label} className="mt-4">
              <div className="px-3 pb-1 text-xs text-gray-400">{g.label}</div>
              {g.items.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link key={item.href} href={item.href} onClick={onClose} aria-current={active ? "page" : undefined}
                    className={cn("flex h-12 items-center gap-3 rounded-xl px-3 text-base font-medium", active ? "bg-blue-50 text-blue-700" : "text-gray-800 hover:bg-gray-50")}>
                    <NavIcon name={item.icon} className="h-5 w-5" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          ))}
          <div className="mt-5 border-t border-gray-200 px-3 pt-3 text-sm">
            {session?.displayName || "—"}
            {session?.fpsId && <div className="font-mono text-xs text-gray-500">FPS {session.fpsId}</div>}
          </div>
        </nav>
      )}
    </header>
  );
}
