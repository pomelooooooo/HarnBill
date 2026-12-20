"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import QRCode from "qrcode";
import jsQR from "jsqr";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FlaskConical,
  Link2,
  RefreshCw,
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
  getChannelBankName,
  isValidPromptPayTarget,
  maskTargetSafe,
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

function detectDevicePlatform(): {
  platform: "ios" | "android" | "web";
  isLineBrowser: boolean;
  isInAppBrowser: boolean;
} {
  if (typeof window === "undefined") {
    return { platform: "web", isLineBrowser: false, isInAppBrowser: false };
  }
  const ua = window.navigator.userAgent || "";
  const isIos =
    /iphone|ipad|ipod/i.test(ua) ||
    (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(ua);
  const platform: "ios" | "android" | "web" = isAndroid
    ? "android"
    : isIos
      ? "ios"
      : "web";
  const isLineBrowser = /Line\//i.test(ua);
  const isInAppBrowser =
    /Line\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(ua);
  return { platform, isLineBrowser, isInAppBrowser };
}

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
  const [devicePlatform, setDevicePlatform] = useState<"ios" | "android" | "web">(
    "web",
  );
  const [isLineBrowser, setIsLineBrowser] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [qrStatus, setQrStatus] = useState<
    "loading" | "ready" | "bank_account_only" | "missing_target" | "error"
  >("loading");
  const [isStaticQr, setIsStaticQr] = useState(false);
  const [qrRetryTick, setQrRetryTick] = useState(0);
  const [qrSaved, setQrSaved] = useState(false);
  const [accountCopied, setAccountCopied] = useState(false);
  const [amountCopied, setAmountCopied] = useState(false);
  const [savingQr, setSavingQr] = useState(false);
  const [paySheetOpen, setPaySheetOpen] = useState(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [breakdownOpen, setBreakdownOpen] = useState(true);
  const [updatingItems, setUpdatingItems] = useState(false);
  const [verifyingSlip, setVerifyingSlip] = useState(false);
  const [slipResult, setSlipResult] = useState<SlipVerificationRecord | null>(
    null,
  );
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);
  const [launchFallbackVisible, setLaunchFallbackVisible] = useState(false);
  const [launchFallbackReason, setLaunchFallbackReason] = useState<
    "in_app" | "desktop" | "not_opened" | null
  >(null);
  const [awaitingBankReturn, setAwaitingBankReturn] = useState(false);
  const [returnedPendingBanner, setReturnedPendingBanner] = useState(false);
  const [claimingShare, setClaimingShare] = useState(false);
  const [claimMessage, setClaimMessage] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const slipInputRef = useRef<HTMLInputElement | null>(null);
  const launchTimerRef = useRef<number | null>(null);
  const [portalMounted, setPortalMounted] = useState(false);
  const [topToast, setTopToast] = useState<{
    message: string;
    tone: "success" | "danger";
  } | null>(null);
  const topToastTimerRef = useRef<number | null>(null);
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
    setPortalMounted(true);
    return () => {
      if (topToastTimerRef.current !== null) {
        window.clearTimeout(topToastTimerRef.current);
      }
    };
  }, []);

  const dismissTopToast = useCallback(() => {
    if (topToastTimerRef.current !== null) {
      window.clearTimeout(topToastTimerRef.current);
      topToastTimerRef.current = null;
    }
    setTopToast(null);
  }, []);

  const showTopToast = useCallback(
    (message: string, tone: "success" | "danger" = "success") => {
      if (topToastTimerRef.current !== null) {
        window.clearTimeout(topToastTimerRef.current);
      }
      setTopToast({ message, tone });
      topToastTimerRef.current = window.setTimeout(() => {
        topToastTimerRef.current = null;
        setTopToast(null);
      }, 3500);
    },
    [],
  );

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
      const detected = detectDevicePlatform();
      setDevicePlatform(detected.platform);
      setIsLineBrowser(detected.isLineBrowser);
      setIsInAppBrowser(detected.isInAppBrowser);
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

  const isBillOwner = Boolean(
    currentUser && currentUser.id === bill.ownerUserId,
  );

  const shouldShowQr =
    bill.status !== "SETTLED" &&
    !isBillOwner &&
    Boolean(activeShare) &&
    activeShare?.status !== "PAID";

  const activeShareId = activeShare?.id;
  const activeShareAmountSatang = activeShare?.amountSatang ?? 0;

  useEffect(() => {
    setQrSaved(false);
    setAccountCopied(false);
    setAmountCopied(false);
  }, [activeShareId, activeShareAmountSatang, bill.promptPayTarget]);

  useEffect(() => {
    if (!shouldShowQr || !activeShareId) {
      setQrDataUrl("");
      return;
    }

    if (!bill.promptPayTarget?.trim()) {
      setQrDataUrl("");
      setQrStatus("missing_target");
      return;
    }

    if (!isValidPromptPayTarget(bill.promptPayTarget)) {
      setQrDataUrl("");
      setQrStatus("bank_account_only");
      return;
    }

    let cancelled = false;
    setQrStatus("loading");
    const hasPositiveAmount = activeShareAmountSatang > 0;
    setIsStaticQr(!hasPositiveAmount);

    const generateQr = async () => {
      try {
        const pp = generatePromptPayPayload({
          target: bill.promptPayTarget,
          amountSatang: hasPositiveAmount ? activeShareAmountSatang : undefined,
        });

        try {
          const url = await QRCode.toDataURL(pp.payload, {
            width: 400,
            margin: 4,
            errorCorrectionLevel: "M",
            color: { dark: "#141615", light: "#ffffff" },
          });
          if (!cancelled) {
            setQrDataUrl(url);
            setQrStatus("ready");
          }
          return;
        } catch {
          // Canvas/toDataURL can fail in iOS Lockdown Mode or restricted WebViews; fall back to SVG
          const svg = await QRCode.toString(pp.payload, {
            type: "svg",
            width: 400,
            margin: 4,
            errorCorrectionLevel: "M",
            color: { dark: "#141615", light: "#ffffff" },
          });
          if (!cancelled) {
            setQrDataUrl(
              `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
            );
            setQrStatus("ready");
          }
          return;
        }
      } catch {
        if (!cancelled) {
          setQrDataUrl("");
          setQrStatus("error");
        }
      }
    };

    void generateQr();

    return () => {
      cancelled = true;
    };
  }, [
    shouldShowQr,
    bill.promptPayTarget,
    activeShareId,
    activeShareAmountSatang,
    qrRetryTick,
  ]);

  const copyToClipboard = async (
    text: string,
    label: string,
    onSuccess?: () => void,
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(label);
      showTopToast(label, "success");
      onSuccess?.();
      setTimeout(() => setCopiedText(null), 2200);
    } catch {
      const errMsg =
        locale === "en"
          ? "Could not copy automatically"
          : "ไม่สามารถคัดลอกอัตโนมัติได้";
      setCopiedText(errMsg);
      showTopToast(errMsg, "danger");
      setTimeout(() => setCopiedText(null), 2200);
    }
  };

  const copyTextNonBlocking = (
    text: string,
    label: string,
    onSuccess?: () => void,
  ) => {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopiedText(label);
          showTopToast(label, "success");
          onSuccess?.();
          setTimeout(() => setCopiedText(null), 2200);
        })
        .catch(() => {
          // ignore async clipboard denial inside user gesture
        });
      return;
    }

    if (typeof document !== "undefined") {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(textarea);
        if (ok) {
          setCopiedText(label);
          showTopToast(label, "success");
          onSuccess?.();
          setTimeout(() => setCopiedText(null), 2200);
        }
      } catch {
        // ignore fallback copy failure
      }
    }
  };

  const handleDownloadQrCard = async (): Promise<boolean> => {
    if (!qrDataUrl || !activeShare) return false;

    setSavingQr(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 720;
      canvas.height = 920;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;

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
      ctx.fillText(
        `PromptPay: ${maskedTarget || maskTargetSafe(bill.promptPayTarget)}`,
        canvas.width / 2,
        804,
      );

      ctx.fillStyle = "#8C948D";
      ctx.font = "20px sans-serif";
      ctx.fillText(
        locale === "en"
          ? "Scan with any Thai banking app (exact amount locked)"
          : "สแกนด้วยแอปธนาคารใดก็ได้ (ยอดล็อกอัตโนมัติ)",
        canvas.width / 2,
        860,
      );

      const filename = `harnbill-${activeShare.participantName}-qr.png`;
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );

      if (
        blob &&
        (devicePlatform === "ios" || devicePlatform === "android") &&
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function"
      ) {
        try {
          const file = new File([blob], filename, { type: "image/png" });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file] });
            setQrSaved(true);
            showTopToast(
              locale === "en"
                ? "QR card ready to save"
                : "เตรียมรูป QR พร้อมบันทึกแล้ว",
              "success",
            );
            return true;
          }
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") {
            return false;
          }
        }
      }

      const pngUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.href = pngUrl;
      link.download = filename;
      link.click();
      setQrSaved(true);
      showTopToast(
        locale === "en" ? "QR card saved" : "บันทึกรูป QR แล้ว",
        "success",
      );
      return true;
    } catch {
      showTopToast(
        locale === "en"
          ? "Could not save QR card"
          : "ไม่สามารถบันทึกรูป QR ได้",
        "danger",
      );
      return false;
    } finally {
      setSavingQr(false);
    }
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

  useEffect(() => {
    const clearPendingLaunchTimer = () => {
      if (launchTimerRef.current !== null) {
        window.clearTimeout(launchTimerRef.current);
        launchTimerRef.current = null;
      }
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        clearPendingLaunchTimer();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", clearPendingLaunchTimer);
    window.addEventListener("blur", clearPendingLaunchTimer);
    return () => {
      clearPendingLaunchTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", clearPendingLaunchTimer);
      window.removeEventListener("blur", clearPendingLaunchTimer);
    };
  }, []);

  const openBankAppNow = () => {
    if (isBillOwner) return;
    if (!activeShare) return;
    if (launchTimerRef.current !== null) {
      window.clearTimeout(launchTimerRef.current);
      launchTimerRef.current = null;
    }

    const bank = getBankConfig(defaultBank);
    const destBankName = getChannelBankName(bill.bankCode, locale);
    const detected = detectDevicePlatform();
    const platform = detected.platform;
    const target = buildBankLaunchTarget(defaultBank, platform);
    const noticeText =
      qrStatus === "bank_account_only"
        ? t("guest.bankManualGuide", {
            bank: bank.shortLabel,
            destBank: destBankName,
          })
        : bank.scanGuideTh;

    if (qrStatus === "bank_account_only") {
      const acct = bill.bankAccountNo ?? bill.promptPayTarget;
      copyTextNonBlocking(
        acct,
        locale === "en" ? "Account copied!" : "คัดลอกเลขบัญชีแล้ว",
        () => setAccountCopied(true),
      );
    } else {
      copyTextNonBlocking(
        (activeShare.amountSatang / 100).toFixed(2),
        locale === "en"
          ? `Copied ${formatThb(activeShare.amountSatang)}`
          : `คัดลอกยอด ${formatThb(activeShare.amountSatang)} แล้ว`,
        () => setAmountCopied(true),
      );
    }

    if (detected.isInAppBrowser) {
      setLaunchNotice(noticeText);
      setLaunchFallbackVisible(true);
      setLaunchFallbackReason("in_app");
      return;
    }

    if (platform === "web") {
      setLaunchNotice(noticeText);
      setLaunchFallbackVisible(true);
      setLaunchFallbackReason("desktop");
      return;
    }

    setAwaitingBankReturn(true);
    setReturnedPendingBanner(false);
    setLaunchNotice(noticeText);
    setLaunchFallbackVisible(false);
    setLaunchFallbackReason(null);

    window.location.href = target.primaryUrl;

    launchTimerRef.current = window.setTimeout(() => {
      if (!document.hidden) {
        setLaunchFallbackVisible(true);
        setLaunchFallbackReason("not_opened");
      }
    }, 1800);
  };

  const handlePayViaBankClick = () => {
    if (isBillOwner) return;
    if (!activeShare) return;
    const detected = detectDevicePlatform();
    if (
      qrStatus === "ready" &&
      qrSaved &&
      !detected.isInAppBrowser &&
      (detected.platform === "ios" || detected.platform === "android")
    ) {
      openBankAppNow();
      return;
    }
    setPaySheetOpen(true);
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
        const msg =
          locale === "en"
            ? "Linked this bill to your account (it now appears on your Home screen)."
            : "ผูกบิลนี้เข้าบัญชีของคุณแล้ว (จะแสดงในหน้าหลัก)";
        setClaimMessage(msg);
        showTopToast(msg, "success");
      } else {
        const errMsg =
          data.error ??
          (locale === "en"
            ? "Could not link this share to your account."
            : "ไม่สามารถผูกชื่อนี้เข้าบัญชีได้");
        setClaimError(errMsg);
        showTopToast(errMsg, "danger");
      }
    } catch {
      const errMsg =
        locale === "en"
          ? "Could not link this share to your account."
          : "ไม่สามารถผูกชื่อนี้เข้าบัญชีได้";
      setClaimError(errMsg);
      showTopToast(errMsg, "danger");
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
    if (isBillOwner) return;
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg =
          typeof data.error === "string" && data.error.trim().length > 0
            ? data.error
            : locale === "en"
              ? "Could not verify slip."
              : "ไม่สามารถตรวจสอบสลิปได้";
        showTopToast(errMsg, "danger");
        return;
      }
      if (data.verification) {
        setSlipResult(data.verification);
        if (data.verification.status === "VERIFIED") {
          showTopToast(
            data.verification.message ||
              (locale === "en" ? "Slip verified!" : "ตรวจสอบสลิปสำเร็จ!"),
            "success",
          );
        } else if (data.verification.status === "DUPLICATE_REJECTED") {
          showTopToast(
            data.verification.message ||
              (locale === "en"
                ? "Duplicate slip rejected"
                : "สลิปซ้ำ ถูกปฏิเสธ"),
            "danger",
          );
        } else {
          showTopToast(
            data.verification.message ||
              (locale === "en"
                ? "Slip submitted for review"
                : "ส่งสลิปรอตรวจสอบแล้ว"),
            "danger",
          );
        }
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
    } catch {
      showTopToast(
        locale === "en"
          ? "Network error while verifying slip."
          : "เกิดข้อผิดพลาดระหว่างตรวจสอบสลิป",
        "danger",
      );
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
    if (isBillOwner) return;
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
              {bill.title} • {bill.payeeName} (
              {maskedTarget || maskTargetSafe(bill.promptPayTarget) || "-"})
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
            <button
              type="button"
              onClick={() => {
                const url = new URL(window.location.href);
                url.searchParams.set("openExternalBrowser", "1");
                window.location.href = url.toString();
              }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-800"
            >
              <ExternalLink size={12} />
              <span>
                {locale === "en"
                  ? "Open in Safari / Chrome"
                  : "เปิดใน Safari / Chrome"}
              </span>
            </button>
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

        {/* PromptPay QR Card OR Bill Owner Card OR Settled Card */}
        {activeShare && (
          <section className="rounded-[26px] border border-[#E5E8E5] bg-white p-5 shadow-xs">
            {bill.status === "SETTLED" ? (
              <div className="py-5 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#EAF9E6] text-[#2EA63A]">
                  <Check size={28} strokeWidth={3} />
                </div>
                <h2 className="mt-3 text-base font-extrabold text-[#141615]">
                  {t("guest.allSettledTitle")}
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
            ) : isBillOwner ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#2EA63A]/30 bg-[#EAF9E6] p-4">
                  <div className="text-sm font-extrabold text-[#141615]">
                    {t("guest.ownerBannerTitle")}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#4B524C]">
                    {t("guest.ownerBannerSub")}
                  </p>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6] px-4 py-3">
                  <div>
                    <div className="text-xs font-extrabold text-[#141615]">
                      {activeShare.participantName}
                    </div>
                    <div className="mt-0.5 text-sm font-black tabular-nums text-[#141615]">
                      {formatThb(activeShare.amountSatang)}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-extrabold ${
                      activeShare.status === "PAID"
                        ? "bg-[#EAF9E6] text-[#228B2E]"
                        : activeShare.status === "PENDING_VERIFY"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-white text-[#5A625B] border border-[#E5E8E5]"
                    }`}
                  >
                    {activeShare.status === "PAID"
                      ? locale === "en"
                        ? "Paid"
                        : "จ่ายแล้ว"
                      : activeShare.status === "PENDING_VERIFY"
                        ? locale === "en"
                          ? "Pending Review"
                          : "รอตรวจสอบ"
                        : locale === "en"
                          ? "Unpaid"
                          : "ยังไม่จ่าย"}
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void copyToClipboard(
                        payLink,
                        locale === "en"
                          ? "Payment link copied!"
                          : "คัดลอกลิงก์ส่งให้เพื่อนแล้ว!",
                      )
                    }
                    className="tino-green-btn flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-extrabold text-white transition active:scale-[0.99]"
                  >
                    <Link2 size={16} />
                    <span>
                      {locale === "en"
                        ? `Copy Link for ${activeShare.participantName}`
                        : `คัดลอกลิงก์ส่งให้เพื่อน (${activeShare.participantName})`}
                    </span>
                  </button>

                  {copiedText && (
                    <p className="text-center text-xs font-bold text-[#2EA63A]">
                      ✓ {copiedText}
                    </p>
                  )}

                  <Link
                    href="/"
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6] px-4 py-3 text-xs font-extrabold text-[#141615] transition hover:bg-[#EAECE9]"
                  >
                    <ArrowLeft size={14} />
                    <span>
                      {locale === "en"
                        ? "Back to Home to manage / approve slips"
                        : "กลับหน้าหลักเพื่อจัดการ/อนุมัติสลิป"}
                    </span>
                  </Link>
                </div>
              </div>
            ) : activeShare.status === "PAID" ? (
              <div className="py-5 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#EAF9E6] text-[#2EA63A]">
                  <Check size={28} strokeWidth={3} />
                </div>
                <h2 className="mt-3 text-base font-extrabold text-[#141615]">
                  {t("guest.memberPaidTitle", {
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
                    {qrStatus === "bank_account_only" ? (
                      <BankLogo code={bill.bankCode} size={18} />
                    ) : (
                      <PromptPayLogo size={18} />
                    )}
                    <span className="text-[11px] font-extrabold text-[#141615]">
                      {qrStatus === "bank_account_only"
                        ? locale === "en"
                          ? "BANK ACCOUNT TRANSFER"
                          : "โอนผ่านบัญชีธนาคาร"
                        : "THAI QR PAYMENT • PromptPay"}
                    </span>
                  </div>

                  {qrStatus === "ready" && qrDataUrl ? (
                    <>
                      <img
                        src={qrDataUrl}
                        alt="PromptPay QR Code"
                        style={{ WebkitTouchCallout: "default" }}
                        className="h-48 w-48 rounded-2xl border border-[#E5E8E5] bg-white p-2 shadow-xs"
                      />
                      {isStaticQr && (
                        <span className="mt-2 rounded-full bg-[#F6F7F6] px-3 py-1 text-[10px] font-bold text-[#5A625B]">
                          {locale === "en"
                            ? "Static QR (enter amount in bank app or pick items above)"
                            : "QR ไม่ระบุยอด (กรอกยอดเองในแอป หรือเลือกเมนูด้านบน)"}
                        </span>
                      )}
                      <p className="mt-1.5 text-center text-[10px] text-[#8C948D]">
                        {locale === "en"
                          ? "Tip: Press & hold the QR to save to Photos"
                          : "แตะค้างที่รูป QR เพื่อบันทึกลงอัลบั้มรูปได้ทันที"}
                      </p>
                    </>
                  ) : qrStatus === "bank_account_only" ? (
                    <div className="w-full rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6] p-4 text-center">
                      <div className="mx-auto flex items-center justify-center gap-2">
                        <BankLogo code={bill.bankCode} size={36} />
                        <div className="text-left">
                          <div className="text-xs font-extrabold text-[#141615]">
                            {getChannelBankName(bill.bankCode, locale)}
                          </div>
                          <div className="text-[11px] text-[#5A625B]">
                            {bill.payeeName}
                          </div>
                        </div>
                      </div>
                      <div className="mt-3 rounded-xl bg-white px-3 py-2.5 font-mono text-lg font-extrabold tracking-wider text-[#141615]">
                        {bill.bankAccountNo ?? bill.promptPayTarget}
                      </div>
                      <p className="mt-2 text-[11px] leading-relaxed text-[#5A625B]">
                        {locale === "en"
                          ? "This channel uses a bank account number instead of a PromptPay ID, so no QR code is generated."
                          : "ช่องทางนี้เป็นเลขบัญชีธนาคาร (ไม่ใช่เบอร์/รหัสพร้อมเพย์) จึงไม่มีรูป PromptPay QR ให้สแกน"}
                      </p>
                    </div>
                  ) : qrStatus === "missing_target" ? (
                    <div className="w-full rounded-2xl border border-amber-300 bg-amber-50 p-4 text-center text-xs text-amber-900">
                      <AlertTriangle
                        size={20}
                        className="mx-auto mb-1.5 text-amber-600"
                      />
                      <p className="font-bold">
                        {locale === "en"
                          ? "No PromptPay or bank account configured yet"
                          : "ผู้สร้างบิลยังไม่ได้ตั้งค่า PromptPay / เลขบัญชี"}
                      </p>
                      <p className="mt-1 text-[11px] text-amber-800">
                        {locale === "en"
                          ? "Ask the host to add a payment channel in their Profile."
                          : "กรุณาแจ้งผู้สร้างบิลให้เพิ่มช่องทางรับเงินในหน้าโปรไฟล์"}
                      </p>
                    </div>
                  ) : qrStatus === "error" ? (
                    <div className="w-full rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center text-xs text-rose-900">
                      <p className="font-bold">
                        {locale === "en"
                          ? "Could not generate PromptPay QR"
                          : "ไม่สามารถสร้างรูป PromptPay QR ได้"}
                      </p>
                      <div className="mt-3 flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setQrRetryTick((n) => n + 1)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700"
                        >
                          <RefreshCw size={12} />
                          <span>ลองสร้าง QR ใหม่</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void copyToClipboard(
                              bill.bankAccountNo ?? bill.promptPayTarget,
                              locale === "en"
                                ? "Copied!"
                                : "คัดลอก PromptPay แล้ว",
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-white px-3.5 py-1.5 text-[11px] font-bold text-rose-900 hover:bg-rose-100"
                        >
                          <Copy size={12} />
                          <span>คัดลอก PromptPay</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-48 w-48 items-center justify-center rounded-2xl bg-[#F6F7F6] text-xs font-medium text-[#5A625B]">
                      {locale === "en"
                        ? "Generating PromptPay QR..."
                        : "กำลังสร้าง PromptPay QR..."}
                    </div>
                  )}

                  <div className="mt-2.5 text-center text-xs text-[#5A625B]">
                    <span className="font-bold text-[#141615]">
                      {bill.payeeName}
                    </span>{" "}
                    • {maskedTarget || maskTargetSafe(bill.promptPayTarget) || "-"}
                  </div>

                  {/* Compact Pill Buttons */}
                  <div className="mt-3.5 flex w-full flex-wrap justify-center gap-2">
                    {qrDataUrl && (
                      <button
                        type="button"
                        disabled={savingQr}
                        onClick={() => void handleDownloadQrCard()}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition disabled:opacity-60 ${
                          qrSaved
                            ? "border-[#2EA63A] bg-[#EAF9E6] text-[#228B2E]"
                            : "border-[#E5E8E5] bg-[#F6F7F6] text-[#141615] hover:bg-[#EAECE9]"
                        }`}
                      >
                        {qrSaved ? (
                          <Check size={13} strokeWidth={3} />
                        ) : (
                          <Download size={13} />
                        )}
                        <span>
                          {t("guest.saveQr")}
                          {qrSaved ? " ✓" : ""}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void copyToClipboard(
                          bill.bankAccountNo ?? bill.promptPayTarget,
                          locale === "en"
                            ? "Account copied!"
                            : "คัดลอกเลขบัญชีแล้ว",
                          () => setAccountCopied(true),
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                        accountCopied
                          ? "border-[#2EA63A] bg-[#EAF9E6] text-[#228B2E]"
                          : "border-[#E5E8E5] bg-[#F6F7F6] text-[#141615] hover:bg-[#EAECE9]"
                      }`}
                    >
                      {accountCopied ? (
                        <Check size={13} strokeWidth={3} />
                      ) : (
                        <Copy size={13} />
                      )}
                      <span>
                        {t("guest.copyAccount")}
                        {accountCopied ? " ✓" : ""}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void copyToClipboard(
                          (activeShare.amountSatang / 100).toFixed(2),
                          locale === "en"
                            ? `Copied ${formatThb(activeShare.amountSatang)}`
                            : `คัดลอกยอด ${formatThb(activeShare.amountSatang)} แล้ว`,
                          () => setAmountCopied(true),
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                        amountCopied
                          ? "border-[#2EA63A] bg-[#EAF9E6] text-[#228B2E]"
                          : "border-[#E5E8E5] bg-[#F6F7F6] text-[#141615] hover:bg-[#EAECE9]"
                      }`}
                    >
                      {amountCopied ? (
                        <Check size={13} strokeWidth={3} />
                      ) : (
                        <Copy size={13} />
                      )}
                      <span>
                        {t("guest.copyAmount")} ({formatThb(activeShare.amountSatang)})
                        {amountCopied ? " ✓" : ""}
                      </span>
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
                    onClick={handlePayViaBankClick}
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

                  {qrStatus === "ready" && (
                    <div className="mt-2 text-center text-[11px] leading-relaxed text-[#5A625B]">
                      {qrSaved ? (
                        <span className="font-semibold text-[#228B2E]">
                          {locale === "en"
                            ? `✓ QR saved — tap above to open ${selectedBankConfig.shortLabel} and scan from Photos`
                            : `✓ บันทึก QR แล้ว — กดปุ่มด้านบนเพื่อเปิด ${selectedBankConfig.shortLabel} แล้วสแกนจากอัลบั้มได้เลย`}
                        </span>
                      ) : (
                        <span>
                          {locale === "en"
                            ? `Save QR to Photos before opening ${selectedBankConfig.shortLabel} so recipient & exact amount auto-fill`
                            : `บันทึก QR ลงอัลบั้มก่อนเปิดแอป เพื่อให้ ${selectedBankConfig.shortLabel} ดึงผู้รับและยอดเป๊ะอัตโนมัติ`}
                        </span>
                      )}
                      {" "}
                      <button
                        type="button"
                        onClick={() => setPaySheetOpen(true)}
                        className="font-bold text-[#141615] underline underline-offset-2 hover:text-[#2EA63A]"
                      >
                        {t("guest.openBankGuide", {
                          bank: selectedBankConfig.shortLabel,
                        })}
                      </button>
                    </div>
                  )}

                  {qrStatus === "bank_account_only" && (
                    <div className="mt-2 text-center text-[11px] leading-relaxed text-[#5A625B]">
                      {locale === "en"
                        ? "Bank account transfers require copying account & amount before opening your bank app"
                        : "บัญชีธนาคารต้องคัดลอกเลขบัญชีและยอดเงินก่อนเปิดแอปธนาคาร (กดปุ่มด้านบนเพื่อทำทีละขั้น)"}
                    </div>
                  )}

                  {launchNotice && (
                    <div className="mt-2.5 rounded-2xl bg-[#F6F7F6] p-3 text-[11px] text-[#5A625B]">
                      <div>💡 {launchNotice}</div>

                      {launchFallbackVisible && (
                        <div className="mt-2.5 space-y-2 border-t border-[#E5E8E5] pt-2.5">
                          <p className="font-semibold text-[#141615]">
                            {launchFallbackReason === "in_app"
                              ? locale === "en"
                                ? "In-app browsers (LINE / FB / IG) block opening banking apps directly."
                                : "เบราว์เซอร์ในแอป (LINE / FB / IG) บล็อกการเปิดแอปธนาคารโดยตรง"
                              : launchFallbackReason === "desktop"
                                ? qrStatus === "bank_account_only"
                                  ? locale === "en"
                                    ? `On desktop — open ${selectedBankConfig.shortLabel} on your phone and enter the account number & amount above to transfer`
                                    : `ใช้งานบนคอมพิวเตอร์ — เปิดแอป ${selectedBankConfig.shortLabel} บนมือถือ แล้วกรอกเลขบัญชีและยอดเงินด้านบนเพื่อโอนได้เลย`
                                  : locale === "en"
                                    ? `On desktop — open ${selectedBankConfig.shortLabel} on your phone to scan the QR on screen`
                                    : `ใช้งานบนคอมพิวเตอร์ — ใช้มือถือเปิดแอป ${selectedBankConfig.shortLabel} สแกน QR บนหน้าจอได้เลย`
                                : qrStatus === "bank_account_only"
                                  ? locale === "en"
                                    ? "If the bank app didn't open automatically, open it from your Home screen and paste the account number + amount to transfer"
                                    : "หากแอปไม่เปิดอัตโนมัติ ให้เปิดแอปจากหน้าโฮมแล้ววางเลขบัญชี + ยอดเงินเพื่อโอน"
                                  : locale === "en"
                                    ? `If ${selectedBankConfig.shortLabel} didn't open automatically, tap 'Save QR' and open your bank app from the Home screen to scan from Photos`
                                    : `หากแอป ${selectedBankConfig.shortLabel} ไม่เปิดอัตโนมัติ ให้กด 'บันทึก QR' แล้วเปิดแอปธนาคารจากหน้าโฮมเพื่อสแกนจากอัลบั้ม`}
                          </p>

                          <div className="flex flex-wrap gap-1.5">
                            {launchFallbackReason === "in_app" &&
                              isLineBrowser && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const url = new URL(window.location.href);
                                    url.searchParams.set(
                                      "openExternalBrowser",
                                      "1",
                                    );
                                    window.location.href = url.toString();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full bg-[#141615] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#2A2E2B]"
                                >
                                  <ExternalLink size={12} />
                                  <span>เปิดใน Safari / Chrome</span>
                                </button>
                              )}

                            {launchFallbackReason === "not_opened" &&
                              (devicePlatform === "ios" ||
                                devicePlatform === "android") && (
                                <a
                                  href={
                                    buildBankLaunchTarget(
                                      defaultBank,
                                      devicePlatform,
                                    ).fallbackUrl
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-full bg-[#141615] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#2A2E2B]"
                                >
                                  <ExternalLink size={12} />
                                  <span>
                                    {devicePlatform === "ios"
                                      ? "เปิด App Store"
                                      : "เปิด Play Store"}
                                  </span>
                                </a>
                              )}

                            {qrDataUrl && (
                              <button
                                type="button"
                                onClick={() => void handleDownloadQrCard()}
                                className="inline-flex items-center gap-1 rounded-full border border-[#E5E8E5] bg-white px-3 py-1.5 text-[11px] font-bold text-[#141615] hover:bg-[#EAECE9]"
                              >
                                <Download size={12} />
                                <span>บันทึก QR</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                void copyToClipboard(
                                  bill.bankAccountNo ?? bill.promptPayTarget,
                                  locale === "en"
                                    ? "Copied!"
                                    : "คัดลอกเลขบัญชี/พร้อมเพย์แล้ว",
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-full border border-[#E5E8E5] bg-white px-3 py-1.5 text-[11px] font-bold text-[#141615] hover:bg-[#EAECE9]"
                            >
                              <Copy size={12} />
                              <span>
                                {launchFallbackReason === "in_app"
                                  ? "คัดลอกเบอร์/เลขบัญชี"
                                  : "คัดลอกเลขบัญชี/พร้อมเพย์"}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )}

        {/* Return-from-Bank Action Banner */}
        {!isBillOwner &&
          returnedPendingBanner &&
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
        {!isBillOwner &&
          activeShare &&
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

      {/* Guided 2-Step Bank Pay Bottom Sheet */}
      {portalMounted &&
        paySheetOpen &&
        activeShare &&
        !isBillOwner &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setPaySheetOpen(false)}
            className="fixed inset-0 z-[10010] flex items-end justify-center bg-black/50 p-0 pt-[calc(env(safe-area-inset-top,0px)+3.25rem)] sm:items-center sm:p-4 sm:pt-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-full w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:max-h-[90vh] sm:rounded-[28px] sm:pb-5"
            >
            {/* Sheet Header */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BankLogo code={defaultBank} size={32} />
                <h2 className="text-base font-extrabold text-[#141615]">
                  {t("guest.sheetTitle", {
                    amount: formatThb(activeShare.amountSatang),
                    bank: selectedBankConfig.shortLabel,
                  })}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPaySheetOpen(false)}
                aria-label="Close"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F6F7F6] text-[#5A625B] hover:bg-[#EAECE9] hover:text-[#141615]"
              >
                <X size={16} />
              </button>
            </div>

            {/* Honest Expectation Box */}
            <div className="mt-3 rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6] p-3 text-xs leading-relaxed text-[#4B524C]">
              {qrStatus === "ready"
                ? t("guest.sheetHonestNote")
                : t("guest.sheetBankOnlyNote")}
            </div>

            {/* PromptPay QR 2-Step Flow OR Bank-Only Flow */}
            {qrStatus === "ready" && qrDataUrl ? (
              <div className="mt-4 space-y-3">
                {/* Compact QR Preview */}
                <div className="flex flex-col items-center rounded-2xl border border-[#E5E8E5] bg-white p-3.5">
                  <img
                    src={qrDataUrl}
                    alt="PromptPay QR Code"
                    style={{ WebkitTouchCallout: "default" }}
                    className="h-44 w-44 rounded-2xl border border-[#E5E8E5] bg-white p-2"
                  />
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs">
                    <span className="font-extrabold text-[#141615]">
                      {bill.payeeName}
                    </span>
                    <span className="text-[#5A625B]">
                      • {maskedTarget || maskTargetSafe(bill.promptPayTarget) || "-"}
                    </span>
                    <span className="rounded-full bg-[#EAF9E6] px-2.5 py-0.5 font-extrabold text-[#228B2E]">
                      {formatThb(activeShare.amountSatang)}
                    </span>
                  </div>
                </div>

                {/* Step 1 Card: Save QR */}
                <div className="rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6] p-3.5">
                  <button
                    type="button"
                    disabled={savingQr}
                    onClick={() => void handleDownloadQrCard()}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-extrabold transition active:scale-[0.99] disabled:opacity-60 ${
                      qrSaved
                        ? "border border-[#2EA63A] bg-[#EAF9E6] text-[#228B2E]"
                        : "bg-[#141615] text-white hover:bg-[#2A2E2B]"
                    }`}
                  >
                    {qrSaved ? (
                      <Check size={16} strokeWidth={3} />
                    ) : (
                      <Download size={16} />
                    )}
                    <span>
                      {qrSaved ? t("guest.step1Saved") : t("guest.step1SaveQr")}
                    </span>
                  </button>
                  <p className="mt-2 text-center text-[11px] leading-relaxed text-[#5A625B]">
                    {t("guest.step1IosHint")}
                  </p>
                  {!qrSaved && (
                    <div className="mt-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => setQrSaved(true)}
                        className="text-[11px] font-bold text-[#141615] underline underline-offset-2 hover:text-[#2EA63A]"
                      >
                        {t("guest.markSavedManual")}
                      </button>
                    </div>
                  )}
                </div>

                {/* Step 2 Card: Synchronous Open Bank App */}
                <div className="rounded-2xl border border-[#E5E8E5] bg-white p-3.5">
                  <button
                    type="button"
                    onClick={() => openBankAppNow()}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-extrabold transition active:scale-[0.99] ${
                      qrSaved
                        ? "tino-green-btn text-white"
                        : "border-2 border-[#141615] bg-white text-[#141615] hover:bg-[#F6F7F6]"
                    }`}
                  >
                    <BankLogo code={defaultBank} size={22} />
                    <span>
                      {t("guest.step2OpenBank", {
                        bank: selectedBankConfig.shortLabel,
                      })}
                    </span>
                  </button>
                  <p className="mt-2 text-center text-[11px] leading-relaxed text-[#5A625B]">
                    💡 {selectedBankConfig.scanGuideTh}
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {/* Destination Bank Payee Card */}
                <div className="rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6] p-3.5 text-center">
                  <div className="flex items-center justify-center gap-2.5">
                    <BankLogo code={bill.bankCode} size={32} />
                    <div className="text-left">
                      <div className="text-xs font-extrabold text-[#141615]">
                        {getChannelBankName(bill.bankCode, locale)}
                      </div>
                      <div className="text-[11px] text-[#5A625B]">
                        {bill.payeeName}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 rounded-xl bg-white px-3 py-2 font-mono text-base font-extrabold tracking-wider text-[#141615]">
                    {(bill.bankAccountNo ?? bill.promptPayTarget) || "-"}
                  </div>
                  <div className="mt-2 inline-block rounded-full bg-[#EAF9E6] px-3 py-0.5 text-xs font-extrabold text-[#228B2E]">
                    {formatThb(activeShare.amountSatang)}
                  </div>
                </div>

                {/* Step 1: Copy Account Number */}
                <button
                  type="button"
                  onClick={() =>
                    void copyToClipboard(
                      (bill.bankAccountNo ?? bill.promptPayTarget) || "",
                      locale === "en"
                        ? "Account copied!"
                        : "คัดลอกเลขบัญชีแล้ว",
                      () => setAccountCopied(true),
                    )
                  }
                  className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-extrabold transition active:scale-[0.99] ${
                    accountCopied
                      ? "border border-[#2EA63A] bg-[#EAF9E6] text-[#228B2E]"
                      : "bg-[#141615] text-white hover:bg-[#2A2E2B]"
                  }`}
                >
                  {accountCopied ? (
                    <Check size={16} strokeWidth={3} />
                  ) : (
                    <Copy size={16} />
                  )}
                  <span>
                    {accountCopied
                      ? t("guest.bankStep1Copied")
                      : t("guest.bankStep1CopyAcct", {
                          bank:
                            bill.bankCode === "PROMPTPAY"
                              ? "PromptPay"
                              : getBankConfig(bill.bankCode).shortLabel,
                        })}
                  </span>
                </button>

                {/* Step 2: Copy Exact Amount */}
                <button
                  type="button"
                  onClick={() =>
                    void copyToClipboard(
                      (activeShare.amountSatang / 100).toFixed(2),
                      locale === "en"
                        ? `Copied ${formatThb(activeShare.amountSatang)}`
                        : `คัดลอกยอด ${formatThb(activeShare.amountSatang)} แล้ว`,
                      () => setAmountCopied(true),
                    )
                  }
                  className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-extrabold transition active:scale-[0.99] ${
                    amountCopied
                      ? "border border-[#2EA63A] bg-[#EAF9E6] text-[#228B2E]"
                      : "bg-[#141615] text-white hover:bg-[#2A2E2B]"
                  }`}
                >
                  {amountCopied ? (
                    <Check size={16} strokeWidth={3} />
                  ) : (
                    <Copy size={16} />
                  )}
                  <span>
                    {amountCopied
                      ? t("guest.bankStep2Copied")
                      : t("guest.bankStep2CopyAmt", {
                          amount: formatThb(activeShare.amountSatang),
                        })}
                  </span>
                </button>

                {/* Step 3: Synchronous Open Bank App */}
                <div className="rounded-2xl border border-[#E5E8E5] bg-white p-3.5">
                  <button
                    type="button"
                    onClick={() => openBankAppNow()}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-extrabold transition active:scale-[0.99] ${
                      accountCopied || amountCopied
                        ? "tino-green-btn text-white"
                        : "border-2 border-[#141615] bg-white text-[#141615] hover:bg-[#F6F7F6]"
                    }`}
                  >
                    <BankLogo code={defaultBank} size={22} />
                    <span>
                      {t("guest.bankStep3OpenApp", {
                        bank: selectedBankConfig.shortLabel,
                      })}
                    </span>
                  </button>
                  <p className="mt-2 text-center text-[11px] leading-relaxed text-[#5A625B]">
                    💡{" "}
                    {t("guest.bankManualGuide", {
                      bank: selectedBankConfig.shortLabel,
                      destBank: getChannelBankName(bill.bankCode, locale),
                    })}
                  </p>
                </div>
              </div>
            )}

            {/* Side-by-side 1-tap Copy Pills (QR mode only; bank_account_only uses Step 1 & Step 2 above) */}
            {qrStatus === "ready" && (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void copyToClipboard(
                      bill.bankAccountNo ?? bill.promptPayTarget,
                      locale === "en"
                        ? "Account copied!"
                        : "คัดลอกเลขบัญชีแล้ว",
                      () => setAccountCopied(true),
                    )
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold transition ${
                    accountCopied
                      ? "border-[#2EA63A] bg-[#EAF9E6] text-[#228B2E]"
                      : "border-[#E5E8E5] bg-[#F6F7F6] text-[#141615] hover:bg-[#EAECE9]"
                  }`}
                >
                  {accountCopied ? (
                    <Check size={12} strokeWidth={3} />
                  ) : (
                    <Copy size={12} />
                  )}
                  <span className="truncate">
                    {t("guest.copyAccount")}
                    {accountCopied ? " ✓" : ""}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void copyToClipboard(
                      (activeShare.amountSatang / 100).toFixed(2),
                      locale === "en"
                        ? `Copied ${formatThb(activeShare.amountSatang)}`
                        : `คัดลอกยอด ${formatThb(activeShare.amountSatang)} แล้ว`,
                      () => setAmountCopied(true),
                    )
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold transition ${
                    amountCopied
                      ? "border-[#2EA63A] bg-[#EAF9E6] text-[#228B2E]"
                      : "border-[#E5E8E5] bg-[#F6F7F6] text-[#141615] hover:bg-[#EAECE9]"
                  }`}
                >
                  {amountCopied ? (
                    <Check size={12} strokeWidth={3} />
                  ) : (
                    <Copy size={12} />
                  )}
                  <span className="truncate">
                    {t("guest.copyAmount")} {formatThb(activeShare.amountSatang)}
                    {amountCopied ? " ✓" : ""}
                  </span>
                </button>
              </div>
            )}

            {copiedText && (
              <p className="mt-2 text-center text-xs font-bold text-[#2EA63A]">
                ✓ {copiedText}
              </p>
            )}

            {/* Launch Fallback inside Sheet */}
            {launchFallbackVisible && (
              <div className="mt-3 space-y-2 rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6] p-3 text-[11px] text-[#5A625B]">
                <p className="font-semibold text-[#141615]">
                  {launchFallbackReason === "in_app"
                    ? locale === "en"
                      ? "In-app browsers (LINE / FB / IG) block opening banking apps directly."
                      : "เบราว์เซอร์ในแอป (LINE / FB / IG) บล็อกการเปิดแอปธนาคารโดยตรง"
                    : launchFallbackReason === "desktop"
                      ? qrStatus === "bank_account_only"
                        ? locale === "en"
                          ? `On desktop — open ${selectedBankConfig.shortLabel} on your phone and enter the account number & amount above to transfer`
                          : `ใช้งานบนคอมพิวเตอร์ — เปิดแอป ${selectedBankConfig.shortLabel} บนมือถือ แล้วกรอกเลขบัญชีและยอดเงินด้านบนเพื่อโอนได้เลย`
                        : locale === "en"
                          ? `On desktop — open ${selectedBankConfig.shortLabel} on your phone to scan the QR on screen`
                          : `ใช้งานบนคอมพิวเตอร์ — ใช้มือถือเปิดแอป ${selectedBankConfig.shortLabel} สแกน QR บนหน้าจอได้เลย`
                      : qrStatus === "bank_account_only"
                        ? locale === "en"
                          ? "If the bank app didn't open automatically, open it from your Home screen and paste the account number + amount to transfer"
                          : "หากแอปไม่เปิดอัตโนมัติ ให้เปิดแอปจากหน้าโฮมแล้ววางเลขบัญชี + ยอดเงินเพื่อโอน"
                        : locale === "en"
                          ? `If ${selectedBankConfig.shortLabel} didn't open automatically, tap 'Save QR' and open your bank app from the Home screen to scan from Photos`
                          : `หากแอป ${selectedBankConfig.shortLabel} ไม่เปิดอัตโนมัติ ให้กด 'บันทึก QR' แล้วเปิดแอปธนาคารจากหน้าโฮมเพื่อสแกนจากอัลบั้ม`}
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {launchFallbackReason === "in_app" && isLineBrowser && (
                    <button
                      type="button"
                      onClick={() => {
                        const url = new URL(window.location.href);
                        url.searchParams.set("openExternalBrowser", "1");
                        window.location.href = url.toString();
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#141615] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#2A2E2B]"
                    >
                      <ExternalLink size={12} />
                      <span>เปิดใน Safari / Chrome</span>
                    </button>
                  )}

                  {launchFallbackReason === "not_opened" &&
                    (devicePlatform === "ios" ||
                      devicePlatform === "android") && (
                      <a
                        href={
                          buildBankLaunchTarget(defaultBank, devicePlatform)
                            .fallbackUrl
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-[#141615] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#2A2E2B]"
                      >
                        <ExternalLink size={12} />
                        <span>
                          {devicePlatform === "ios"
                            ? "เปิด App Store"
                            : "เปิด Play Store"}
                        </span>
                      </a>
                    )}
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}

      {/* Topmost Floating Notification Toast */}
      {portalMounted &&
        topToast &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className={`fixed left-1/2 z-[10050] tino-toast-safe-top flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-2.5 rounded-2xl border bg-[#141615]/95 px-4 py-3 text-xs font-extrabold text-white shadow-[0_14px_38px_rgba(0,0,0,0.45)] backdrop-blur-md ${
              topToast.tone === "danger"
                ? "border-rose-400/50"
                : "border-[#6CE052]/40"
            }`}
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                topToast.tone === "danger"
                  ? "bg-rose-500/20 text-rose-400"
                  : "bg-[#6CE052]/20 text-[#6CE052]"
              }`}
            >
              {topToast.tone === "danger" ? (
                <AlertTriangle size={14} strokeWidth={2.5} />
              ) : (
                <Check size={14} strokeWidth={3} />
              )}
            </span>
            <span className="line-clamp-2 flex-1">{topToast.message}</span>
            <button
              type="button"
              onClick={dismissTopToast}
              aria-label="Dismiss notification"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
            >
              <X size={14} />
            </button>
          </div>,
          document.body,
        )}
    </TinoAppFrame>
  );
}

export default GuestPayClient;
