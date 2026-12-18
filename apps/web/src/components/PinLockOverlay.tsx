"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Fingerprint, X } from "lucide-react";
import type { UserProfile } from "@harnbill/core";
import { HarnBillLogo } from "@/components/BrandLogos";
import { useI18n } from "@/components/I18nProvider";

const WEBAUTHN_CRED_PREFIX = "harnbill_webauthn_cred_";

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBuffer(b64url: string): ArrayBuffer {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function registerWebAuthnPlatformCredential(
  user: Pick<UserProfile, "id" | "email" | "displayName">,
): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    typeof window.PublicKeyCredential === "undefined" ||
    !navigator.credentials
  ) {
    return false;
  }
  try {
    const available =
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) return false;

    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userIdBytes = new TextEncoder().encode(user.id);

    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: "HarnBill",
          id: window.location.hostname || "localhost",
        },
        user: {
          id: userIdBytes,
          name: user.email || user.displayName,
          displayName: user.displayName,
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required",
        },
        timeout: 30000,
      },
    })) as PublicKeyCredential | null;

    if (cred?.rawId) {
      window.localStorage.setItem(
        `${WEBAUTHN_CRED_PREFIX}${user.id}`,
        bufferToBase64Url(cred.rawId),
      );
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function verifyWebAuthnPlatformCredential(
  user: Pick<UserProfile, "id" | "email" | "displayName">,
): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    typeof window.PublicKeyCredential === "undefined" ||
    !navigator.credentials
  ) {
    return false;
  }
  try {
    const available =
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) return false;

    const savedId = window.localStorage.getItem(
      `${WEBAUTHN_CRED_PREFIX}${user.id}`,
    );
    if (!savedId) {
      return await registerWebAuthnPlatformCredential(user);
    }

    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname || "localhost",
        allowCredentials: [
          {
            type: "public-key",
            id: base64UrlToBuffer(savedId),
          },
        ],
        userVerification: "required",
        timeout: 30000,
      },
    });
    return Boolean(assertion);
  } catch {
    return false;
  }
}

export interface PinLockOverlayProps {
  open: boolean;
  mode: "setup" | "unlock";
  currentUser?: UserProfile | null;
  biometricEnabled?: boolean;
  skippable?: boolean;
  mandatory?: boolean;
  onClose: () => void;
  onSuccess?: (
    mode: "setup" | "unlock",
    updatedUser?: UserProfile,
    usedBiometric?: boolean,
  ) => void;
}

const NUMPAD_KEYS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "C",
  "0",
  "⌫",
] as const;

