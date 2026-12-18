"use client";

import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import type { AuthProvider } from "@harnbill/core";
import { LocalePill, useI18n } from "@/components/I18nProvider";
import { OutlineMascotLoader } from "@/components/LoadingScreen";
import { TinoAppFrame } from "@/components/TinoPrimitives";

export interface LoginClientProps {
  nextPath?: string;
  storeMode?: "supabase" | "demo";
  error?: string | null;
}

export function LoginClient({
  nextPath = "/",
  error: initialError = null,
}: LoginClientProps) {
  const { locale, t } = useI18n();
  const [effectiveNext, setEffectiveNext] = useState<string>(nextPath || "/");
  const [authTab, setAuthTab] = useState<"login" | "register">("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const queryNext = params.get("next");
    if (queryNext && queryNext.startsWith("/")) {
      setEffectiveNext(queryNext);
    } else if (nextPath) {
      setEffectiveNext(nextPath);
    }
    const queryErr = params.get("error");
    if (queryErr) setErrorMsg(queryErr);
  }, [nextPath]);

  const navigateAfterLogin = (targetUrl: string, needsPinSetup?: boolean) => {
    if (typeof window === "undefined") return;
    if (needsPinSetup) {
      try {
        window.sessionStorage.setItem("harnbill_welcome_pin", "1");
      } catch {
        // ignore storage errors
      }
    }
    window.location.href = targetUrl || "/";
  };

  const handleSocialLogin = (provider: Exclude<AuthProvider, "email">) => {
    setSubmitting(true);
    setErrorMsg(null);
    const target = `/api/auth/oauth/${provider}?next=${encodeURIComponent(effectiveNext)}`;
    window.location.href = target;
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const endpoint =
        authTab === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        authTab === "register"
          ? {
              displayName: displayName.trim() || "HarnBill User",
              email: email.trim(),
              password,
              preferredLocale: locale,
            }
          : {
              email: email.trim(),
              password,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.user) {
        navigateAfterLogin(
          effectiveNext,
          data.needsPinSetup !== undefined
            ? Boolean(data.needsPinSetup)
            : authTab === "register",
        );
      } else {
        setErrorMsg(data.error ?? t("login.failed"));
        setSubmitting(false);
      }
    } catch {
      setErrorMsg(t("login.failed"));
      setSubmitting(false);
    }
  };

  const resolvedErrorMsg =
    errorMsg === "line_not_configured"
      ? locale === "en"
        ? "LINE Login is not configured yet. Please sign in with Google, Facebook, or Email."
        : "LINE Login ยังไม่เปิดใช้งาน กรุณาเข้าสู่ระบบด้วย Google, Facebook หรืออีเมล"
      : errorMsg;

  return (
    <TinoAppFrame>
      {/* Full-bleed Dark Charcoal Hero */}
      <header className="relative w-full overflow-hidden bg-[#141615] px-4 pb-10 pt-[calc(1.25rem+env(safe-area-inset-top))] text-white">
        <div
          className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full opacity-35 blur-2xl"
          style={{
            background: "radial-gradient(circle, #6CE052 0%, transparent 70%)",
          }}
        />

        <div className="relative z-10 mx-auto w-full max-w-md">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="tino-green-grad flex h-10 w-10 items-center justify-center rounded-2xl text-xl font-black text-white shadow-md">
                ฿
              </div>
              <div>
                <h1 className="text-lg font-black tracking-tight text-white">
                  HarnBill
                </h1>
                <p className="text-[11px] text-white/60">{t("app.tagline")}</p>
              </div>
            </div>

            <LocalePill />
          </div>

          <p className="mt-4 text-xs leading-relaxed text-white/75">
            {t("login.heroDesc")}
          </p>
        </div>
      </header>

      <main className="relative z-10 -mt-6 mx-auto w-full max-w-md flex-1 space-y-3.5 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        {/* Social OAuth + Email Card */}
        <section className="rounded-[26px] border border-[#E5E8E5] bg-white p-4 shadow-xs">
          <h2 className="mb-3 text-center text-xs font-extrabold text-[#141615]">
            {t("login.socialTitle")}
          </h2>

          {/* Google / LINE / Facebook */}
          <div className="space-y-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSocialLogin("google")}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-[#E2E5E2] bg-white py-2.5 text-xs font-extrabold text-[#141615] shadow-2xs transition hover:bg-[#F6F7F6] disabled:opacity-60"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10 0 12s.4 3.8 1.2 5.4l4-3.1Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3.1c1-2.9 3.7-4.9 6.8-4.9Z"
                />
              </svg>
              <span>{t("login.google")}</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSocialLogin("line")}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[#06C755] py-2.5 text-xs font-extrabold text-white shadow-2xs transition hover:brightness-95 disabled:opacity-60"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M12 2C6.48 2 2 5.79 2 10.46c0 4.18 3.69 7.69 8.67 8.35.34.07.8.22.92.51.1.26.07.67.03.93l-.15.89c-.04.26-.21 1.03.9.56 1.11-.47 6-3.53 8.19-6.05C22.07 14.01 22 12.33 22 10.46 22 5.79 17.52 2 12 2Z" />
              </svg>
              <span>{t("login.line")}</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSocialLogin("facebook")}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[#1877F2] py-2.5 text-xs font-extrabold text-white shadow-2xs transition hover:brightness-95 disabled:opacity-60"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.99 3.66 9.13 8.44 9.88v-6.99H7.9V12h2.54V9.8c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99C18.34 21.13 22 16.99 22 12Z" />
              </svg>
              <span>{t("login.facebook")}</span>
            </button>
          </div>

          {/* Divider */}
          <div className="my-3.5 flex items-center gap-2 text-[11px] font-bold text-[#9CA3AF]">
            <div className="h-px flex-1 bg-[#EAECE9]" />
            <span>{t("login.orEmail")}</span>
            <div className="h-px flex-1 bg-[#EAECE9]" />
          </div>

          {/* Login / Register Pill Switcher */}
          <div className="grid grid-cols-2 rounded-full bg-[#EAECE9] p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setAuthTab("login");
                setErrorMsg(null);
              }}
              className={`rounded-full py-1.5 transition ${
                authTab === "login"
                  ? "bg-[#181A18] text-[#6CE052]"
                  : "text-[#5A625B]"
              }`}
            >
              {t("login.tabLogin")}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab("register");
                setErrorMsg(null);
              }}
              className={`rounded-full py-1.5 transition ${
                authTab === "register"
                  ? "bg-[#181A18] text-[#6CE052]"
                  : "text-[#5A625B]"
              }`}
            >
              {t("login.tabRegister")}
            </button>
          </div>

          <form onSubmit={handleEmailSubmit} className="mt-3 space-y-2">
            {authTab === "register" && (
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={t("login.phName")}
                className="w-full rounded-xl border border-[#E2E5E2] bg-[#F6F7F6] px-3 py-2 text-xs font-bold text-[#141615] focus:border-[#2EA63A] focus:outline-none"
              />
            )}

            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("login.phEmail")}
              className="w-full rounded-xl border border-[#E2E5E2] bg-[#F6F7F6] px-3 py-2 text-xs font-bold text-[#141615] focus:border-[#2EA63A] focus:outline-none"
            />

            <input
              type="password"
              required
              minLength={4}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("login.phPassword")}
              className="w-full rounded-xl border border-[#E2E5E2] bg-[#F6F7F6] px-3 py-2 text-xs font-bold text-[#141615] focus:border-[#2EA63A] focus:outline-none"
            />

            {resolvedErrorMsg && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600">
                {resolvedErrorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="tino-green-btn inline-flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-xs font-extrabold text-white transition active:scale-[0.99] disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <OutlineMascotLoader size={24} inverted />
                  <span>{t("login.loading")}</span>
                </>
              ) : authTab === "login" ? (
                t("login.submitLogin")
              ) : (
                t("login.submitRegister")
              )}
            </button>
          </form>
        </section>

        {/* Security Feature Highlight Card */}
        <div className="flex w-full items-center justify-between rounded-[22px] bg-[#181A18] px-4 py-3 text-left text-white shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#6CE052]/20 text-[#6CE052]">
              <Lock size={17} />
            </span>
            <div>
              <div className="text-xs font-extrabold text-white">
                {t("login.pinBadgeTitle")}
              </div>
              <div className="text-[11px] text-white/60">
                {t("login.pinBadgeSub")}
              </div>
            </div>
          </div>
          <span className="rounded-full bg-[#6CE052] px-2.5 py-1 text-[11px] font-black text-[#141615]">
            PIN
          </span>
        </div>
      </main>
    </TinoAppFrame>
  );
}

export default LoginClient;
