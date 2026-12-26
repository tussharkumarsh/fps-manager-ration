"use client";

import { useLayoutEffect, useRef, useState } from "react";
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
 * The app's header: name, language and account on the first line, the pages
 * on the second with a marker that slides to the current one. Below lg the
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

  // Where the marker sits: measured from the current link, again when labels change width.
  const listRef = useRef<HTMLDivElement>(null);
  const [marker, setMarker] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const link = list.querySelector<HTMLElement>('[aria-current="page"]');
      setMarker(link && link.offsetWidth > 0 ? { x: link.offsetLeft, w: link.offsetWidth } : null);
    };
    measure();
    list.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [pathname, language, isAdmin]);

  const handleSignOut = () => {
    // Belt-and-suspenders alongside syncSessionIdentity: wipes this
    // account's cached data immediately on sign-out rather than waiting for
    // the next login to detect the identity change — matters most on a
    // shared computer.
    useStore.getState().syncSessionIdentity("");
    signOut({ callbackUrl: "/login" });
  };

  return (
    <header className="no-print relative z-40 flex-shrink-0 bg-gray-900 text-white">
      <div className="mx-auto flex h-14 max-w-[92rem] items-center gap-3 px-4 lg:px-6">
        <button
          type="button"
          onClick={onToggleMenu}
          className="-ml-2 flex h-11 w-11 items-center justify-center text-gray-200 hover:text-white lg:hidden"
          aria-label={menuOpen ? t("sidebar.closeMenu") : t("sidebar.openMenu")}
          aria-expanded={menuOpen}
        >
          <NavIcon name={menuOpen ? "close" : "menu"} className="h-6 w-6" />
        </button>
        <AppLogo size="sm" className="hidden bg-white text-gray-900 sm:flex" />
        <span className="whitespace-nowrap text-lg font-semibold tracking-tight">{t("sidebar.appName")}</span>

        {viewingDealer && (
          <div className="ml-2 hidden min-w-0 items-center gap-2 border-l border-gray-600 pl-4 text-xs text-amber-200 md:flex">
            <NavIcon name="eye" className="h-4 w-4" />
            <span className="truncate">{t("sidebar.viewing")}: <b className="font-semibold">{viewingDealer.displayName}</b> <span className="font-mono">{viewingDealer.fpsId}</span></span>
            <button type="button" onClick={clearViewingDealer} className="whitespace-nowrap rounded border border-amber-200 px-2 py-1 font-medium hover:bg-amber-200 hover:text-gray-900">
              {t("sidebar.exitView")}
            </button>
          </div>
        )}

        <div className="ml-auto flex items-center gap-2 sm:gap-4">
          <LanguageSwitcher />
          <Link href="/profile" className="hidden min-w-0 max-w-[16rem] text-right text-xs leading-tight text-gray-300 hover:text-white lg:block">
            <span className="block truncate text-sm font-medium text-white">{session?.displayName || "—"}</span>
            {session?.fpsId && <span className="font-mono">FPS {session.fpsId}</span>}
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
            title={t("sidebar.signOut")}
            aria-label={t("sidebar.signOut")}
          >
            <NavIcon name="signOut" className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      <nav className="hidden border-t border-gray-700 lg:block">
        <div className="mx-auto max-w-[92rem] overflow-x-auto px-3 [scrollbar-width:none]">
          <div ref={listRef} className="relative flex w-max">
            {groups.flatMap((g) => g.items).map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-2 whitespace-nowrap px-3 text-sm font-medium transition-colors focus-visible:-outline-offset-2",
                    active ? "text-white" : "text-gray-300 hover:text-white"
                  )}
                >
                  <NavIcon name={item.icon} className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
            {marker && (
              <span
                aria-hidden
                className="absolute bottom-0 left-0 h-[3px] w-px origin-left bg-blue-400 transition-transform duration-500 ease-[var(--ease-out)]"
                style={{ transform: `translateX(${marker.x}px) scaleX(${marker.w})` }}
              />
            )}
          </div>
        </div>
      </nav>

      {menuOpen && (
        <nav className="menu-in absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-gray-700 bg-gray-900 px-4 pb-6 shadow-apple-lg lg:hidden">
          {viewingDealer && (
            <button type="button" onClick={() => { clearViewingDealer(); onClose(); }} className="mt-4 flex w-full items-center justify-between gap-3 rounded border border-amber-200 px-3 py-2.5 text-left text-sm text-amber-200 md:hidden">
              <span className="min-w-0 truncate">{t("sidebar.viewing")}: {viewingDealer.displayName}</span>
              <span className="whitespace-nowrap font-medium">{t("sidebar.exitView")}</span>
            </button>
          )}
          {groups.map((g) => (
            <div key={g.label} className="mt-4">
              <div className="pb-1 text-xs text-gray-300">{g.label}</div>
              {g.items.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link key={item.href} href={item.href} onClick={onClose} aria-current={active ? "page" : undefined}
                    className={cn("flex h-12 items-center gap-3 border-t border-gray-700 text-base font-medium", active ? "text-blue-300" : "text-white")}>
                    <NavIcon name={item.icon} className="h-5 w-5" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          ))}
          <div className="mt-5 border-t border-gray-700 pt-3 text-sm">
            {session?.displayName || "—"}
            {session?.fpsId && <div className="font-mono text-xs text-gray-300">FPS {session.fpsId}</div>}
          </div>
        </nav>
      )}
    </header>
  );
}
