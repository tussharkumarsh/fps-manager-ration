"use client";

import { useState, Suspense } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLoadingStore } from "@/store/useLoadingStore";
import { useStore } from "@/store/useStore";
import { useTranslation } from "@/lib/i18n/useTranslation";
import LanguageSwitcher from "@/components/layout/LanguageSwitcher";
import NavIcon from "@/components/layout/NavIcon";
import AppLogo from "@/components/layout/AppLogo";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/dashboard";
  const { t } = useTranslation();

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

  return (
    <div className="min-h-screen flex bg-white">
      {/* Brand panel (large screens) */}
      <div className="hidden lg:flex lg:w-[52%] relative flex-col justify-between overflow-hidden bg-blue-50 p-14 text-gray-900">
        <div aria-hidden className="glow drift absolute -inset-[15%]" />
        <div className="menu-in relative flex items-center gap-3">
          <AppLogo className="bg-gradient-to-b from-blue-500 to-blue-700 text-white shadow-apple" />
          <span className="text-lg font-semibold">{t("login.title")}</span>
        </div>
        <div className="relative max-w-2xl">
          <h2 className="login-line text-5xl font-bold leading-[1.08] tracking-tight [text-wrap:balance]">{t("login.tagline")}</h2>
          <ul className="mt-10 space-y-3 text-base text-gray-800">
            {[t("login.feature1"), t("login.feature2"), t("login.feature3")].map((f, i) => (
              <li key={f} className="login-row flex w-fit items-center gap-3 rounded-2xl bg-white/80 py-3 pl-3 pr-5 shadow-apple" style={{ "--i": i } as React.CSSProperties}>
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white"><NavIcon name={["sync", "dashboard", "language"][i]} className="h-[18px] w-[18px]" /></span>
                {f}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-gray-500">{t("login.footer")}</p>
      </div>

      {/* Sign-in */}
      <div className="flex flex-1 flex-col px-4 py-6 sm:px-8">
        <div className="flex justify-end"><LanguageSwitcher /></div>

        <div className="flex flex-1 items-center justify-center py-8">
          <div className="login-line w-full max-w-sm">
            <div className="mb-8 lg:hidden flex flex-col items-center gap-3 text-center">
              <AppLogo className="bg-gradient-to-b from-blue-500 to-blue-700 text-white shadow-apple" />
              <span className="text-lg font-semibold text-apple-label">{t("login.title")}</span>
            </div>

            <div className="mb-6">
              <h1 className="page-title">{t("login.welcome")}</h1>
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
                <label htmlFor="identifier" className="block text-sm font-medium text-apple-secondary mb-1">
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
                  <label htmlFor="password" className="block text-sm font-medium text-apple-secondary">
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

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
