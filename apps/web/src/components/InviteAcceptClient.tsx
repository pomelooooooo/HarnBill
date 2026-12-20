"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, Receipt, UserPlus } from "lucide-react";
import {
  formatThb,
  type InviteInfo,
  type UserProfile,
} from "@harnbill/core";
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

function matchesUserName(memberName: string, displayName: string): boolean {
  const p = memberName.trim().toLowerCase();
  const d = displayName.trim().toLowerCase();
  if (!p || !d) return false;
  return p === d || p.startsWith(`${d} `) || p.startsWith(`${d}(`);
}

export function InviteAcceptClient({
  invite: inviteProp,
  initialInvite,
  code: codeProp,
  billId: billIdProp,
  currentUser = null,
}: InviteAcceptClientProps) {
  const { locale, t } = useI18n();
  const [invite, setInvite] = useState<InviteInfo | null>(
    inviteProp ?? initialInvite ?? null,
  );
  const [loadingInvite, setLoadingInvite] = useState<boolean>(
    !(inviteProp ?? initialInvite) && Boolean(codeProp),
  );
  const [accepting, setAccepting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedShareId, setSelectedShareId] = useState<string | null>(null);
  const [joinAsNew, setJoinAsNew] = useState(false);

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
  const isBillInvite = Boolean(invite?.billTitle || effectiveBillId);

  const alreadyClaimedShare = useMemo(
    () => invite?.billShares?.find((s) => s.isClaimedByMe) ?? null,
    [invite?.billShares],
  );
  const unclaimedShares = useMemo(
    () => (invite?.billShares ?? []).filter((s) => !s.claimed),
    [invite?.billShares],
  );

  useEffect(() => {
    if (!invite || !currentUser || !invite.billShares) return;
    if (currentUser.id === invite.inviter.id) return;

    const mine = invite.billShares.find((s) => s.isClaimedByMe);
    if (mine) {
      setSelectedShareId(mine.id);
      setJoinAsNew(false);
      return;
    }

    const unclaimed = invite.billShares.filter((s) => !s.claimed);
    const matchedByName = unclaimed.find((s) =>
      matchesUserName(s.participantName, currentUser.displayName),
    );
    if (matchedByName) {
      setSelectedShareId(matchedByName.id);
      setJoinAsNew(false);
    } else if (unclaimed.length === 1 && unclaimed[0]) {
      setSelectedShareId(unclaimed[0].id);
      setJoinAsNew(false);
    } else if (unclaimed.length === 0) {
      setSelectedShareId(null);
      setJoinAsNew(true);
    } else {
      setSelectedShareId(null);
      setJoinAsNew(false);
    }
  }, [invite, currentUser]);

  const returnPath = `/invite/${encodeURIComponent(effectiveCode)}${
    effectiveBillId ? `?bill=${encodeURIComponent(effectiveBillId)}` : ""
  }`;

  const needsShareChoice =
    Boolean(currentUser) &&
    Boolean(invite) &&
    currentUser?.id !== invite?.inviter.id &&
    Boolean(invite?.billId) &&
    Boolean(invite?.billShares) &&
    !alreadyClaimedShare;

  const submitDisabled =
    accepting || (needsShareChoice && !selectedShareId && !joinAsNew);

  const handleAcceptInvite = async () => {
    if (!invite) return;
    setAccepting(true);
    setErrorMsg(null);
    try {
      const payload: Record<string, unknown> = {
        billId: effectiveBillId,
      };
      if (effectiveBillId && !alreadyClaimedShare) {
        if (joinAsNew) {
          payload.joinAsNew = true;
        } else if (selectedShareId) {
          payload.shareId = selectedShareId;
        }
      }
      const res = await fetch(
        `/api/invite/${encodeURIComponent(invite.code)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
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
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#228B2E]">
                    <Receipt size={15} />
                    <span>{t("invite.billInviteTitle")}</span>
                  </div>
                  {typeof invite.billTotalSatang === "number" && (
                    <span className="tabular-nums text-xs font-black text-[#141615]">
                      {formatThb(invite.billTotalSatang)}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-sm font-black text-[#141615]">
                  {invite.billTitle}
                </div>
              </div>
            )}

            {alreadyClaimedShare && (
              <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#EAF9E6] px-3 py-1.5 text-xs font-extrabold text-[#228B2E]">
                <Check size={14} strokeWidth={3} />
                <span>
                  {locale === "en"
                    ? `You're already in this bill (${alreadyClaimedShare.participantName})`
                    : `คุณอยู่ในบิลนี้แล้ว (${alreadyClaimedShare.participantName})`}
                </span>
              </div>
            )}

            {needsShareChoice && (
              <div className="mt-4 space-y-2 rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6]/70 p-3.5 text-left">
                <div className="text-xs font-extrabold text-[#141615]">
                  {locale === "en"
                    ? "Select your name in this bill (or join as a new member)"
                    : "เลือกชื่อของคุณในบิลนี้ (หรือเข้าร่วมเป็นสมาชิกใหม่)"}
                </div>
                <div className="space-y-1.5">
                  {unclaimedShares.map((s) => {
                    const selected = !joinAsNew && selectedShareId === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setJoinAsNew(false);
                          setSelectedShareId(s.id);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs transition ${
                          selected
                            ? "border-2 border-[#2EA63A] bg-[#EAF9E6]"
                            : "border-[#E5E8E5] bg-white hover:bg-[#F6F7F6]"
                        }`}
                      >
                        <span className="font-bold text-[#141615]">
                          {s.participantName}
                        </span>
                        <span className="tabular-nums flex items-center gap-1.5 font-extrabold text-[#141615]">
                          <span>{formatThb(s.amountSatang)}</span>
                          {selected && (
                            <Check
                              size={14}
                              strokeWidth={3}
                              className="text-[#2EA63A]"
                            />
                          )}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setJoinAsNew(true);
                      setSelectedShareId(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border border-dashed px-3 py-2.5 text-xs font-extrabold transition ${
                      joinAsNew
                        ? "border-2 border-[#2EA63A] bg-[#EAF9E6] text-[#228B2E]"
                        : "border-[#C5CCC5] bg-white text-[#4B524C] hover:border-[#2EA63A]"
                    }`}
                  >
                    <span>
                      {locale === "en"
                        ? "+ Join as a new member in this bill"
                        : "+ เข้าร่วมเป็นสมาชิกใหม่ในบิลนี้"}
                    </span>
                    {joinAsNew && (
                      <Check
                        size={14}
                        strokeWidth={3}
                        className="text-[#2EA63A]"
                      />
                    )}
                  </button>
                </div>
                {!selectedShareId && !joinAsNew && (
                  <p className="text-[11px] font-bold text-amber-700">
                    {locale === "en"
                      ? "Please pick your name or join as a new member to continue."
                      : "กรุณาเลือกชื่อของคุณหรือกดเข้าร่วมเป็นสมาชิกใหม่เพื่อดำเนินการต่อ"}
                  </p>
                )}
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
                  disabled={submitDisabled}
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
                      : isBillInvite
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
