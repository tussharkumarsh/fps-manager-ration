"use client";

import { useState, Suspense } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLoadingStore } from "@/store/useLoadingStore";
import { useStore } from "@/store/useStore";
import { useTranslation } from "@/lib/i18n/useTranslation";
import { LANGUAGES } from "@/lib/i18n/translations";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/dashboard";
  const { t, language, setLanguage } = useTranslation();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    useLoadingStore.getState().start();

    const result = await signIn("credentials", {
      identifier,
      password,
      redirect: false,
    });

    useLoadingStore.getState().stop();
    setLoading(false);

    if (!result || result.error) {
      setError(result?.code === "locked" ? t("login.tooManyAttempts") : t("login.invalidCredentials"));
      return;
    }

    // Every login starts from a clean slate — any data cached in this
    // browser from a previous session (possibly stale, e.g. another device
    // synced new records since) is wiped so the destination page always
    // re-reads fresh data from the DB instead of showing leftovers.
    useStore.getState().resetSessionCache();

    router.push(callbackUrl);
    router.refresh();
  }

  const languageSwitch = (
    <div className="flex w-fit gap-0.5 p-0.5 rounded-lg bg-apple-fill">
      {LANGUAGES.map((lang) => (
        <button
          key={lang.code}
          type="button"
          onClick={() => setLanguage(lang.code)}
          className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
            language === lang.code
              ? "bg-white text-apple-label shadow-sm"
              : "text-apple-secondary hover:text-apple-label"
          }`}
        >
          {lang.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-apple-bg">
      {/* Brand panel (large screens) */}
      <div className="hidden lg:flex lg:w-[44%] flex-col justify-between bg-blue-600 p-12 text-white">
        <div className="flex items-center gap-3">
          <Logo className="bg-white/15 text-white" />
          <span className="text-lg font-semibold">{t("login.title")}</span>
        </div>
        <div className="max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">{t("login.tagline")}</h2>
          <ul className="mt-8 space-y-4 text-sm text-blue-50">
            {[t("login.feature1"), t("login.feature2"), t("login.feature3")].map((f) => (
              <li key={f} className="flex gap-3">
                <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-white/20 text-[11px]">✓</span>
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-blue-200">{t("login.footer")}</p>
      </div>

      {/* Sign-in */}
      <div className="flex flex-1 flex-col px-4 py-6 sm:px-8">
        <div className="flex justify-end">{languageSwitch}</div>

        <div className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-sm">
            <div className="mb-8 lg:hidden flex flex-col items-center gap-3 text-center">
              <Logo className="bg-blue-600 text-white" />
              <span className="text-lg font-semibold text-apple-label">{t("login.title")}</span>
            </div>

            <div className="mb-6">
              <h1 className="text-2xl font-semibold tracking-tight text-apple-label">{t("login.welcome")}</h1>
              <p className="text-sm text-apple-secondary mt-1">{t("login.subtitle")}</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div role="alert" className="flex items-start gap-2 text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2.5">
                  <span aria-hidden className="font-semibold">!</span>
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label htmlFor="identifier" className="block text-[13px] font-medium text-apple-secondary mb-1">
                  {t("login.loginId")}
                </label>
                <input
                  id="identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                  autoFocus
                  autoComplete="username"
                  className="input-field py-2.5"
                  placeholder={t("login.idPlaceholder")}
                />
              </div>

              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <label htmlFor="password" className="block text-[13px] font-medium text-apple-secondary">
                    {t("login.password")}
                  </label>
                  <button type="button" onClick={() => setShowPassword((v) => !v)}
                    className="text-xs font-medium text-blue-600 hover:underline">
                    {showPassword ? t("login.hide") : t("login.show")}
                  </button>
                </div>
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="input-field py-2.5"
                  placeholder="••••••••"
                />
              </div>

              <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
                {loading ? t("login.signingIn") : t("login.signIn")}
              </button>
            </form>

            <p className="mt-6 text-center text-xs text-apple-secondary">{t("login.forgot")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The app's mark: a shop, in a rounded square. */
function Logo({ className }: { className: string }) {
  return (
    <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${className}`}>
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 9l1.5-5h15L21 9" />
        <path d="M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0" />
        <path d="M5 12v8h14v-8" />
        <path d="M10 20v-5h4v5" />
      </svg>
    </span>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
