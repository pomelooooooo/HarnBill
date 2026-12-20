"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import jsQR from "jsqr";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FlaskConical,
  Link2,
  Upload,
  X,
} from "lucide-react";
import {
  THAI_BANKS,
  buildBankLaunchTarget,
  buildBotSlipQrPayload,
  formatThb,
  generatePromptPayPayload,
  getBankConfig,
  type ThaiBankCode,
  type UserProfile,
} from "@harnbill/core";
import type {
  BillRecord,
  BillShareRecord,
  SlipVerificationRecord,
} from "@/lib/store";
import BankPickerGrid from "@/components/BankPickerGrid";
import { BankLogo, HarnBillLogo, PromptPayLogo } from "@/components/BrandLogos";
import { LocalePill, useI18n } from "@/components/I18nProvider";
import { OutlineMascotLoader } from "@/components/LoadingScreen";
import { PaymentSuccessOverlay } from "@/components/PaymentSuccessOverlay";
import {
  SplitAmountText,
  TinoAppFrame,
  getAvatarInitial,
} from "@/components/TinoPrimitives";

const BANK_STORAGE_KEY = "harnbill_default_bank";

export interface GuestPayClientProps {
  initialBill: BillRecord;
  initialFocusedShareId: string | null;
  maskedTarget: string;
  token: string;
  currentUser?: UserProfile | null;
}

function findMatchingShareForUser(
  shares: BillShareRecord[],
  user?: UserProfile | null,
): BillShareRecord | undefined {
  if (!user) return undefined;
  const byUserId = shares.find(
    (s) => (s as BillShareRecord & { userId?: string }).userId === user.id,
  );
  if (byUserId) return byUserId;

  const cleanUser = user.displayName.trim().toLowerCase();
  return (
    shares.find((s) => s.participantName.trim().toLowerCase() === cleanUser) ??
    shares.find((s) =>
      s.participantName.trim().toLowerCase().startsWith(cleanUser),
    )
  );
}