export function PinLockOverlay({
  open,
  mode,
  currentUser,
  biometricEnabled = false,
  skippable = true,
  mandatory = false,
  onClose,
  onSuccess,
}: PinLockOverlayProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [pinBuffer, setPinBuffer] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [platformSupported, setPlatformSupported] = useState(false);
  const [enableBioOnSetup, setEnableBioOnSetup] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setPinBuffer("");
    setErrorMsg(null);
    setShaking(false);
    setSubmitting(false);

    if (
      typeof window !== "undefined" &&
      typeof window.PublicKeyCredential !== "undefined" &&
      typeof window.PublicKeyCredential
        .isUserVerifyingPlatformAuthenticatorAvailable === "function"
    ) {
      window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        .then((ok) => {
          setPlatformSupported(ok);
          setEnableBioOnSetup(ok && Boolean(currentUser?.biometricEnabled));
        })
        .catch(() => setPlatformSupported(false));
    }
  }, [open, mode, currentUser?.biometricEnabled]);

  const triggerErrorShake = useCallback((msg: string) => {
    setErrorMsg(msg);
    setShaking(true);
    setTimeout(() => {
      setShaking(false);
      setPinBuffer("");
    }, 460);
  }, []);

  const submitPin = useCallback(
    async (sixDigits: string) => {
      if (submitting) return;
      setSubmitting(true);
      setErrorMsg(null);
      try {
        if (mode === "setup") {
          let bioRegistered = Boolean(currentUser?.biometricEnabled);
          if (enableBioOnSetup && currentUser) {
            const ok = await registerWebAuthnPlatformCredential(currentUser);
            if (ok) bioRegistered = true;
          }

          const res = await fetch("/api/auth/pin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "set",
              pin: sixDigits,
              biometricEnabled: bioRegistered,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.ok !== false) {
            onSuccess?.("setup", data.user, false);
            onClose();
          } else {
            triggerErrorShake(data.error ?? t("pin.wrong"));
          }
        } else {
          const res = await fetch("/api/auth/pin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "verify",
              pin: sixDigits,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.ok !== false && data.valid !== false) {
            onSuccess?.("unlock", data.user, false);
            onClose();
          } else {
            triggerErrorShake(data.error ?? t("pin.wrong"));
          }
        }
      } catch {
        triggerErrorShake(t("pin.wrong"));
      } finally {
        setSubmitting(false);
      }
    },
    [
      submitting,
      mode,
      enableBioOnSetup,
      currentUser,
      onSuccess,
      onClose,
      triggerErrorShake,
      t,
    ],
  );

  const pressKey = useCallback(
    (key: string) => {
      if (submitting) return;
      setErrorMsg(null);
      if (key === "C") {
        setPinBuffer("");
        return;
      }
      if (key === "⌫") {
        setPinBuffer((prev) => prev.slice(0, -1));
        return;
      }
      if (/^\d$/.test(key)) {
        setPinBuffer((prev) => {
          if (prev.length >= 6) return prev;
          const next = prev + key;
          if (next.length === 6) {
            setTimeout(() => {
              void submitPin(next);
            }, 120);
          }
          return next;
        });
      }
    },
    [submitting, submitPin],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        pressKey(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        pressKey("⌫");
      } else if (e.key === "Escape" && !mandatory && (mode === "setup" || skippable)) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, pressKey, mode, skippable, mandatory, onClose]);

  const handleBiometricSetupOnly = async () => {
    if (!currentUser) {
      setErrorMsg(t("pin.bioUnavailable"));
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const registered = await registerWebAuthnPlatformCredential(currentUser);
      if (!registered) {
        setErrorMsg(t("pin.bioUnavailable"));
        return;
      }
      const res = await fetch("/api/auth/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggleBiometric",
          biometricEnabled: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok !== false) {
        onSuccess?.("setup", data.user, true);
        onClose();
      } else {
        setErrorMsg(data.error ?? t("pin.bioUnavailable"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleBiometricUnlock = async () => {
    if (!currentUser) {
      setErrorMsg(t("pin.bioUnavailable"));
      return;
    }
    if (!platformSupported) {
      setErrorMsg(t("pin.bioUnavailable"));
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const verified = await verifyWebAuthnPlatformCredential(currentUser);
      if (verified) {
        onSuccess?.("unlock", undefined, true);
        onClose();
      } else {
        setErrorMsg(t("pin.bioUnavailable"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!mounted || !open) return null;

  const canClose = !mandatory && (mode === "setup" || skippable);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-[#141615]/92 p-4 backdrop-blur-md"
    >
      <style>{`
        @keyframes hbPinShake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-8px); }
          75% { transform: translateX(8px); }
        }
      `}</style>

      <div className="w-full max-w-[360px] rounded-[34px] bg-[#181A18] p-6 text-center text-white shadow-2xl ring-1 ring-white/10">
        <div className="flex min-h-8 items-center justify-end">
          {canClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PIN overlay"
              className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/75 transition hover:bg-white/20"
            >
              {mode === "setup" ? (
                <span>{t("pin.skip")}</span>
              ) : (
                <X size={14} />
              )}
            </button>
          )}
        </div>

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-lg">
          <HarnBillLogo size={44} />
        </div>

        <h3 className="mt-3 text-lg font-black text-white">
          {mode === "setup" ? t("pin.setupHeading") : t("pin.unlockHeading")}
        </h3>
        <p className="mt-1 text-xs text-white/60">
          {mode === "setup" ? t("pin.setupSub") : t("pin.unlockSub")}
        </p>

        {/* 6 PIN Dots */}
        <div
          style={
            shaking ? { animation: "hbPinShake 0.24s ease-in-out 2" } : undefined
          }
          className="mt-5 flex justify-center gap-3"
        >
          {Array.from({ length: 6 }).map((_, idx) => {
            const filled = idx < pinBuffer.length;
            return (
              <span
                key={idx}
                className={`h-3.5 w-3.5 rounded-full transition ${
                  filled
                    ? shaking
                      ? "bg-rose-500"
                      : "scale-110 bg-[#6CE052]"
                    : "bg-white/20"
                }`}
              />
            );
          })}
        </div>

        {errorMsg && (
          <p className="mt-2.5 text-xs font-bold text-rose-400">{errorMsg}</p>
        )}

        {/* Setup Biometric Options */}
        {mode === "setup" && platformSupported && (
          <div className="mt-4 flex flex-col items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleBiometricSetupOnly()}
              className="inline-flex items-center gap-2 rounded-full border border-[#6CE052]/40 bg-[#6CE052]/15 px-4 py-2 text-xs font-extrabold text-[#6CE052] transition hover:bg-[#6CE052]/25"
            >
              <Fingerprint size={16} />
              <span>
                {locale === "en"
                  ? "Use Face ID / Touch ID instead"
                  : "ตั้งค่า Face ID / ลายนิ้วมือ ทันที"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setEnableBioOnSetup((v) => !v)}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                enableBioOnSetup
                  ? "border-[#6CE052] bg-[#6CE052]/20 text-[#6CE052]"
                  : "border-white/15 bg-white/5 text-white/70"
              }`}
            >
              <span>{t("pin.enableBioOnSetup")}</span>
            </button>
          </div>
        )}

        {/* Biometric Quick Unlock Button */}
        {mode === "unlock" && (biometricEnabled || platformSupported) && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleBiometricUnlock()}
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#6CE052]/40 bg-[#6CE052]/15 px-4 py-2 text-xs font-extrabold text-[#6CE052] transition hover:bg-[#6CE052]/25"
          >
            <Fingerprint size={16} />
            <span>{t("pin.bioUnlock")}</span>
          </button>
        )}

        {/* 3x4 Numpad */}
        <div className="mt-5 grid grid-cols-3 gap-2.5">
          {NUMPAD_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              disabled={submitting}
              onClick={() => pressKey(k)}
              className="flex h-13 items-center justify-center rounded-2xl bg-white/8 py-3 text-base font-black text-white transition hover:bg-white/15 active:scale-95 disabled:opacity-50"
            >
              {k}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default PinLockOverlay;
