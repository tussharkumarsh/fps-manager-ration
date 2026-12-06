"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { useSession } from "next-auth/react";
import { apiFetch } from "@/lib/apiFetch";

interface SchemePrefsState {
  /** Schemes the signed-in user shows across the app (Customer Master, Dashboard, Transactions, Reports); empty = all. */
  schemes: string[];
  /** Which account the list was loaded for ("" = not yet). */
  loadedFor: string;
  load: (account: string) => Promise<void>;
  save: (schemes: string[]) => Promise<void>;
}

/** The scheme choice from the user's Profile, read from the server once per account. */
const useSchemePrefsStore = create<SchemePrefsState>((set, get) => ({
  schemes: [],
  loadedFor: "",
  load: async (account) => {
    if (!account || get().loadedFor === account) return;
    set({ schemes: [], loadedFor: account });
    try {
      const res = await apiFetch("/api/profile");
      const data = await res.json();
      if (data.success && get().loadedFor === account) set({ schemes: data.profile?.visibleSchemes ?? [] });
    } catch {
      // Leave the list empty: every scheme shows, which hides nothing.
    }
  },
  save: async (schemes) => {
    const res = await apiFetch("/api/profile/schemes", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ schemes }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || "Failed to save");
    set({ schemes });
  },
}));

/** The signed-in user's chosen schemes (loaded on first use) and a way to save new ones. */
export function useSchemePrefs() {
  const { data: session } = useSession();
  const account = session?.fpsId ?? "";
  const { schemes, loadedFor, load, save } = useSchemePrefsStore();
  useEffect(() => { load(account); }, [account, load]);
  return { schemes: loadedFor === account ? schemes : [], save };
}
