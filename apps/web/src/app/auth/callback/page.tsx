"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { OutlineMascotLoader } from "@/components/LoadingScreen";
import { TinoAppFrame } from "@/components/TinoPrimitives";

export default function AuthCallbackPage() {
  const [statusText, setStatusText] = useState(
    "กำลังเข้าสู่ระบบด้วย Google...",
  );

  useEffect(() => {
    let cancelled = false;

    async function completeOAuth() {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(
          window.location.hash.startsWith("#")
            ? window.location.hash.slice(1)
            : window.location.hash,
        );

        const errorDesc =
          searchParams.get("error_description") ||
          hashParams.get("error_description") ||
          searchParams.get("error") ||
          hashParams.get("error");

        if (errorDesc) {
          window.location.replace(
            `/login?error=${encodeURIComponent(errorDesc)}`,
          );
          return;
        }

        const nextPath = searchParams.get("next");
        let accessToken = hashParams.get("access_token");

        if (!accessToken) {
          const code = searchParams.get("code");
          const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
          const supabaseAnonKey =
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

          if (code && supabaseUrl && supabaseAnonKey) {
            const client = createClient(supabaseUrl, supabaseAnonKey);
            const { data, error } =
              await client.auth.exchangeCodeForSession(code);
            if (error || !data.session?.access_token) {
              window.location.replace(
                `/login?error=${encodeURIComponent(
                  error?.message ?? "oauth_code_exchange_failed",
                )}`,
              );
              return;
            }
            accessToken = data.session.access_token;
          }
        }

        if (!accessToken) {
          window.location.replace("/login?error=missing_access_token");
          return;
        }

        if (!cancelled) {
          setStatusText("กำลังเชื่อมต่อโปรไฟล์ HarnBill...");
        }

        const res = await fetch("/api/auth/supabase-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accessToken,
            next: nextPath ?? undefined,
          }),
        });

        const data = (await res.json()) as {
          redirectTo?: string;
          error?: string;
        };

        if (!res.ok) {
          window.location.replace(
            `/login?error=${encodeURIComponent(
              data.error ?? "session_sync_failed",
            )}`,
          );
          return;
        }

        window.location.replace(data.redirectTo || "/");
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : "oauth_callback_error";
          window.location.replace(`/login?error=${encodeURIComponent(msg)}`);
        }
      }
    }

    void completeOAuth();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <TinoAppFrame>
      <div className="flex flex-1 flex-col items-center justify-center bg-[#141615] px-6 text-center text-white">
        <div className="tino-green-grad flex h-16 w-16 items-center justify-center rounded-3xl text-2xl font-black text-white shadow-lg">
          ฿
        </div>
        <div className="mt-5">
          <OutlineMascotLoader size={112} inverted />
        </div>
        <h1 className="mt-3 text-base font-extrabold text-white">
          {statusText}
        </h1>
        <p className="mt-1 text-xs text-white/60">
          โปรดรอสักครู่ กำลังพาคุณเข้าสู่หน้าหลัก...
        </p>
      </div>
    </TinoAppFrame>
  );
}
