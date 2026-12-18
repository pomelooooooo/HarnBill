"use client";

import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { LocalePill, useI18n } from "@/components/I18nProvider";
import { HarnBillLogo } from "@/components/BrandLogos";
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

  const handleGoogleLogin = () => {
    setSubmitting(true);
    setErrorMsg(null);
    window.location.href = `/api/auth/oauth/google?next=${encodeURIComponent(effectiveNext)}`;
  };

  return (
    <TinoAppFrame>
      {/* Full-bleed Dark Charcoal Hero */}
      <header className="relative w-full overflow-hidden bg-[#141615] px-4 pb-10 tino-hero-safe-top text-white">
        <div
          className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full opacity-35 blur-2xl"
          style={{
            background: "radial-gradient(circle, #6CE052 0%, transparent 70%)",
          }}
        />

        <div className="relative z-10 mx-auto w-full max-w-md">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white shadow-md">
                <HarnBillLogo size={36} />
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
        {/* Google Login Card */}
        <section className="rounded-[26px] border border-[#E5E8E5] bg-white p-5 shadow-xs">
          <h2 className="mb-3.5 text-center text-xs font-extrabold text-[#141615]">
            {t("login.socialTitle")}
          </h2>

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogleLogin}
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-[#E2E5E2] bg-white py-3 text-xs font-extrabold text-[#141615] shadow-2xs transition hover:bg-[#F6F7F6] active:scale-[0.99] disabled:opacity-60"
          >
            {submitting ? (
              <OutlineMascotLoader size={24} />
            ) : (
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
            )}
            <span>{submitting ? t("login.loading") : t("login.google")}</span>
          </button>

          {errorMsg && (
            <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-center text-xs font-bold text-rose-600">
              {errorMsg === "line_not_configured"
                ? locale === "en"
                  ? "Please sign in with Google."
                  : "กรุณาเข้าสู่ระบบด้วย Google"
                : errorMsg}
            </p>
          )}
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
