"use client";

import type { ReactNode } from "react";

export function getAvatarInitial(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toUpperCase() : "?";
}

export function TinoAppFrame({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className="min-h-screen w-full bg-[#F6F7F6] sm:tino-backdrop sm:px-4 sm:py-6">
      <div
        className={`mx-auto flex min-h-screen w-full max-w-[430px] flex-col overflow-hidden bg-[#F6F7F6] sm:min-h-[820px] sm:rounded-[38px] sm:tino-phone-frame ${className}`}
      >
        {children}
      </div>
    </div>
  );
}

export function SplitAmountText({
  satang,
  className = "",
  satangClassName = "text-[0.58em] opacity-55 font-bold",
  prefix = "฿",
}: {
  satang: number;
  className?: string;
  satangClassName?: string;
  prefix?: string;
}) {
  const safe = Math.round(satang);
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const baht = Math.floor(abs / 100).toLocaleString("en-US");
  const rem = (abs % 100).toString().padStart(2, "0");

  return (
    <span className={`tabular-nums tracking-tight ${className}`}>
      {sign}
      {prefix}
      {baht}
      <span className={satangClassName}>.{rem}</span>
    </span>
  );
}

export interface TinoNavItem<T extends string> {
  id: T;
  label: string;
  icon: (active: boolean) => ReactNode;
  badge?: number;
}

export function TinoBottomNav<T extends string>({
  items,
  activeId,
  onSelect,
}: {
  items: TinoNavItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
}) {
  return (
    <nav
      aria-label="Primary Navigation"
      className="sticky bottom-0 z-30 mt-auto border-t border-[#E5E8E5] bg-white/95 px-3 pb-3 pt-2 backdrop-blur"
    >
      <div className="grid grid-cols-4 items-end gap-1">
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className="group relative flex flex-col items-center justify-center gap-1 py-1 text-center transition"
            >
              {active ? (
                <span className="-mt-4 flex h-11 w-14 items-center justify-center rounded-2xl bg-[#181A18] text-[#6CE052] shadow-lg transition-transform">
                  {item.icon(true)}
                </span>
              ) : (
                <span className="flex h-9 w-12 items-center justify-center rounded-2xl text-[#6A736B] transition group-hover:bg-[#F2F4F2] group-hover:text-[#141615]">
                  {item.icon(false)}
                </span>
              )}
              <span
                className={`text-[11px] font-bold leading-none ${
                  active ? "text-[#141615]" : "text-[#6A736B]"
                }`}
              >
                {item.label}
              </span>
              {typeof item.badge === "number" && item.badge > 0 && (
                <span className="absolute right-3 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F5D227] px-1 text-[10px] font-black text-[#141615]">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
