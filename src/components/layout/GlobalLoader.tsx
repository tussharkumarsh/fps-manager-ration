"use client";

import { useLoadingStore } from "@/store/useLoadingStore";
import { cn } from "@/lib/utils";

/**
 * Full-screen blocking overlay with a small progress sheet, visible whenever any
 * network call (login, sync, customer import, auto-load) is in flight. The
 * overlay intercepts clicks (pointer-events-auto) so the page can't be
 * interacted with mid-request.
 */
export default function GlobalLoader() {
  const activeRequests = useLoadingStore((s) => s.activeRequests);
  const isLoading = activeRequests > 0;

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex items-center justify-center bg-apple-bg/60 backdrop-blur-[2px] transition-opacity duration-150",
        isLoading ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
      )}
      role="status"
      aria-live="polite"
      aria-label={isLoading ? "Loading" : undefined}
    >
      {isLoading && (
        <div className="menu-in w-56 rounded-2xl bg-white px-5 pb-5 pt-4 shadow-apple-lg">
          <span className="text-sm font-medium text-gray-900">Loading…</span>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-blue-100">
            <div className="loader-sweep h-full w-2/5 rounded-full bg-blue-600" />
          </div>
        </div>
      )}
    </div>
  );
}
