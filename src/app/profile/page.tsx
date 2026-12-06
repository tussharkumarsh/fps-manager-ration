"use client";

import { useEffect, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { useTranslation } from "@/lib/i18n/useTranslation";
import SchemePicker from "@/components/profile/SchemePicker";

interface UserProfile {
  fpsId: string;
  distCode: string;
  username: string;
  displayName: string;
  role: "dealer" | "admin";
  createdAt: string;
  active: boolean;
}

export default function ProfilePage() {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadError, setLoadError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [changeMessage, setChangeMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [changing, setChanging] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch("/api/profile");
        const data = await res.json();
        if (!data.success) throw new Error(data.error || "Failed to load profile");
        setProfile(data.profile);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Failed to load profile");
      }
    })();
  }, []);

  const tooShort = newPassword.length > 0 && newPassword.length < 6;
  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangeMessage(null);

    if (newPassword.length < 6) {
      setChangeMessage({ ok: false, text: t("profile.pwTooShort") });
      return;
    }
    if (newPassword !== confirmPassword) {
      setChangeMessage({ ok: false, text: t("profile.pwMismatch") });
      return;
    }

    setChanging(true);
    try {
      const res = await apiFetch("/api/profile/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to change password");
      setChangeMessage({ ok: true, text: t("profile.pwChanged") });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setChangeMessage({ ok: false, text: err instanceof Error ? err.message : "Failed to change password" });
    } finally {
      setChanging(false);
    }
  };

  const initials = (profile?.displayName || profile?.username || "?")
    .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const pwType = showPasswords ? "text" : "password";

  return (
    <div className="p-6 space-y-5 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{t("profile.title")}</h1>
        <p className="text-sm text-gray-500 mt-1">{t("profile.subtitle")}</p>
      </div>

      {loadError && <div className="text-sm px-4 py-3 rounded-xl bg-red-50 text-red-700">{loadError}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Who you are */}
        <div className="card overflow-hidden">
          {!profile && !loadError && <div className="p-6 text-sm text-gray-500">{t("common.loading")}</div>}
          {profile && (
            <>
              <div className="flex items-center gap-4 p-5 border-b border-gray-100">
                <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full bg-blue-600 text-lg font-semibold text-white">
                  {initials}
                </div>
                <div className="min-w-0">
                  <div className="text-base font-semibold text-gray-900 break-words">{profile.displayName || profile.username}</div>
                  <div className="text-sm text-gray-500">@{profile.username}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                      {profile.role === "admin" ? t("profile.roleAdmin") : t("profile.roleDealer")}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${profile.active ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-600"}`}>
                      {profile.active ? t("profile.active") : t("profile.inactive")}
                    </span>
                  </div>
                </div>
              </div>
              <dl className="divide-y divide-gray-100 text-sm">
                <Row label={t("profile.fpsId")} mono>{profile.fpsId}</Row>
                <Row label={t("profile.districtCode")} mono>{profile.distCode}</Row>
                <Row label={t("profile.displayName")}>{profile.displayName || "—"}</Row>
                <Row label={t("profile.accountCreated")}>
                  {profile.createdAt ? new Date(profile.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}
                </Row>
              </dl>
            </>
          )}
        </div>

        {/* Change password */}
        <div className="card p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">{t("profile.changePassword")}</h3>
              <p className="text-xs text-gray-500 mt-0.5">{t("profile.pwHint")}</p>
            </div>
            <button type="button" onClick={() => setShowPasswords((v) => !v)}
              className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap">
              {showPasswords ? t("profile.hide") : t("profile.show")}
            </button>
          </div>
          <form onSubmit={handleChangePassword} className="space-y-4">
            <Field label={t("profile.currentPassword")}>
              <input type={pwType} value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)}
                className="input-field" autoComplete="current-password" required />
            </Field>
            <Field label={t("profile.newPassword")} error={tooShort ? t("profile.pwTooShort") : undefined}>
              <input type={pwType} value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                className="input-field" autoComplete="new-password" required minLength={6} />
            </Field>
            <Field label={t("profile.confirmNewPassword")}
              error={mismatch ? t("profile.pwMismatch") : undefined}
              ok={!mismatch && confirmPassword.length >= 6 ? t("profile.pwMatch") : undefined}>
              <input type={pwType} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
                className="input-field" autoComplete="new-password" required minLength={6} />
            </Field>
            <button type="submit" disabled={changing || tooShort || mismatch} className="btn-primary w-full">
              {changing ? t("profile.changing") : t("profile.changePassword")}
            </button>
            {changeMessage && (
              <div className={`text-sm px-3 py-2 rounded-lg ${changeMessage.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                {changeMessage.ok ? "✓" : "✕"} {changeMessage.text}
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Which schemes Customer Master and the Dashboard show */}
      <SchemePicker />
    </div>
  );
}

function Row({ label, mono, children }: { label: string; mono?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3">
      <dt className="text-gray-500">{label}</dt>
      <dd className={`text-right text-gray-900 ${mono ? "font-mono" : ""}`}>{children}</dd>
    </div>
  );
}

function Field({ label, error, ok, children }: { label: string; error?: string; ok?: string; children: ReactNode }) {
  return (
    <div>
      <label className="text-xs font-medium text-gray-600 block mb-1">{label}</label>
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {!error && ok && <p className="mt-1 text-xs text-emerald-600">✓ {ok}</p>}
    </div>
  );
}
