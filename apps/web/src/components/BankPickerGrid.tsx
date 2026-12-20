"use client";

import { Check } from "lucide-react";
import {
  THAI_BANKS,
  type ChannelLogoCode,
  type ThaiBankCode,
} from "@harnbill/core";
import { BankLogo, PromptPayLogo } from "@/components/BrandLogos";

interface BankPickerGridProps<T extends ChannelLogoCode = ThaiBankCode> {
  value: T;
  onChange: (code: T) => void;
  variant?: "full" | "compact";
  includePromptPay?: boolean;
}

export default function BankPickerGrid<
  T extends ChannelLogoCode = ThaiBankCode,
>({
  value,
  onChange,
  variant = "full",
  includePromptPay = false,
}: BankPickerGridProps<T>) {
  const compact = variant === "compact";
  const promptPaySelected = value === "PROMPTPAY";

  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {includePromptPay && (
        <button
          type="button"
          onClick={() => onChange("PROMPTPAY" as T)}
          aria-pressed={promptPaySelected}
          style={promptPaySelected ? { borderColor: "#2EA63A" } : undefined}
          className={`relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-2.5 text-center transition active:scale-[0.97] ${
            promptPaySelected
              ? "border-2 bg-[#EAF9E6] shadow-xs"
              : "border-[#E5E8E5] bg-white hover:border-[#C5CCC5] hover:bg-[#F6F7F6]"
          }`}
        >
          {promptPaySelected && (
            <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#2EA63A] text-white">
              <Check size={10} strokeWidth={3} />
            </span>
          )}
          <PromptPayLogo size={compact ? 30 : 34} />
          <span className="line-clamp-1 text-[11px] font-bold text-[#141615]">
            PromptPay
          </span>
        </button>
      )}
      {THAI_BANKS.map((bank) => {
        const selected = bank.code === value;
        return (
          <button
            key={bank.code}
            type="button"
            onClick={() => onChange(bank.code as T)}
            aria-pressed={selected}
            style={
              selected
                ? { borderColor: "#2EA63A" }
                : undefined
            }
            className={`relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-2.5 text-center transition active:scale-[0.97] ${
              selected
                ? "border-2 bg-[#EAF9E6] shadow-xs"
                : "border-[#E5E8E5] bg-white hover:border-[#C5CCC5] hover:bg-[#F6F7F6]"
            }`}
          >
            {selected && (
              <span
                className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#2EA63A] text-white"
              >
                <Check size={10} strokeWidth={3} />
              </span>
            )}
            <BankLogo code={bank.code} size={compact ? 34 : 38} />
            <span className="line-clamp-1 text-[11px] font-bold text-[#141615]">
              {bank.shortLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
}
