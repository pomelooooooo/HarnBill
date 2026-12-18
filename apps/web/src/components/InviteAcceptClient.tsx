"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, Receipt, UserPlus } from "lucide-react";
import type { InviteInfo, UserProfile } from "@harnbill/core";
import { HarnBillLogo } from "@/components/BrandLogos";
import { LocalePill, useI18n } from "@/components/I18nProvider";
import { OutlineMascotLoader } from "@/components/LoadingScreen";
import { TinoAppFrame, getAvatarInitial } from "@/components/TinoPrimitives";

export interface InviteAcceptClientProps {
  invite?: InviteInfo | null;
  initialInvite?: InviteInfo | null;
  code?: string;
  billId?: string | null;
  currentUser?: UserProfile | null;
}

export function InviteAcceptClient({
  invite: inviteProp,
  initialInvite,
  code: codeProp,
  billId: billIdProp,
  currentUser = null,
}: InviteAcceptClientProps) {
  const { t } = useI18n();
  const [invite, setInvite] = useState<InviteInfo | null>(
    inviteProp ?? initialInvite ?? null,
  );
  const [loadingInvite, setLoadingInvite] = useState<boolean>(
    !(inviteProp ?? initialInvite) && Boolean(codeProp),
  );
  const [accepting, setAccepting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (inviteProp !== undefined) {
      setInvite(inviteProp);
      return;
    }
    if (initialInvite !== undefined) {
      setInvite(initialInvite);
      return;
    }
    if (!codeProp) return;

    let cancelled = false;
    setLoadingInvite(true);
    const qs = billIdProp ? `?bill=${encodeURIComponent(billIdProp)}` : "";
    fetch(`/api/invite/${encodeURIComponent(codeProp)}${qs}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) {
          setInvite(data?.invite ?? null);
          setLoadingInvite(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingInvite(false);
      });

    return () => {
      cancelled = true;
    };
  }, [inviteProp, initialInvite, codeProp, billIdProp]);

  const effectiveCode = invite?.code ?? codeProp ?? "";
  const effectiveBillId = invite?.billId ?? billIdProp ?? undefined;

  const returnPath = `/invite/${encodeURIComponent(effectiveCode)}${
    effectiveBillId ? `?bill=${encodeURIComponent(effectiveBillId)}` : ""
  }`;

  const handleAcceptInvite = async () => {
    if (!invite) return;
    setAccepting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/invite/${encodeURIComponent(invite.code)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ billId: effectiveBillId }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const destination =
          data.redirectTo ??
          (data.billToken
            ? `/p/${data.billToken}`
            : invite.billShareToken
              ? `/p/${invite.billShareToken}`
              : "/");
        window.location.href = destination;
      } else {
        setErrorMsg(data.error ?? "Failed to accept invite");
        setAccepting(false);
      }
    } catch {
      setErrorMsg("Failed to accept invite");
      setAccepting(false);
    }
  };

  const handleCopyOwnLink = async () => {
    const fullUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${returnPath}`
        : returnPath;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  return (
    <TinoAppFrame>
      <header className="relative w-full overflow-hidden bg-[#141615] px-4 pb-9 tino-hero-safe-top text-white">
        <div
          className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full opacity-35 blur-2xl"
          style={{
            background: "radial-gradient(circle, #6CE052 0%, transparent 70%)",
          }}
        />
        <div className="relative z-10 mx-auto flex w-full max-w-2xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
            >
              <ArrowLeft size={16} />
            </Link>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white shadow-xs">
              <HarnBillLogo size={28} />
            </div>
            <div>
              <div className="text-sm font-black text-white">HarnBill</div>
              <div className="text-[11px] text-white/60">
                {t("invite.headerSub")}
              </div>
            </div>
          </div>

          <LocalePill />
        </div>
      </header>

      <main className="relative z-10 -mt-5 mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
        {loadingInvite ? (
          <div className="flex flex-col items-center justify-center rounded-[26px] border border-[#E5E8E5] bg-white p-8 text-center shadow-xs">
            <OutlineMascotLoader size={36} />
          </div>
        ) : !invite ? (
          <section className="rounded-[26px] border border-[#E5E8E5] bg-white p-6 text-center shadow-xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-xl font-black text-rose-500">
              !
            </div>
            <h1 className="mt-3 text-base font-extrabold text-[#141615]">
              {t("invite.notFoundTitle")}
            </h1>
            <p className="mt-1 text-xs text-[#5A625B]">
              {t("invite.notFoundSub")}
            </p>
            <Link
              href="/"
              className="tino-green-btn mt-5 inline-flex w-full items-center justify-center rounded-full py-3 text-xs font-extrabold text-white"
            >
              {t("invite.backHome")}
            </Link>
          </section>
        ) : (
          <section className="rounded-[28px] border border-[#E5E8E5] bg-white p-5 text-center shadow-xs">
            <div
              style={{
                backgroundColor: invite.inviter.avatarColor || "#2EA63A",
              }}
              className="mx-auto flex h-16 w-16 items-center justify-center rounded-full text-2xl font-black text-white shadow-md ring-4 ring-[#EAF9E6]"
            >
              {getAvatarInitial(invite.inviter.displayName)}
            </div>

            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#F6F7F6] px-3 py-1 text-[11px] font-extrabold text-[#4B524C]">
              <span>ID: {invite.inviter.friendCode}</span>
              <span>•</span>
              <span className="uppercase">{invite.inviter.authProvider}</span>
            </div>

            <h1 className="mt-3 text-base font-black text-[#141615]">
              {t("invite.inviterLabel", { name: invite.inviter.displayName })}
            </h1>

            {invite.billTitle && (
              <div className="mt-4 rounded-2xl border border-[#2EA63A]/30 bg-[#EAF9E6] p-3.5 text-left">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#228B2E]">
                  <Receipt size={15} />
                  <span>{t("invite.billInviteTitle")}</span>
                </div>
                <div className="mt-1 text-sm font-black text-[#141615]">
                  {invite.billTitle}
                </div>
              </div>
            )}

            {errorMsg && (
              <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600">
                {errorMsg}
              </p>
            )}

            {!currentUser ? (
              <div className="mt-5 space-y-3">
                <p className="text-xs text-[#5A625B]">
                  {t("invite.loginPrompt")}
                </p>
                <Link
                  href={`/login?next=${encodeURIComponent(returnPath)}`}
                  className="tino-green-btn inline-flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-xs font-extrabold text-white"
                >
                  <UserPlus size={15} />
                  <span>{t("invite.loginCta")}</span>
                </Link>
              </div>
            ) : currentUser.id === invite.inviter.id ? (
              <div className="mt-5 space-y-2.5">
                <p className="text-xs text-[#5A625B]">{t("invite.selfNote")}</p>
                <button
                  type="button"
                  onClick={() => void handleCopyOwnLink()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#181A18] py-3 text-xs font-extrabold text-[#6CE052]"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>
                    {copied ? t("fqr.copied") : t("fqr.copyLink")}
                  </span>
                </button>
                <Link
                  href="/"
                  className="inline-flex w-full items-center justify-center rounded-full bg-[#F2F4F2] py-2.5 text-xs font-extrabold text-[#141615]"
                >
                  {t("invite.backHome")}
                </Link>
              </div>
            ) : (
              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  disabled={accepting}
                  onClick={() => void handleAcceptInvite()}
                  className="tino-green-btn inline-flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-xs font-extrabold text-white transition active:scale-[0.98] disabled:opacity-60"
                >
                  {accepting ? (
                    <OutlineMascotLoader size={24} inverted />
                  ) : (
                    <UserPlus size={15} />
                  )}
                  <span>
                    {accepting
                      ? t("invite.accepting")
                      : invite.billTitle || effectiveBillId
                        ? t("invite.acceptBillCta")
                        : t("invite.acceptFriendCta")}
                  </span>
                </button>
              </div>
            )}
          </section>
        )}
      </main>
    </TinoAppFrame>
  );
}

export default InviteAcceptClient;