export function GuestPayClient({
  initialBill,
  initialFocusedShareId,
  maskedTarget,
  token,
  currentUser = null,
}: GuestPayClientProps) {
  const { locale, syncLocale, t } = useI18n();
  const [bill, setBill] = useState<BillRecord>(initialBill);
  const [selectedShareId, setSelectedShareId] = useState<string>(() => {
    if (initialFocusedShareId) return initialFocusedShareId;
    const matched = findMatchingShareForUser(initialBill.shares, currentUser);
    if (matched) return matched.id;
    const firstUnpaid = initialBill.shares.find((s) => s.status !== "PAID");
    return firstUnpaid?.id ?? initialBill.shares[0]?.id ?? "";
  });

  const [defaultBank, setDefaultBank] = useState<ThaiBankCode>(
    currentUser?.defaultPayerBankCode ?? "KBANK",
  );
  const [isLineBrowser, setIsLineBrowser] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [breakdownOpen, setBreakdownOpen] = useState(true);
  const [updatingItems, setUpdatingItems] = useState(false);
  const [verifyingSlip, setVerifyingSlip] = useState(false);
  const [slipResult, setSlipResult] = useState<SlipVerificationRecord | null>(
    null,
  );
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);
  const [awaitingBankReturn, setAwaitingBankReturn] = useState(false);
  const [returnedPendingBanner, setReturnedPendingBanner] = useState(false);
  const [claimingShare, setClaimingShare] = useState(false);
  const [claimMessage, setClaimMessage] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const slipInputRef = useRef<HTMLInputElement | null>(null);
  const [celebrationState, setCelebrationState] = useState<{
    open: boolean;
    amountSatang: number;
    archivedToHistory: boolean;
    transRef?: string | null;
  }>({
    open: false,
    amountSatang: 0,
    archivedToHistory: false,
    transRef: null,
  });

  useEffect(() => {
    if (currentUser?.preferredLocale) {
      syncLocale(currentUser.preferredLocale);
    }
  }, [currentUser?.preferredLocale, syncLocale]);

  const activeShare = useMemo(
    () =>
      bill.shares.find((s) => s.id === selectedShareId) ??
      bill.shares[0] ??
      null,
    [bill.shares, selectedShareId],
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      const ua = window.navigator.userAgent || "";
      setIsLineBrowser(/Line\//i.test(ua));
      if (currentUser?.defaultPayerBankCode) {
        setDefaultBank(currentUser.defaultPayerBankCode);
        return;
      }
      const saved = window.localStorage.getItem(BANK_STORAGE_KEY);
      if (saved && THAI_BANKS.some((b) => b.code === saved)) {
        setDefaultBank(saved as ThaiBankCode);
      }
    }
  }, [currentUser?.defaultPayerBankCode]);

  const handleSelectBank = (code: ThaiBankCode) => {
    setDefaultBank(code);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(BANK_STORAGE_KEY, code);
    }
  };

  const shouldShowQr =
    bill.status !== "SETTLED" &&
    Boolean(activeShare) &&
    activeShare?.status !== "PAID" &&
    (activeShare?.amountSatang ?? 0) > 0;

  useEffect(() => {
    if (!shouldShowQr || !activeShare) {
      setQrDataUrl("");
      return;
    }

    let cancelled = false;
    try {
      const pp = generatePromptPayPayload({
        target: bill.promptPayTarget,
        amountSatang: activeShare.amountSatang,
      });

      QRCode.toDataURL(pp.payload, {
        width: 320,
        margin: 2,
        color: { dark: "#141615", light: "#ffffff" },
      })
        .then((url) => {
          if (!cancelled) setQrDataUrl(url);
        })
        .catch(() => {
          if (!cancelled) setQrDataUrl("");
        });
    } catch {
      setQrDataUrl("");
    }

    return () => {
      cancelled = true;
    };
  }, [shouldShowQr, bill.promptPayTarget, activeShare]);

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(label);
      setTimeout(() => setCopiedText(null), 2200);
    } catch {
      setCopiedText(
        locale === "en" ? "Could not copy automatically" : "ไม่สามารถคัดลอกอัตโนมัติได้",
      );
      setTimeout(() => setCopiedText(null), 2200);
    }
  };

  const handleDownloadQrCard = async () => {
    if (!qrDataUrl || !activeShare) return;

    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 920;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "#141615";
    ctx.fillRect(0, 0, canvas.width, 150);

    ctx.fillStyle = "#6CE052";
    ctx.font = "bold 34px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("HarnBill PromptPay", canvas.width / 2, 68);

    ctx.font = "24px sans-serif";
    ctx.fillStyle = "#E5E8E5";
    ctx.fillText(bill.title.slice(0, 42), canvas.width / 2, 114);

    ctx.fillStyle = "#5A625B";
    ctx.font = "24px sans-serif";
    ctx.fillText(
      locale === "en"
        ? `Share for ${activeShare.participantName}`
        : `ยอดชำระของ ${activeShare.participantName}`,
      canvas.width / 2,
      205,
    );

    ctx.fillStyle = "#141615";
    ctx.font = "bold 56px sans-serif";
    ctx.fillText(formatThb(activeShare.amountSatang), canvas.width / 2, 270);

    const qrImg = new Image();
    qrImg.src = qrDataUrl;
    await new Promise<void>((resolve) => {
      qrImg.onload = () => resolve();
      qrImg.onerror = () => resolve();
    });
    ctx.drawImage(qrImg, 160, 305, 400, 400);

    ctx.fillStyle = "#141615";
    ctx.font = "bold 26px sans-serif";
    ctx.fillText(bill.payeeName, canvas.width / 2, 760);

    ctx.fillStyle = "#5A625B";
    ctx.font = "24px sans-serif";
    ctx.fillText(`PromptPay: ${maskedTarget}`, canvas.width / 2, 804);

    ctx.fillStyle = "#8C948D";
    ctx.font = "20px sans-serif";
    ctx.fillText(
      locale === "en"
        ? "Scan with any Thai banking app (exact amount locked)"
        : "สแกนด้วยแอปธนาคารใดก็ได้ (ยอดล็อกอัตโนมัติ)",
      canvas.width / 2,
      860,
    );

    const pngUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = pngUrl;
    link.download = `harnbill-${activeShare.participantName}-qr.png`;
    link.click();
  };

  const checkPaymentStatus = useCallback(
    async (showPendingBannerOnUnpaid = false) => {
      try {
        const res = await fetch(`/api/pay/${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!data.bill) return;

        const nextBill: BillRecord = data.bill;
        setBill(nextBill);

        const targetShareId = activeShare?.id ?? initialFocusedShareId;
        const updatedShare =
          nextBill.shares.find((s) => s.id === targetShareId) ??
          nextBill.shares[0];

        if (
          updatedShare?.status === "PAID" ||
          nextBill.status === "SETTLED"
        ) {
          setAwaitingBankReturn(false);
          setReturnedPendingBanner(false);
          setCelebrationState({
            open: true,
            amountSatang:
              updatedShare?.amountSatang ?? activeShare?.amountSatang ?? 0,
            archivedToHistory: nextBill.status === "SETTLED",
            transRef: updatedShare?.slipVerification?.transRef ?? null,
          });
        } else if (showPendingBannerOnUnpaid) {
          setReturnedPendingBanner(true);
        }
      } catch {
        // ignore transient network errors during background poll
      }
    },
    [token, activeShare?.id, activeShare?.amountSatang, initialFocusedShareId],
  );

  useEffect(() => {
    if (
      !awaitingBankReturn ||
      bill.status === "SETTLED" ||
      activeShare?.status === "PAID"
    ) {
      return;
    }

    const pollInterval = setInterval(() => {
      if (!document.hidden) {
        void checkPaymentStatus(false);
      }
    }, 5000);

    const maxWaitTimer = setTimeout(() => {
      setAwaitingBankReturn(false);
    }, 180000);

    const handleReturnFromBank = () => {
      if (document.visibilityState === "visible") {
        void checkPaymentStatus(true);
      }
    };

    document.addEventListener("visibilitychange", handleReturnFromBank);
    window.addEventListener("focus", handleReturnFromBank);

    return () => {
      clearInterval(pollInterval);
      clearTimeout(maxWaitTimer);
      document.removeEventListener("visibilitychange", handleReturnFromBank);
      window.removeEventListener("focus", handleReturnFromBank);
    };
  }, [
    awaitingBankReturn,
    bill.status,
    activeShare?.status,
    checkPaymentStatus,
  ]);

  const handleBankLaunch = async () => {
    if (!activeShare) return;
    const bank = getBankConfig(defaultBank);
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    const platform: "ios" | "android" | "web" = /android/i.test(ua)
      ? "android"
      : /iphone|ipad|ipod/i.test(ua)
        ? "ios"
        : "web";

    const target = buildBankLaunchTarget(defaultBank, platform);
    await copyToClipboard(
      (activeShare.amountSatang / 100).toFixed(2),
      locale === "en"
        ? `Copied ${formatThb(activeShare.amountSatang)}`
        : `คัดลอกยอด ${formatThb(activeShare.amountSatang)} แล้ว`,
    );

    setAwaitingBankReturn(true);
    setReturnedPendingBanner(false);
    setLaunchNotice(`${bank.scanGuideTh}`);

    if (platform === "ios" || platform === "android") {
      window.location.href = target.primaryUrl;
    }
  };

  const handleToggleItem = async (itemId: string) => {
    if (!activeShare || bill.mode !== "ITEMIZED" || updatingItems) return;

    const currentItemIds = bill.items
      .filter((item) => item.assigneeIds.includes(activeShare.participantId))
      .map((item) => item.id);

    const isCurrentlySelected = currentItemIds.includes(itemId);
    const targetItem = bill.items.find((i) => i.id === itemId);
    if (
      isCurrentlySelected &&
      targetItem &&
      targetItem.assigneeIds.length <= 1
    ) {
      return;
    }

    const nextItemIds = isCurrentlySelected
      ? currentItemIds.filter((id) => id !== itemId)
      : [...currentItemIds, itemId];

    setUpdatingItems(true);
    try {
      const res = await fetch(`/api/bills/${bill.id}/shares`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "claim_items",
          participantId: activeShare.participantId,
          itemIds: nextItemIds,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.bill) setBill(data.bill);
      }
    } finally {
      setUpdatingItems(false);
    }
  };

  const canClaimActiveShare = Boolean(
    currentUser &&
      currentUser.id !== bill.ownerUserId &&
      !bill.shares.some((s) => s.userId === currentUser.id) &&
      activeShare &&
      !activeShare.userId,
  );

  const handleClaimShare = async () => {
    if (!activeShare || claimingShare) return;
    setClaimingShare(true);
    setClaimError(null);
    setClaimMessage(null);
    try {
      const res = await fetch(`/api/bills/${encodeURIComponent(bill.id)}/shares`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "claim_share",
          shareId: activeShare.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.bill) {
        setBill(data.bill);
        setClaimMessage(
          locale === "en"
            ? "Linked this bill to your account (it now appears on your Home screen)."
            : "ผูกบิลนี้เข้าบัญชีของคุณแล้ว (จะแสดงในหน้าหลัก)",
        );
      } else {
        setClaimError(
          data.error ??
            (locale === "en"
              ? "Could not link this share to your account."
              : "ไม่สามารถผูกชื่อนี้เข้าบัญชีได้"),
        );
      }
    } catch {
      setClaimError(
        locale === "en"
          ? "Could not link this share to your account."
          : "ไม่สามารถผูกชื่อนี้เข้าบัญชีได้",
      );
    } finally {
      setClaimingShare(false);
    }
  };

  const decodeQrFromImageFile = (file: File): Promise<string | null> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const maxDim = 1200;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: "attemptBoth",
          });
          resolve(code?.data ?? null);
        };
        img.onerror = () => resolve(null);
        img.src = typeof reader.result === "string" ? reader.result : "";
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  };

  const submitSlipVerification = async (qrPayload?: string | null) => {
    if (!activeShare) return;
    const paidAmount = activeShare.amountSatang;
    setVerifyingSlip(true);
    setSlipResult(null);
    try {
      const res = await fetch("/api/slips/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          billShareId: activeShare.id,
          qrPayload: qrPayload ?? undefined,
          amountSatang: paidAmount,
        }),
      });
      const data = await res.json();
      if (data.verification) {
        setSlipResult(data.verification);
      }
      if (data.bill) {
        setBill(data.bill);
      }
      if (data.verification?.status === "VERIFIED") {
        setCelebrationState({
          open: true,
          amountSatang: paidAmount,
          archivedToHistory: data.bill?.status === "SETTLED",
          transRef: data.verification.transRef ?? null,
        });
      }
    } finally {
      setVerifyingSlip(false);
    }
  };

  const handleSlipFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVerifyingSlip(true);
    const decodedQr = await decodeQrFromImageFile(file);
    await submitSlipVerification(decodedQr);
    e.target.value = "";
  };

  const handleDemoBotSlip = async () => {
    const ref = `DEMO${Date.now().toString().slice(-8)}`;
    const payload = buildBotSlipQrPayload({
      sendingBankCode: "004",
      transRef: ref,
    });
    await submitSlipVerification(payload);
  };

  const selectedBankConfig = getBankConfig(defaultBank);
  const paidCount = bill.shares.filter((s) => s.status === "PAID").length;
  const payLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/p/${activeShare?.shareToken ?? token}`
      : `/p/${activeShare?.shareToken ?? token}`;

  return (
    <TinoAppFrame>
      <PaymentSuccessOverlay
        open={celebrationState.open}
        amountSatang={celebrationState.amountSatang}
        billTitle={bill.title}
        archivedToHistory={celebrationState.archivedToHistory}
        transRef={celebrationState.transRef}
        onClose={() =>
          setCelebrationState((prev) => ({ ...prev, open: false }))
        }
      />

      {/* Full-bleed Dark Charcoal Header */}
      <header className="relative w-full overflow-hidden bg-[#141615] px-4 pb-7 tino-hero-safe-top text-white">
        <div
          className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full opacity-35 blur-2xl"
          style={{
            background: "radial-gradient(circle, #6CE052 0%, transparent 70%)",
          }}
        />

        <div className="relative z-10 mx-auto w-full max-w-2xl">
          <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              aria-label="Back to Home"
              title="Back to Home"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
            >
              <ArrowLeft size={16} />
            </Link>
            <Link href="/" className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white shadow-xs">
                <HarnBillLogo size={28} />
              </span>
              <span className="text-sm font-extrabold tracking-tight text-white">
                HarnBill
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5">
            <LocalePill />
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                bill.status === "SETTLED"
                  ? "bg-[#6CE052]/20 text-[#6CE052]"
                  : "bg-white/10 text-white/90"
              }`}
            >
              {bill.status === "SETTLED"
                ? t("guest.settledBadge")
                : t("guest.paidBadge", {
                    paid: paidCount,
                    total: bill.shares.length,
                  })}
            </span>
            </div>
          </div>

          <div className="mt-4">
            <div className="text-xs font-medium text-white/60">
              {bill.title} • {bill.payeeName} ({maskedTarget})
            </div>
            {activeShare ? (
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <SplitAmountText
                  satang={activeShare.amountSatang}
                  className="text-[36px] font-black leading-none text-white"
                />
                <span className="text-xs font-semibold text-white/60">
                  {t("guest.billTotal", {
                    amount: formatThb(bill.grandTotalSatang),
                  })}
                </span>
              </div>
            ) : null}
          </div>

          {/* Circular Avatar Switcher */}
          <div className="mt-5 flex gap-3 overflow-x-auto pb-1">
            {bill.shares.map((share) => {
              const isSelected = share.id === activeShare?.id;
              const isPaid = share.status === "PAID";
              return (
                <button
                  key={share.id}
                  type="button"
                  onClick={() => {
                    setSelectedShareId(share.id);
                    setSlipResult(null);
                  }}
                  className="flex shrink-0 flex-col items-center gap-1.5"
                >
                  <div
                    className={`relative flex h-11 w-11 items-center justify-center rounded-full text-sm font-black transition ${
                      isSelected
                        ? "bg-[#6CE052] text-[#141615] ring-2 ring-[#6CE052] ring-offset-2 ring-offset-[#141615]"
                        : "bg-white/12 text-white hover:bg-white/20"
                    }`}
                  >
                    {getAvatarInitial(share.participantName)}
                    {isPaid && (
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#2EA63A] text-white ring-2 ring-[#141615]">
                        <Check size={9} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <span
                    className={`max-w-[58px] truncate text-[11px] font-semibold ${
                      isSelected ? "text-[#6CE052]" : "text-white/65"
                    }`}
                  >
                    {share.participantName}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-4">
        {/* LINE In-App Browser Warning */}
        {isLineBrowser && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
            <p className="font-bold">⚠️ LINE In-App Browser</p>
            <p className="mt-1 leading-relaxed text-amber-800">
              {locale === "en"
                ? 'Tap ⋮ / Share → "Open in default browser" to save QR and launch banking apps smoothly.'
                : 'กด ⋮ / แชร์ → "เปิดในเบราว์เซอร์เริ่มต้น" เพื่อบันทึกรูป QR และเปิดแอปธนาคารได้ทันที'}
            </p>
          </div>
        )}

        {/* Claim Share Confirmation or Action Card for Logged-In Friends */}
        {claimMessage && (
          <div className="flex items-center gap-2 rounded-2xl border border-[#2EA63A]/40 bg-[#EAF9E6] p-3.5 text-xs font-extrabold text-[#228B2E]">
            <Check size={15} strokeWidth={3} className="shrink-0" />
            <span>{claimMessage}</span>
          </div>
        )}

        {canClaimActiveShare && activeShare && (
          <section className="rounded-[24px] border border-[#2EA63A]/40 bg-[#EAF9E6] p-4 shadow-xs">
            <div className="text-xs font-extrabold text-[#141615]">
              {locale === "en"
                ? `Is "${activeShare.participantName}" your share in this bill?`
                : `ชื่อ "${activeShare.participantName}" คือส่วนของคุณในบิลนี้ใช่ไหม?`}
            </div>
            <p className="mt-1 text-[11px] text-[#4B524C]">
              {locale === "en"
                ? "Link it to your account so this bill shows up on your Home screen."
                : "กดผูกเข้าบัญชีเพื่อให้บิลนี้ไปแสดงบนหน้าหลักของคุณอัตโนมัติ"}
            </p>
            {claimError && (
              <p className="mt-2 rounded-xl bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-600">
                {claimError}
              </p>
            )}
            <button
              type="button"
              disabled={claimingShare}
              onClick={() => void handleClaimShare()}
              className="tino-green-btn mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold text-white transition active:scale-[0.99] disabled:opacity-60"
            >
              <Check size={14} strokeWidth={3} />
              <span>
                {claimingShare
                  ? locale === "en"
                    ? "Linking..."
                    : "กำลังผูกบิล..."
                  : locale === "en"
                    ? "Link this share to my account"
                    : "ผูกบิลนี้เข้าบัญชีของฉัน"}
              </span>
            </button>
          </section>
        )}

        {/* Collapsible Itemized / Bundle Breakdown */}
        {bill.items.length > 0 && activeShare && (
          <section className="rounded-[26px] border border-[#E5E8E5] bg-white p-4 shadow-xs">
            <button
              type="button"
              onClick={() => setBreakdownOpen((v) => !v)}
              className="flex w-full items-center justify-between text-left"
            >
              <div>
                <div className="text-sm font-extrabold text-[#141615]">
                  {t("guest.itemsOf", { name: activeShare.participantName })}
                </div>
                <div className="text-[11px] text-[#5A625B]">
                  {bill.mode === "ITEMIZED"
                    ? t("guest.itemizedHint")
                    : t("guest.bundleHint")}
                </div>
              </div>
              {breakdownOpen ? (
                <ChevronUp size={18} className="text-[#5A625B]" />
              ) : (
                <ChevronDown size={18} className="text-[#5A625B]" />
              )}
            </button>

            {breakdownOpen && (
              <div className="mt-3 space-y-2">
                {bill.items.map((item) => {
                  const isChecked = item.assigneeIds.includes(
                    activeShare.participantId,
                  );
                  const lineTotal = item.priceSatang * item.quantity;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={updatingItems || activeShare.status === "PAID"}
                      onClick={() => void handleToggleItem(item.id)}
                      className={`flex w-full items-center justify-between rounded-2xl border p-3 text-left transition ${
                        isChecked
                          ? "border-[#2EA63A] bg-[#EAF9E6]"
                          : "border-[#E5E8E5] bg-white hover:bg-[#F6F7F6]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-md border text-xs font-bold ${
                            isChecked
                              ? "border-[#2EA63A] bg-[#2EA63A] text-white"
                              : "border-[#C5CCC5] bg-white text-transparent"
                          }`}
                        >
                          <Check size={12} strokeWidth={3} />
                        </span>
                        <div>
                          <div className="text-xs font-bold text-[#141615]">
                            {item.name}{" "}
                            {item.quantity > 1 ? `x${item.quantity}` : ""}
                          </div>
                          <div className="text-[11px] text-[#5A625B]">
                            {t("guest.splitAmong", {
                              count: item.assigneeIds.length,
                            })}
                          </div>
                        </div>
                      </div>
                      <span className="tabular-nums text-xs font-extrabold text-[#141615]">
                        {formatThb(lineTotal)}
                      </span>
                    </button>
                  );
                })}

                {(activeShare.serviceChargeSatang > 0 ||
                  activeShare.vatSatang > 0) && (
                  <div className="rounded-2xl bg-[#F6F7F6] p-3 text-[11px] text-[#5A625B]">
                    <div className="flex justify-between">
                      <span>{locale === "en" ? "Subtotal" : "ค่าอาหาร"}</span>
                      <span className="tabular-nums font-bold text-[#141615]">
                        {formatThb(activeShare.subtotalSatang)}
                      </span>
                    </div>
                    {activeShare.serviceChargeSatang > 0 && (
                      <div className="mt-1 flex justify-between">
                        <span>SC {bill.serviceChargePercent}%</span>
                        <span className="tabular-nums font-bold text-[#141615]">
                          +{formatThb(activeShare.serviceChargeSatang)}
                        </span>
                      </div>
                    )}
                    {activeShare.vatSatang > 0 && (
                      <div className="mt-1 flex justify-between">
                        <span>VAT {bill.vatPercent}%</span>
                        <span className="tabular-nums font-bold text-[#141615]">
                          +{formatThb(activeShare.vatSatang)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* PromptPay QR Card OR Settled Card */}
        {activeShare && (
          <section className="rounded-[26px] border border-[#E5E8E5] bg-white p-5 shadow-xs">
            {bill.status === "SETTLED" || activeShare.status === "PAID" ? (
              <div className="py-5 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#EAF9E6] text-[#2EA63A]">
                  <Check size={28} strokeWidth={3} />
                </div>
                <h2 className="mt-3 text-base font-extrabold text-[#141615]">
                  {bill.status === "SETTLED"
                    ? t("guest.allSettledTitle")
                    : t("guest.memberPaidTitle", {
                        name: activeShare.participantName,
                      })}
                </h2>
                <p className="mt-1 text-xs text-[#5A625B]">
                  {t("guest.qrHiddenSub", {
                    amount: formatThb(activeShare.amountSatang),
                  })}
                </p>
                {activeShare.slipVerification?.transRef && (
                  <p className="mt-2 inline-block rounded-full bg-[#F6F7F6] px-3 py-1 font-mono text-[11px] text-[#5A625B]">
                    Ref: {activeShare.slipVerification.transRef}
                  </p>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-col items-center">
                  <div className="mb-3 flex items-center gap-2 rounded-full bg-[#F6F7F6] px-3 py-1">
                    <PromptPayLogo size={18} />
                    <span className="text-[11px] font-extrabold text-[#141615]">
                      THAI QR PAYMENT • PromptPay
                    </span>
                  </div>

                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="PromptPay QR Code"
                      className="h-48 w-48 rounded-2xl border border-[#E5E8E5] bg-white p-2 shadow-xs"
                    />
                  ) : (
                    <div className="flex h-48 w-48 items-center justify-center rounded-2xl bg-[#F6F7F6] text-xs text-[#5A625B]">
                      QR...
                    </div>
                  )}

                  <div className="mt-2.5 text-center text-xs text-[#5A625B]">
                    <span className="font-bold text-[#141615]">
                      {bill.payeeName}
                    </span>{" "}
                    • {maskedTarget}
                  </div>

                  {/* 3 Compact Pill Buttons */}
                  <div className="mt-3.5 flex w-full flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDownloadQrCard()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E8E5] bg-[#F6F7F6] px-3 py-1.5 text-[11px] font-bold text-[#141615] hover:bg-[#EAECE9]"
                    >
                      <Download size={13} />
                      {t("guest.saveQr")}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void copyToClipboard(
                          bill.bankAccountNo ?? bill.promptPayTarget,
                          locale === "en"
                            ? "Account copied!"
                            : "คัดลอกเลขบัญชีแล้ว",
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E8E5] bg-[#F6F7F6] px-3 py-1.5 text-[11px] font-bold text-[#141615] hover:bg-[#EAECE9]"
                    >
                      <Copy size={13} />
                      {t("guest.copyAccount")}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void copyToClipboard(
                          payLink,
                          locale === "en"
                            ? "Payment link copied!"
                            : "คัดลอกลิงก์จ่ายเงินแล้ว",
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E8E5] bg-[#F6F7F6] px-3 py-1.5 text-[11px] font-bold text-[#141615] hover:bg-[#EAECE9]"
                    >
                      <Link2 size={13} />
                      {t("guest.copyLink")}
                    </button>
                  </div>

                  {copiedText && (
                    <p className="mt-2 text-xs font-bold text-[#2EA63A]">
                      ✓ {copiedText}
                    </p>
                  )}
                </div>

                {/* 9-Bank Logo Grid + Uniform Tino Green CTA */}
                <div className="mt-5 border-t border-[#E5E8E5] pt-4">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#141615]">
                      {t("guest.pickBank")}
                    </span>
                    <span className="text-[11px] text-[#5A625B]">
                      {t("guest.savedOnDevice")}
                    </span>
                  </div>

                  <BankPickerGrid
                    value={defaultBank}
                    onChange={handleSelectBank}
                    variant="compact"
                  />

                  <button
                    type="button"
                    onClick={() => void handleBankLaunch()}
                    className="tino-green-btn mt-4 flex w-full items-center justify-center gap-2.5 rounded-2xl px-5 py-3.5 text-sm font-extrabold text-white transition active:scale-[0.99]"
                  >
                    <BankLogo code={defaultBank} size={24} />
                    <span>
                      {t("guest.payViaBank", {
                        amount: formatThb(activeShare.amountSatang),
                        bank: selectedBankConfig.shortLabel,
                      })}
                    </span>
                  </button>

                  {launchNotice && (
                    <div className="mt-2.5 rounded-2xl bg-[#F6F7F6] p-3 text-[11px] text-[#5A625B]">
                      💡 {launchNotice}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )}

        {/* Return-from-Bank Action Banner */}
        {returnedPendingBanner &&
          activeShare &&
          bill.status !== "SETTLED" &&
          activeShare.status !== "PAID" && (
            <section className="rounded-[22px] border-2 border-[#6CE052] bg-[#EAF9E6] p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#141615]">
                    {locale === "en"
                      ? "Back from your bank app! Upload your slip to confirm payment immediately."
                      : "กลับมาจากแอปธนาคารแล้ว! แนบสลิปเพื่อยืนยันยอดทันที"}
                  </div>
                  <button
                    type="button"
                    disabled={verifyingSlip}
                    onClick={() => slipInputRef.current?.click()}
                    className="tino-green-btn mt-2.5 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-white"
                  >
                    <Upload size={13} />
                    <span>{t("guest.uploadSlip")}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setReturnedPendingBanner(false)}
                  aria-label="Dismiss"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-[#5A625B] hover:text-[#141615]"
                >
                  <X size={14} />
                </button>
              </div>
            </section>
          )}

        {/* Dark Slip Verify Bar */}
        {activeShare &&
          bill.status !== "SETTLED" &&
          activeShare.status !== "PAID" && (
            <section className="rounded-[26px] bg-[#141615] p-5 text-white shadow-md">
              <div className="text-sm font-extrabold text-white">
                {t("guest.slipTitle")}
              </div>
              <p className="mt-1 text-[11px] text-white/60">
                {t("guest.slipSub")}
              </p>

              <div className="mt-3.5 flex gap-2">
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#6CE052] px-4 py-3 text-xs font-extrabold text-[#141615] transition hover:brightness-95">
                  {verifyingSlip ? (
                    <OutlineMascotLoader size={24} />
                  ) : (
                    <Upload size={15} />
                  )}
                  <span>
                    {verifyingSlip
                      ? t("guest.verifyingSlip")
                      : t("guest.uploadSlip")}
                  </span>
                  <input
                    ref={slipInputRef}
                    type="file"
                    accept="image/*"
                    disabled={verifyingSlip}
                    onChange={(e) => void handleSlipFileChange(e)}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  disabled={verifyingSlip}
                  onClick={() => void handleDemoBotSlip()}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-3 text-xs font-bold text-white hover:bg-white/20"
                >
                  <FlaskConical size={14} />
                  <span>{t("guest.demoQr")}</span>
                </button>
              </div>

              {slipResult && (
                <div
                  className={`mt-3 rounded-2xl p-3 text-xs ${
                    slipResult.status === "VERIFIED"
                      ? "bg-[#2EA63A]/20 text-[#6CE052]"
                      : slipResult.status === "DUPLICATE_REJECTED"
                        ? "bg-rose-500/20 text-rose-200"
                        : "bg-amber-500/20 text-amber-200"
                  }`}
                >
                  <div className="font-extrabold">
                    {slipResult.status === "VERIFIED" &&
                      t("guest.slipVerified")}
                    {slipResult.status === "DUPLICATE_REJECTED" &&
                      t("guest.slipDuplicate")}
                    {slipResult.status === "PENDING_MANUAL" &&
                      t("guest.slipPending")}
                  </div>
                  <p className="mt-1 opacity-90">{slipResult.message}</p>
                </div>
              )}
            </section>
          )}
      </main>
    </TinoAppFrame>
  );
}

export default GuestPayClient;
