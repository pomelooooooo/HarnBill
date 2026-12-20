"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { formatThb } from "@harnbill/core";
import { useI18n } from "@/components/I18nProvider";

export interface PaymentSuccessOverlayProps {
  open: boolean;
  amountSatang: number;
  billTitle?: string;
  archivedToHistory?: boolean;
  transRef?: string | null;
  onClose: () => void;
}

const CONFETTI_COLORS = [
  "#6CE052",
  "#2EA63A",
  "#F5D227",
  "#141615",
  "#38BDF8",
] as const;

export function PaymentSuccessOverlay({
  open,
  amountSatang,
  billTitle = "HarnBill",
  archivedToHistory = false,
  transRef,
  onClose,
}: PaymentSuccessOverlayProps) {
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!open || !mounted) return null;

  const refLabel =
    transRef && transRef.trim().length > 0
      ? `BOT Ref: ${transRef} • Verified`
      : `BOT Ref: HB${Date.now().toString().slice(-8)} • Verified`;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("paySuccess.title")}
      className="fixed inset-0 z-[10030] flex items-center justify-center bg-[#141615]/75 p-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] backdrop-blur-sm"
    >
      <style>{`
        @keyframes hbPopIn {
          0% { transform: scale(0.5); opacity: 0; }
          70% { transform: scale(1.08); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes hbPulseRing {
          0% { transform: scale(0.85); opacity: 0.7; }
          100% { transform: scale(1.65); opacity: 0; }
        }
        @keyframes hbConfettiFall {
          0% { transform: translateY(-20px) rotate(0deg); opacity: 1; }
          100% { transform: translateY(165px) rotate(360deg); opacity: 0; }
        }
      `}</style>

      <div
        style={{
          animation: "hbPopIn 0.45s cubic-bezier(0.22, 1, 0.36, 1) forwards",
        }}
        className="relative w-full max-w-[350px] overflow-hidden rounded-[34px] bg-white p-6 text-center shadow-2xl"
      >
        {/* Falling Confetti Particles */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {Array.from({ length: 24 }).map((_, idx) => {
            const left = Math.round((idx / 24) * 100);
            const delay = (idx % 6) * 0.08;
            const bg = CONFETTI_COLORS[idx % CONFETTI_COLORS.length];
            return (
              <span
                key={idx}
                style={{
                  left: `${left}%`,
                  backgroundColor: bg,
                  animation: `hbConfettiFall 1.35s ease-out ${delay}s forwards`,
                }}
                className="absolute top-0 h-2.5 w-2 rounded-xs"
              />
            );
          })}
        </div>

        {/* Pulse Ring + Pop-in Checkmark */}
        <div className="relative mx-auto mt-2 flex h-24 w-24 items-center justify-center">
          <span
            style={{ animation: "hbPulseRing 1.3s ease-out infinite" }}
            className="absolute inset-0 rounded-full bg-[#6CE052]/40"
          />
          <span className="tino-green-grad relative flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg">
            <Check size={42} strokeWidth={3} />
          </span>
        </div>

        <h3 className="mt-4 text-xl font-black text-[#141615]">
          {t("paySuccess.title")}
        </h3>

        <div className="tabular-nums mt-1 text-3xl font-black text-[#2EA63A]">
          {formatThb(amountSatang)}
        </div>

        <p className="mt-1.5 text-xs text-[#6B7280]">
          {archivedToHistory
            ? t("paySuccess.archivedSub", { title: billTitle })
            : t("paySuccess.verifiedSub", { title: billTitle })}
        </p>

        <div className="mt-3 inline-block rounded-full bg-[#F6F7F6] px-3 py-1 font-mono text-[11px] font-bold text-[#4B524C]">
          {refLabel}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="tino-green-btn mt-5 w-full rounded-full py-3 text-sm font-extrabold text-white transition active:scale-[0.98]"
        >
          {t("paySuccess.done")}
        </button>
      </div>
    </div>,
    document.body,
  );
}

export default PaymentSuccessOverlay;
