"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { Copy, Upload, UserPlus, X } from "lucide-react";
import {
  parseHarnBillQrTarget,
  type FriendRecord,
  type UserProfile,
} from "@harnbill/core";
import { useI18n } from "@/components/I18nProvider";
import { getAvatarInitial } from "@/components/TinoPrimitives";

export interface FriendQrModalProps {
  open: boolean;
  currentUser: UserProfile;
  billId?: string | null;
  billTitle?: string | null;
  onClose: () => void;
  onFriendAdded?: (friend: FriendRecord, allFriends?: FriendRecord[]) => void;
  onToast?: (msg: string, tone?: "success" | "danger") => void;
}

function tryDecodeAtMaxDim(img: HTMLImageElement, maxDim: number): string | null {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: "attemptBoth",
  });
  return result?.data ?? null;
}

function decodeQrFromImage(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const hi = tryDecodeAtMaxDim(img, 1200);
        if (hi) {
          resolve(hi);
          return;
        }
        resolve(tryDecodeAtMaxDim(img, 600));
      };
      img.onerror = () => resolve(null);
      img.src = typeof reader.result === "string" ? reader.result : "";
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export function FriendQrModal({
  open,
  currentUser,
  billId,
  billTitle,
  onClose,
  onFriendAdded,
  onToast,
}: FriendQrModalProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [manualInput, setManualInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:3000";

  const inviteUrl = `${origin}/invite/${encodeURIComponent(currentUser.friendCode)}${
    billId ? `?bill=${encodeURIComponent(billId)}` : ""
  }`;

  useEffect(() => {
    if (!open) return;
    setErrorText(null);
    setManualInput("");

    let cancelled = false;
    QRCode.toDataURL(inviteUrl, {
      width: 280,
      margin: 2,
      color: { dark: "#141615", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });

    return () => {
      cancelled = true;
    };
  }, [open, inviteUrl]);

  if (!mounted || !open) return null;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      onToast?.(t("fqr.copied"), "success");
      onClose();
    } catch {
      setErrorText("Cannot access clipboard");
    }
  };

  const handleQrSubmit = async (rawValue: string) => {
    const target = parseHarnBillQrTarget(rawValue);
    if (!target) {
      setErrorText(t("fqr.qrDecodeFail"));
      return;
    }

    if (target.kind === "pay") {
      onClose();
      window.location.href = `/p/${encodeURIComponent(target.token)}`;
      return;
    }

    if (target.kind === "invite" && target.billId) {
      onClose();
      window.location.href = `/invite/${encodeURIComponent(target.code)}?bill=${encodeURIComponent(target.billId)}`;
      return;
    }

    const code = target.code;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ friendCode: code }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.friend) {
        onFriendAdded?.(data.friend, data.friends);
        onToast?.(
          t("fqr.friendAdded", { name: data.friend.displayName }),
          "success",
        );
        onClose();
      } else {
        setErrorText(data.error ?? t("fqr.qrDecodeFail"));
      }
    } catch {
      setErrorText(t("fqr.qrDecodeFail"));
    } finally {
      setLoading(false);
    }
  };

  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setErrorText(null);
    const decoded = await decodeQrFromImage(file);
    e.target.value = "";
    if (!decoded) {
      setLoading(false);
      setErrorText(t("fqr.qrDecodeFail"));
      return;
    }
    setLoading(false);
    await handleQrSubmit(decoded);
  };

  const modalHeading = billId
    ? locale === "en"
      ? "Bill Invite QR"
      : "QR เชิญเพื่อนเข้าบิล"
    : t("fqr.title");

  const inputPlaceholder =
    locale === "en"
      ? "Friend code, /invite/...?bill=..., or /p/..."
      : "รหัสเพื่อน, ลิงก์เชิญบิล หรือลิงก์จ่ายเงิน";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-[#141615]/70 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-[375px] rounded-[32px] bg-white p-5 text-center shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="text-sm font-black text-[#141615]">
            {modalHeading}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Friend QR Modal"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F4F2] text-xs font-bold text-[#4B524C] hover:bg-[#E5E8E5]"
          >
            <X size={15} />
          </button>
        </div>

        {/* Dark Charcoal Profile QR Card */}
        <div className="mt-4 flex flex-col items-center rounded-[26px] bg-[#141615] p-5 text-white">
          <div
            style={{ backgroundColor: currentUser.avatarColor || "#2EA63A" }}
            className="flex h-12 w-12 items-center justify-center rounded-full text-lg font-black text-white ring-2 ring-[#6CE052]"
          >
            {getAvatarInitial(currentUser.displayName)}
          </div>
          <div className="mt-2 text-base font-black text-white">
            {currentUser.displayName}
          </div>
          <div className="text-xs font-bold text-[#6CE052]">
            ID: {currentUser.friendCode}
          </div>

          {billTitle && (
            <div className="mt-2 rounded-full bg-[#6CE052]/20 px-3 py-0.5 text-[11px] font-extrabold text-[#6CE052]">
              {t("fqr.billBadge", { title: billTitle })}
            </div>
          )}

          <div className="mt-3.5 rounded-2xl bg-white p-2.5 shadow-md">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Profile QR ${currentUser.friendCode}`}
                className="h-36 w-36 rounded-xl"
              />
            ) : (
              <div className="flex h-36 w-36 items-center justify-center text-xs font-bold text-[#5A625B]">
                QR...
              </div>
            )}
          </div>

          <div className="mt-2.5 text-[11px] text-white/65">
            {billId
              ? locale === "en"
                ? "Friends scan to join this bill and pick their share"
                : "ให้เพื่อนสแกนเพื่อเข้าบิลนี้และเลือกชื่อของตัวเองทันที"
              : t("fqr.hint")}
          </div>
        </div>

        {/* Copy Link + Upload/Scan Friend QR */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F2F4F2] px-3 py-3 text-xs font-extrabold text-[#141615] transition hover:bg-[#E5E8E5]"
          >
            <Copy size={13} />
            <span>{t("fqr.copyLink")}</span>
          </button>

          <label className="tino-green-btn inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-3 text-xs font-extrabold text-white transition active:scale-[0.98]">
            <Upload size={13} />
            <span className="truncate">{t("fqr.uploadScan")}</span>
            <input
              type="file"
              accept="image/*"
              disabled={loading}
              onChange={(e) => void handleQrFileChange(e)}
              className="hidden"
            />
          </label>
        </div>

        {/* Manual Friend Code / Invite URL Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleQrSubmit(manualInput);
          }}
          className="mt-3 flex gap-2"
        >
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder={inputPlaceholder}
            className="flex-1 rounded-xl border border-[#E2E5E2] bg-[#F6F7F6] px-3 py-2 text-xs font-bold text-[#141615] focus:border-[#2EA63A] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !manualInput.trim()}
            className="inline-flex items-center gap-1 rounded-xl bg-[#181A18] px-3 py-2 text-xs font-extrabold text-[#6CE052] disabled:opacity-50"
          >
            <UserPlus size={13} />
            <span>{t("fqr.addBtn")}</span>
          </button>
        </form>

        {errorText && (
          <p className="mt-2 text-xs font-bold text-rose-600">{errorText}</p>
        )}
      </div>
    </div>,
    document.body,
  );
}

export default FriendQrModal;
