"use client";

import {
  Beer,
  Car,
  Coffee,
  Droplets,
  Home,
  Plane,
  ShoppingBag,
  Tv,
  Utensils,
  Wifi,
  Zap,
} from "lucide-react";
import {
  getBankConfig,
  type BillCategoryId,
  type ChannelLogoCode,
  type RecurringServiceId,
} from "@harnbill/core";

export function HarnBillLogo({
  size = 36,
  inverted = false,
  className = "",
}: {
  size?: number;
  inverted?: boolean;
  className?: string;
}) {
  return (
    <img
      src="/images/harn-bill-mascot-logo.png"
      alt="HarnBill"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 object-contain ${
        inverted ? "brightness-0 invert" : ""
      } ${className}`}
    />
  );
}

export function BankLogo({
  code,
  size = 36,
  className = "",
}: {
  code: ChannelLogoCode;
  size?: number;
  className?: string;
}) {
  if (code === "PROMPTPAY") {
    return <PromptPayLogo size={size} className={className} />;
  }
  const bank = getBankConfig(code);
  if (!bank) {
    return <PromptPayLogo size={size} className={className} />;
  }
  return (
    <img
      src={`/logos/${bank.logoFile}`}
      alt={bank.shortLabel}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-xl object-cover shadow-xs ${className}`}
    />
  );
}

export function PromptPayLogo({
  size = 24,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <img
      src="/logos/promptpay.png"
      alt="PromptPay"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-xl object-cover ${className}`}
    />
  );
}

export function CategoryIcon({
  categoryId,
  size = 20,
  className = "",
}: {
  categoryId: BillCategoryId;
  size?: number;
  className?: string;
}) {
  switch (categoryId) {
    case "food":
      return <Utensils size={size} className={className} />;
    case "cafe":
      return <Coffee size={size} className={className} />;
    case "party":
      return <Beer size={size} className={className} />;
    case "transport":
      return <Car size={size} className={className} />;
    case "home":
      return <Home size={size} className={className} />;
    case "subscription":
      return <Tv size={size} className={className} />;
    case "trip":
      return <Plane size={size} className={className} />;
    default:
      return <ShoppingBag size={size} className={className} />;
  }
}

export function ServiceLogo({
  serviceId,
  logoFile,
  brandColor,
  size = 40,
}: {
  serviceId: RecurringServiceId;
  logoFile: string | null;
  brandColor: string;
  size?: number;
}) {
  if (logoFile) {
    return (
      <img
        src={`/logos/${logoFile}`}
        alt={serviceId}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-xl object-cover shadow-xs"
      />
    );
  }

  const iconSize = Math.round(size * 0.52);
  return (
    <div
      style={{ width: size, height: size, backgroundColor: brandColor }}
      className="flex shrink-0 items-center justify-center rounded-2xl text-white shadow-xs"
    >
      {serviceId === "rent" && <Home size={iconSize} />}
      {serviceId === "electricity" && <Zap size={iconSize} />}
      {serviceId === "water" && <Droplets size={iconSize} />}
      {serviceId === "internet" && <Wifi size={iconSize} />}
    </div>
  );
}
