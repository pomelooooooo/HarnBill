"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import jsQR from "jsqr";
import {
  Bell,
  CalendarClock,
  Camera,
  Check,
  Copy,
  Eye,
  EyeOff,
  Home,
  Link2,
  Lock,
  LogOut,
  Minus,
  Pencil,
  Plus,
  QrCode,
  Receipt,
  Sparkles,
  Trash2,
  User,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import {
  AVATAR_COLOR_PRESETS,
  BILL_CATEGORIES,
  RECURRING_SERVICES,
  SPLIT_RATIO_PRESETS,
  TAX_SC_PRESETS,
  bahtToSatang,
  buildNudgeMessage,
  calculateRecurringMonthlyBill,
  calculateSplit,
  formatThb,
  isValidPromptPayTarget,
  maskAccountDisplay,
  parsePromptPayPayload,
  type BillCategoryId,
  type ChannelLogoCode,
  type FriendRecord,
  type NudgeTone,
  type RecurringOneTimeItemInput,
  type RecurringRuleItemInput,
  type RecurringServiceId,
  type SplitMode,
  type ThaiBankCode,
  type UserProfile,
} from "@harnbill/core";
import type {
  BillRecord,
  BillShareRecord,
  PaymentChannelRecord,
  RecurringRuleRecord,
} from "@/lib/store";
import BankPickerGrid from "@/components/BankPickerGrid";
import { AvatarCropperModal } from "@/components/AvatarCropperModal";
import {
  BankLogo,
  CategoryIcon,
  PromptPayLogo,
  ServiceLogo,
} from "@/components/BrandLogos";
import { FriendQrModal } from "@/components/FriendQrModal";
import { LocalePill, useI18n } from "@/components/I18nProvider";
import { OutlineMascotLoader } from "@/components/LoadingScreen";
import { PaymentSuccessOverlay } from "@/components/PaymentSuccessOverlay";
import {
  PinLockOverlay,
  registerWebAuthnPlatformCredential,
} from "@/components/PinLockOverlay";
import {
  SplitAmountText,
  TinoAppFrame,
  TinoBottomNav,
  getAvatarInitial,
} from "@/components/TinoPrimitives";

export interface HostDashboardProps {
  initialBills: BillRecord[];
  initialChannels: PaymentChannelRecord[];
  initialRecurringRules: RecurringRuleRecord[];
  currentUser?: UserProfile;
  initialFriends?: FriendRecord[];
  storeMode?: "supabase" | "demo";
}

type DashboardTab = "bills" | "create" | "recurring" | "channels";
type DirectionFilter = "ALL" | "OWED" | "OWING";

interface DraftItem {
  id: string;
  name: string;
  priceBaht: string;
  quantity: number;
  /** Participant display names assigned to this item; undefined means all selectedFriends */
  assigneeNames?: string[];
}

interface BuilderItemDraft {
  id: string;
  name: string;
  pricingMode: "FIXED" | "VARIABLE";
  amountBaht: string;
  ratioId: "EQUAL" | "60_40" | "70_30";
}

interface OneTimeDraft {
  id: string;
  name: string;
  amountBaht: string;
}

interface RichToastState {
  message: string;
  tone: "success" | "danger";
  copyUrl?: string;
}

interface PaymentNotifEvent {
  id: string;
  billId: string;
  billTitle: string;
  kind: "PAID" | "PENDING_VERIFY" | "YOUR_SHARE_PAID";
  actorName: string;
  amountSatang: number;
  bankName?: string | null;
  transRef?: string | null;
  timestamp: string;
}

function formatRelativeNotifTime(
  iso: string,
  locale: "th" | "en",
  justNowLabel: string,
): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts) || ts <= 0) return justNowLabel;
  const diffMs = Math.max(0, Date.now() - ts);
  if (diffMs < 60_000) return justNowLabel;
  if (diffMs < 3_600_000) {
    const mins = Math.floor(diffMs / 60_000);
    return locale === "en" ? `${mins}m ago` : `${mins} นาทีที่แล้ว`;
  }
  if (diffMs < 86_400_000) {
    const hrs = Math.floor(diffMs / 3_600_000);
    return locale === "en" ? `${hrs}h ago` : `${hrs} ชม. ที่แล้ว`;
  }
  const days = Math.floor(diffMs / 86_400_000);
  return locale === "en" ? `${days}d ago` : `${days} วันที่แล้ว`;
}

const FALLBACK_USER: UserProfile = {
  id: "user-nut",
  email: "nut@harnbill.app",
  displayName: "นัท",
  avatarColor: "#2EA63A",
  authProvider: "google",
  friendCode: "HB-NUT888",
  preferredLocale: "th",
  defaultPayerBankCode: "KBANK",
  pinEnabled: false,
  biometricEnabled: false,
  createdAt: "2026-01-01T00:00:00.000Z",
};

function getBillOwnerId(bill: BillRecord): string | undefined {
  return (bill as BillRecord & { ownerUserId?: string }).ownerUserId;
}

function getBillDirection(
  bill: BillRecord,
  user: UserProfile,
): "OWED" | "OWING" {
  const explicit = (bill as BillRecord & { direction?: "OWED" | "OWING" })
    .direction;
  if (explicit === "OWED" || explicit === "OWING") return explicit;
  const ownerId = getBillOwnerId(bill);
  if (ownerId) return ownerId === user.id ? "OWED" : "OWING";
  return "OWED";
}

function findUserShareInBill(
  bill: BillRecord,
  user: UserProfile,
): BillShareRecord | undefined {
  const byId = bill.shares.find(
    (s) => (s as BillShareRecord & { userId?: string }).userId === user.id,
  );
  if (byId) return byId;
  const lower = user.displayName.trim().toLowerCase();
  return (
    bill.shares.find((s) => s.participantName.trim().toLowerCase() === lower) ??
    bill.shares.find((s) =>
      s.participantName.trim().toLowerCase().startsWith(lower),
    )
  );
}

export function HostDashboard({
  initialBills,
  initialChannels,
  initialRecurringRules,
  currentUser: initialUser,
  initialFriends = [],
}: HostDashboardProps) {
  const { locale, syncLocale, t } = useI18n();

  const [user, setUser] = useState<UserProfile>(initialUser ?? FALLBACK_USER);
  const [friends, setFriends] = useState<FriendRecord[]>(initialFriends);
  const [activeTab, setActiveTab] = useState<DashboardTab>("bills");
  const [dirFilter, setDirFilter] = useState<DirectionFilter>("ALL");
  const [bills, setBills] = useState<BillRecord[]>(initialBills);
  const [channels, setChannels] =
    useState<PaymentChannelRecord[]>(initialChannels);
  const [rules, setRules] =
    useState<RecurringRuleRecord[]>(initialRecurringRules);
  const [hideBalance, setHideBalance] = useState(false);

  // Rich Floating Alert Toast
  const [richToast, setRichToast] = useState<RichToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Delete Bill inline confirmation
  const [confirmDeleteBillId, setConfirmDeleteBillId] = useState<string | null>(
    null,
  );
  const [deletingBillId, setDeletingBillId] = useState<string | null>(null);

  // Overlays: PIN Lock, Friend QR, Payment Success Celebration
  const [pinModal, setPinModal] = useState<{
    open: boolean;
    mode: "setup" | "unlock";
    skippable: boolean;
    mandatory: boolean;
  }>({
    open: false,
    mode: "unlock",
    skippable: true,
    mandatory: false,
  });

  const [mounted, setMounted] = useState(false);
  const [noChannelAlertOpen, setNoChannelAlertOpen] = useState(false);
  const [cropperSrc, setCropperSrc] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const [friendQrState, setFriendQrState] = useState<{
    open: boolean;
    billId?: string | null;
    billTitle?: string | null;
  }>({
    open: false,
    billId: null,
    billTitle: null,
  });

  const [celebration, setCelebration] = useState<{
    open: boolean;
    amountSatang: number;
    billTitle: string;
    archivedToHistory: boolean;
    transRef?: string | null;
  }>({
    open: false,
    amountSatang: 0,
    billTitle: "",
    archivedToHistory: false,
    transRef: null,
  });

  // Profile Edit State (Tab 4)
  const [editName, setEditName] = useState(user.displayName);
  const [editPhone, setEditPhone] = useState(user.phone ?? "");
  const [editAvatarColor, setEditAvatarColor] = useState(
    user.avatarColor || "#2EA63A",
  );
  const [editDefaultBank, setEditDefaultBank] = useState<ThaiBankCode>(
    user.defaultPayerBankCode ?? "KBANK",
  );
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!initialUser) return;
    setUser(initialUser);
    setEditName(initialUser.displayName);
    setEditPhone(initialUser.phone ?? "");
    setEditAvatarColor(initialUser.avatarColor || "#2EA63A");
    setEditDefaultBank(initialUser.defaultPayerBankCode ?? "KBANK");
    syncLocale(initialUser.preferredLocale);
  }, [initialUser, syncLocale]);

  useEffect(() => {
    setFriends(initialFriends);
  }, [initialFriends]);

  // Mandatory PIN/Biometric Gate & 5-Min Idle / Session Lock
  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    if (params.has("welcomePin")) {
      params.delete("welcomePin");
      const qs = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${qs ? `?${qs}` : ""}`,
      );
    }

    const IDLE_LIMIT_MS = 5 * 60 * 1000;
    const sessionKey = `harnbill_unlocked_${user.id}`;
    const activeKey = "harnbill_last_active_at";

    const evaluateLockGate = () => {
      if (!user.pinEnabled && !user.biometricEnabled) {
        setPinModal({
          open: true,
          mode: "setup",
          skippable: false,
          mandatory: true,
        });
        return;
      }

      let isSessionUnlocked = false;
      let isIdleExpired = false;
      try {
        isSessionUnlocked = window.sessionStorage.getItem(sessionKey) === "1";
        const lastActive = Number(window.localStorage.getItem(activeKey) || "0");
        if (lastActive > 0 && Date.now() - lastActive > IDLE_LIMIT_MS) {
          isIdleExpired = true;
        }
      } catch {
        // ignore storage errors
      }

      if (!isSessionUnlocked || isIdleExpired) {
        setPinModal({
          open: true,
          mode: "unlock",
          skippable: false,
          mandatory: true,
        });
      }
    };

    evaluateLockGate();

    let lastTouch = 0;
    const markActive = () => {
      const now = Date.now();
      if (now - lastTouch < 15000) return;
      lastTouch = now;
      try {
        if (window.sessionStorage.getItem(sessionKey) === "1") {
          window.localStorage.setItem(activeKey, String(now));
        }
      } catch {
        // ignore
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        evaluateLockGate();
      }
    };

    window.addEventListener("pointerdown", markActive, { passive: true });
    window.addEventListener("keydown", markActive, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("pointerdown", markActive);
      window.removeEventListener("keydown", markActive);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [user.id, user.pinEnabled, user.biometricEnabled]);

  // Nudge Modal
  const [nudgeTarget, setNudgeTarget] = useState<{
    bill: BillRecord;
    share: BillShareRecord;
  } | null>(null);
  const [nudgeTone, setNudgeTone] = useState<NudgeTone>("polite");

  // Build combined Friend Roster (self + real friends + custom additions)
  const buildBaseRoster = (
    u: UserProfile,
    friendList: FriendRecord[],
  ): string[] => {
    const names: string[] = [u.displayName];
    for (const f of friendList) {
      if (!names.includes(f.displayName)) names.push(f.displayName);
    }
    return names;
  };

  // Tab 2: Create Bill
  const [selectedCategoryId, setSelectedCategoryId] =
    useState<BillCategoryId>("food");
  const [billTitle, setBillTitle] = useState("มื้อเย็นกับเพื่อน");
  const [billMode, setBillMode] = useState<SplitMode>("EQUAL");
  const [selectedChannelId, setSelectedChannelId] = useState(
    initialChannels.find((c) => c.isDefault)?.id ??
      initialChannels[0]?.id ??
      "",
  );
  const [totalBaht, setTotalBaht] = useState("1200");
  const [scPercent, setScPercent] = useState(10);
  const [vatPercent, setVatPercent] = useState(7);
  const [friendRoster, setFriendRoster] = useState<string[]>(() =>
    buildBaseRoster(initialUser ?? FALLBACK_USER, initialFriends),
  );
  const [selectedFriends, setSelectedFriends] = useState<string[]>(() =>
    buildBaseRoster(initialUser ?? FALLBACK_USER, initialFriends).slice(0, 4),
  );
  const [customFriendInput, setCustomFriendInput] = useState("");

  useEffect(() => {
    const base = buildBaseRoster(user, friends);
    setFriendRoster((prev) => {
      const merged = [...base];
      for (const extra of prev) {
        if (extra && !merged.includes(extra)) {
          merged.push(extra);
        }
      }
      return merged;
    });
    setSelectedFriends((prev) => {
      const valid = prev.filter((n) => base.includes(n) || prev.includes(n));
      if (!valid.includes(user.displayName)) {
        return [user.displayName, ...valid.slice(0, 3)];
      }
      return valid.length > 0 ? valid : base.slice(0, 3);
    });
  }, [user, friends]);

  const friendColorMap = useMemo(() => {
    const map = new Map<string, string>();
    map.set(user.displayName, user.avatarColor || "#2EA63A");
    for (const f of friends) {
      map.set(f.displayName, f.avatarColor || "#141615");
    }
    return map;
  }, [user.displayName, user.avatarColor, friends]);

  const [confirmDeleteRuleId, setConfirmDeleteRuleId] = useState<string | null>(
    null,
  );
  const [draftItems, setDraftItems] = useState<DraftItem[]>([
    { id: "d-1", name: "เมนูอาหารกลาง", priceBaht: "450", quantity: 1 },
  ]);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [creatingBill, setCreatingBill] = useState(false);

  // Tab 3: Issue This Month Modal
  const [issueRule, setIssueRule] = useState<RecurringRuleRecord | null>(null);
  const [issueAmountsBaht, setIssueAmountsBaht] = useState<
    Record<string, string>
  >({});
  const [issueOneTimeItems, setIssueOneTimeItems] = useState<OneTimeDraft[]>(
    [],
  );
  const [issuingRule, setIssuingRule] = useState(false);

  // Tab 3: Add/Edit Rule Builder Modal
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [builderTitle, setBuilderTitle] = useState("");
  const [builderServiceId, setBuilderServiceId] =
    useState<RecurringServiceId | null>(null);
  const [builderDay, setBuilderDay] = useState("1");
  const [builderChannelId, setBuilderChannelId] = useState(
    initialChannels.find((c) => c.isDefault)?.id ??
      initialChannels[0]?.id ??
      "",
  );
  const [builderSelectedFriends, setBuilderSelectedFriends] = useState<
    string[]
  >(() =>
    buildBaseRoster(initialUser ?? FALLBACK_USER, initialFriends).slice(0, 2),
  );
  const [builderFriendInput, setBuilderFriendInput] = useState("");
  const [builderItems, setBuilderItems] = useState<BuilderItemDraft[]>([
    {
      id: "bi-1",
      name: "ค่าบริการรายเดือน",
      pricingMode: "FIXED",
      amountBaht: "419",
      ratioId: "EQUAL",
    },
  ]);

  // Tab 4: Channels & My QR
  const [chLabel, setChLabel] = useState("");
  const [chTarget, setChTarget] = useState("");
  const [chPayeeName, setChPayeeName] = useState(user.displayName);
  const [chBankCode, setChBankCode] = useState<ChannelLogoCode>(
    user.defaultPayerBankCode ?? "KBANK",
  );

  // Notification Center State & Persistence
  const prevBillsRef = useRef<BillRecord[]>(initialBills);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [highlightedBillId, setHighlightedBillId] = useState<string | null>(
    null,
  );
  const [browserNotifPerm, setBrowserNotifPerm] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);

  useEffect(() => {
    prevBillsRef.current = bills;
  }, [bills]);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setBrowserNotifPerm(Notification.permission);
    }
  }, []);

  const notifEvents = useMemo<PaymentNotifEvent[]>(() => {
    const events: PaymentNotifEvent[] = [];
    for (const bill of bills) {
      const isOwner = getBillDirection(bill, user) === "OWED";
      if (isOwner) {
        for (const share of bill.shares) {
          if (share.userId === user.id) continue;
          if (share.status === "PAID") {
            events.push({
              id: `paid:${bill.id}:${share.id}:${share.paidAt ?? ""}`,
              billId: bill.id,
              billTitle: bill.title,
              kind: "PAID",
              actorName: share.participantName,
              amountSatang: share.amountSatang,
              bankName: share.slipVerification?.sendingBankName ?? null,
              transRef: share.slipVerification?.transRef ?? null,
              timestamp:
                share.paidAt ??
                share.slipVerification?.createdAt ??
                bill.updatedAt,
            });
          } else if (share.status === "PENDING_VERIFY") {
            events.push({
              id: `pending:${bill.id}:${share.id}:${share.slipVerification?.createdAt ?? ""}`,
              billId: bill.id,
              billTitle: bill.title,
              kind: "PENDING_VERIFY",
              actorName: share.participantName,
              amountSatang: share.amountSatang,
              bankName: share.slipVerification?.sendingBankName ?? null,
              transRef: share.slipVerification?.transRef ?? null,
              timestamp: share.slipVerification?.createdAt ?? bill.updatedAt,
            });
          }
        }
      } else {
        const myShare = findUserShareInBill(bill, user);
        if (myShare && myShare.status === "PAID") {
          events.push({
            id: `owing-paid:${bill.id}:${myShare.id}:${myShare.paidAt ?? ""}`,
            billId: bill.id,
            billTitle: bill.title,
            kind: "YOUR_SHARE_PAID",
            actorName: bill.payeeName,
            amountSatang: myShare.amountSatang,
            bankName: myShare.slipVerification?.sendingBankName ?? null,
            transRef: myShare.slipVerification?.transRef ?? null,
            timestamp: myShare.paidAt ?? bill.updatedAt,
          });
        }
      }
    }
    events.sort(
      (a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0),
    );
    return events.slice(0, 30);
  }, [bills, user]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const key = `harnbill_notif_read_${user.id}`;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) {
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        const oldIds = notifEvents
          .filter((ev) => (Date.parse(ev.timestamp) || 0) < cutoff)
          .map((ev) => ev.id);
        window.localStorage.setItem(key, JSON.stringify(oldIds));
        setReadNotifIds(oldIds);
      } else {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setReadNotifIds(parsed.filter((x) => typeof x === "string"));
        }
      }
    } catch {
      // ignore storage errors
    }
    // Only seed/hydrate on user.id change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const readNotifSet = useMemo(() => new Set(readNotifIds), [readNotifIds]);
  const unreadCount = useMemo(
    () => notifEvents.filter((ev) => !readNotifSet.has(ev.id)).length,
    [notifEvents, readNotifSet],
  );

  const persistReadIds = useCallback(
    (nextIds: string[]) => {
      const trimmed = nextIds.slice(-200);
      setReadNotifIds(trimmed);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            `harnbill_notif_read_${user.id}`,
            JSON.stringify(trimmed),
          );
        } catch {
          // ignore
        }
      }
    },
    [user.id],
  );

  const markNotifRead = useCallback(
    (id: string) => {
      if (readNotifSet.has(id)) return;
      persistReadIds([...readNotifIds, id]);
    },
    [persistReadIds, readNotifIds, readNotifSet],
  );

  const markAllNotifsRead = useCallback(() => {
    const merged = Array.from(
      new Set([...readNotifIds, ...notifEvents.map((ev) => ev.id)]),
    );
    persistReadIds(merged);
  }, [notifEvents, persistReadIds, readNotifIds]);

  const showToast = useCallback(
    (
      message: string,
      tone: "success" | "danger" = "success",
      copyUrl?: string,
    ) => {
      setRichToast({ message, tone, copyUrl });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(
        () => setRichToast(null),
        copyUrl ? 4500 : 2800,
      );
    },
    [],
  );

  const copyText = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(msg, "success");
    } catch {
      showToast(
        locale === "en" ? "Copy failed" : "คัดลอกไม่สำเร็จ",
        "danger",
      );
    }
  };

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:3000";

  // Active vs Settled Bills + Owed vs Owing KPIs
  const activeBills = useMemo(
    () => bills.filter((b) => b.status !== "SETTLED"),
    [bills],
  );

  const refreshBillsFromServer = useCallback(async () => {
    try {
      const res = await fetch("/api/bills", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data.bills)) return;
      const nextBills: BillRecord[] = data.bills;
      const prevMap = new Map(prevBillsRef.current.map((b) => [b.id, b]));

      for (const nb of nextBills) {
        const old = prevMap.get(nb.id);
        if (!old) continue;

        const isOwner = getBillDirection(nb, user) === "OWED";
        if (isOwner) {
          for (const ns of nb.shares) {
            if (ns.userId === user.id) continue;
            const os = old.shares.find((s) => s.id === ns.id);
            if (!os) continue;
            if (os.status !== "PAID" && ns.status === "PAID") {
              const msg = t("notif.paidToast", {
                name: ns.participantName,
                amount: formatThb(ns.amountSatang),
                title: nb.title,
              });
              showToast(msg, "success");
              if (
                typeof window !== "undefined" &&
                "Notification" in window &&
                Notification.permission === "granted"
              ) {
                try {
                  new Notification("HarnBill", { body: msg });
                } catch {
                  // ignore notification errors
                }
              }
            } else if (
              os.status === "UNPAID" &&
              ns.status === "PENDING_VERIFY"
            ) {
              showToast(
                t("notif.pendingToast", {
                  name: ns.participantName,
                  amount: formatThb(ns.amountSatang),
                  title: nb.title,
                }),
                "success",
              );
            }
          }
        } else {
          const ns = findUserShareInBill(nb, user);
          const os = findUserShareInBill(old, user);
          if (ns && os && os.status !== "PAID" && ns.status === "PAID") {
            showToast(
              t("notif.yourSharePaid", {
                amount: formatThb(ns.amountSatang),
                title: nb.title,
              }),
              "success",
            );
          }
        }

        if (nb.status === "SETTLED" && old.status !== "SETTLED") {
          showToast(t("toast.settledArchived", { title: nb.title }), "success");
        }
      }

      prevBillsRef.current = nextBills;
      setBills(nextBills);
    } catch {
      // ignore transient network errors during background sync
    }
  }, [showToast, t, user]);

  useEffect(() => {
    const hasUnsettled = bills.some((b) => b.status !== "SETTLED");

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshBillsFromServer();
      }
    };
    const handleFocus = () => {
      void refreshBillsFromServer();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    let intervalId: ReturnType<typeof setInterval> | null = null;
    if (hasUnsettled) {
      intervalId = setInterval(() => {
        if (!document.hidden) {
          void refreshBillsFromServer();
        }
      }, 10000);
    }

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      if (intervalId) clearInterval(intervalId);
    };
  }, [bills, refreshBillsFromServer]);

  const settledBills = useMemo(
    () => bills.filter((b) => b.status === "SETTLED"),
    [bills],
  );

  const visibleActiveBills = useMemo(() => {
    if (dirFilter === "ALL") return activeBills;
    return activeBills.filter((b) => getBillDirection(b, user) === dirFilter);
  }, [activeBills, dirFilter, user]);

  const stats = useMemo(() => {
    let owedToYouSatang = 0;
    let youOweSatang = 0;
    let totalCollectedSatang = 0;
    let pendingManualCount = 0;

    for (const bill of activeBills) {
      const dir = getBillDirection(bill, user);
      if (dir === "OWED") {
        for (const share of bill.shares) {
          if (share.status === "PAID") {
            totalCollectedSatang += share.amountSatang;
          } else if (share.userId !== user.id) {
            owedToYouSatang += share.amountSatang;
            if (share.status === "PENDING_VERIFY") {
              pendingManualCount += 1;
            }
          }
        }
      } else {
        const myShare = findUserShareInBill(bill, user);
        if (myShare && myShare.status !== "PAID") {
          youOweSatang += myShare.amountSatang;
        }
      }
    }

    for (const settled of settledBills) {
      if (getBillDirection(settled, user) === "OWED") {
        totalCollectedSatang += settled.grandTotalSatang;
      }
    }

    const totalAll = totalCollectedSatang + owedToYouSatang;
    const collectedPct =
      totalAll > 0 ? Math.round((totalCollectedSatang / totalAll) * 100) : 100;

    return {
      owedToYouSatang,
      youOweSatang,
      totalCollectedSatang,
      pendingManualCount,
      collectedPct,
    };
  }, [activeBills, settledBills, user]);

  const nudgeMessage = useMemo(() => {
    if (!nudgeTarget) return "";
    const { bill, share } = nudgeTarget;
    let masked = bill.promptPayTarget;
    try {
      masked = maskAccountDisplay(bill.promptPayTarget);
    } catch {
      // keep raw
    }
    return buildNudgeMessage({
      recipientName: share.participantName,
      billTitle: bill.title,
      amountSatang: share.amountSatang,
      payUrl: `${origin}/p/${share.shareToken}`,
      tone: nudgeTone,
      payeeName: bill.payeeName,
      promptPayMasked: masked,
    });
  }, [nudgeTarget, nudgeTone, origin]);

  // Live Issue-This-Month preview calculation
  const issuePreview = useMemo(() => {
    if (!issueRule) return null;
    const actualAmountsByItemId: Record<string, number> = {};
    for (const item of issueRule.items) {
      if (item.pricingMode === "VARIABLE") {
        const raw = issueAmountsBaht[item.id] ?? "0";
        const num = Number(raw);
        actualAmountsByItemId[item.id] =
          Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : 0;
      }
    }

    const oneTimeItems: RecurringOneTimeItemInput[] = issueOneTimeItems
      .filter((o) => o.name.trim() && Number(o.amountBaht) > 0)
      .map((o) => ({
        id: o.id,
        name: o.name.trim(),
        amountSatang: Math.round(Number(o.amountBaht) * 100),
        splitMode: "EQUAL",
      }));

    return calculateRecurringMonthlyBill({
      participants: issueRule.participants,
      items: issueRule.items,
      actualAmountsByItemId,
      oneTimeItems,
    });
  }, [issueRule, issueAmountsBaht, issueOneTimeItems]);

  const handleSetShareStatus = async (
    bill: BillRecord,
    share: BillShareRecord,
    status: "PAID" | "UNPAID",
  ) => {
    const res = await fetch(`/api/bills/${bill.id}/shares`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_status", shareId: share.id, status }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.bill) {
        const updatedBill: BillRecord = data.bill;
        setBills((prev) =>
          prev.map((b) => (b.id === bill.id ? updatedBill : b)),
        );
        if (status === "PAID") {
          setCelebration({
            open: true,
            amountSatang: share.amountSatang,
            billTitle: updatedBill.title,
            archivedToHistory: updatedBill.status === "SETTLED",
            transRef: share.slipVerification?.transRef ?? null,
          });
        } else {
          showToast(locale === "en" ? "Status reset" : "รีเซ็ตสถานะแล้ว");
        }
      }
    }
  };

  const handleDeleteBill = async (billId: string) => {
    setDeletingBillId(billId);
    try {
      const res = await fetch(`/api/bills/${encodeURIComponent(billId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setBills((prev) => prev.filter((b) => b.id !== billId));
        setConfirmDeleteBillId(null);
        showToast(t("toast.billDeleted"), "danger");
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(
          data.error ??
            (locale === "en" ? "Could not delete bill" : "ไม่สามารถลบบิลได้"),
          "danger",
        );
      }
    } finally {
      setDeletingBillId(null);
    }
  };

  const runReceiptOcr = async (opts: {
    demo?: boolean;
    imageBase64?: string;
    mimeType?: string;
  }) => {
    setOcrLoading(true);
    try {
      const res = await fetch("/api/ocr/receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      });
      const data = await res.json();
      if (data.ocr) {
        setBillMode("ITEMIZED");
        if (data.ocr.merchantName) setBillTitle(data.ocr.merchantName);
        setScPercent(Number(data.ocr.serviceChargePercent ?? 0));
        setVatPercent(Number(data.ocr.vatPercent ?? 0));
        setDraftItems(
          data.ocr.items.map(
            (
              item: { name: string; quantity: number; priceSatang: number },
              idx: number,
            ) => ({
              id: `ocr-${Date.now()}-${idx}`,
              name: item.name,
              quantity: item.quantity,
              priceBaht: (item.priceSatang / 100).toFixed(2),
            }),
          ),
        );
        showToast(
          locale === "en"
            ? "Receipt scanned with AI!"
            : "สแกนใบเสร็จด้วย AI เรียบร้อย!",
        );
      }
    } finally {
      setOcrLoading(false);
    }
  };

  const handleReceiptFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        void runReceiptOcr({
          imageBase64: reader.result,
          mimeType: file.type || "image/jpeg",
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const toggleFriend = (name: string) => {
    setSelectedFriends((prev) =>
      prev.includes(name)
        ? prev.length > 1
          ? prev.filter((f) => f !== name)
          : prev
        : [...prev, name],
    );
  };

  const addCustomFriend = () => {
    const trimmed = customFriendInput.trim();
    if (!trimmed) return;
    if (!friendRoster.includes(trimmed)) {
      setFriendRoster((prev) => [...prev, trimmed]);
    }
    if (!selectedFriends.includes(trimmed)) {
      setSelectedFriends((prev) => [...prev, trimmed]);
    }
    setCustomFriendInput("");
  };

  const removeFriendFromRoster = (name: string) => {
    if (friendRoster.length <= 1) return;
    const nextRoster = friendRoster.filter((f) => f !== name);
    setFriendRoster(nextRoster);
    setSelectedFriends((prev) => {
      const nextSelected = prev.filter((f) => f !== name);
      return nextSelected.length > 0 ? nextSelected : [nextRoster[0]!];
    });
    setBuilderSelectedFriends((prev) => {
      const nextSelected = prev.filter((f) => f !== name);
      return nextSelected.length > 0 ? nextSelected : [nextRoster[0]!];
    });
  };

  const resolveItemAssigneeNames = (
    item: DraftItem,
    friendsList: string[],
  ): string[] => {
    if (item.assigneeNames === undefined) return friendsList;
    const valid = item.assigneeNames.filter((n) => friendsList.includes(n));
    return valid.length > 0 ? valid : friendsList;
  };

  const toggleItemAssignee = (itemId: string, friendName: string) => {
    setDraftItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const valid =
          item.assigneeNames === undefined
            ? []
            : item.assigneeNames.filter((n) => selectedFriends.includes(n));
        if (valid.length === 0) {
          return {
            ...item,
            assigneeNames: [friendName],
          };
        }
        let next: string[];
        if (valid.includes(friendName)) {
          if (valid.length <= 1) return item;
          next = valid.filter((n) => n !== friendName);
        } else {
          next = [...valid, friendName];
        }
        return {
          ...item,
          assigneeNames: next,
        };
      }),
    );
  };

  const setItemEveryone = (itemId: string) => {
    setDraftItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, assigneeNames: undefined } : item,
      ),
    );
  };

  const stepItemQuantity = (itemId: string, delta: number) => {
    setDraftItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const nextQty = Math.max(1, (Math.trunc(item.quantity) || 1) + delta);
        return { ...item, quantity: nextQty };
      }),
    );
  };

  const itemizedPreview = useMemo(() => {
    if (billMode !== "ITEMIZED" || selectedFriends.length === 0) return null;
    const previewParticipants = selectedFriends.map((name, idx) => ({
      id: `preview-${idx + 1}`,
      name,
    }));
    const nameToId = new Map(previewParticipants.map((p) => [p.name, p.id]));
    const items = draftItems.map((item) => {
      const assignedIds = resolveItemAssigneeNames(item, selectedFriends)
        .map((n) => nameToId.get(n))
        .filter((id): id is string => Boolean(id));
      const unitSatang = Math.max(
        0,
        Math.round((Number(item.priceBaht) || 0) * 100),
      );
      return {
        id: item.id,
        name: item.name || "รายการอาหาร",
        quantity: Math.max(1, Math.trunc(item.quantity) || 1),
        priceSatang: unitSatang,
        assigneeIds:
          assignedIds.length > 0
            ? assignedIds
            : previewParticipants.map((p) => p.id),
      };
    });
    try {
      return calculateSplit({
        mode: "ITEMIZED",
        participants: previewParticipants,
        items,
        serviceChargePercent: scPercent,
        vatPercent,
      });
    } catch {
      return null;
    }
  }, [billMode, selectedFriends, draftItems, scPercent, vatPercent]);

  const findFriendUserIdByName = (name: string): string | undefined => {
    if (name.trim() === user.displayName.trim()) return user.id;
    const matched = friends.find(
      (f) => f.displayName.trim().toLowerCase() === name.trim().toLowerCase(),
    );
    return matched?.userId;
  };

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billTitle.trim() || selectedFriends.length === 0) {
      showToast(
        locale === "en"
          ? "Please enter a bill title and pick at least 1 friend"
          : "กรุณากรอกชื่อบิลและเลือกเพื่อนอย่างน้อย 1 คน",
        "danger",
      );
      return;
    }
    const channel =
      channels.find((c) => c.id === selectedChannelId) ?? channels[0];
    if (!channel) {
      setNoChannelAlertOpen(true);
      return;
    }

    const participants = selectedFriends.map((name, idx) => ({
      id: `p-${idx + 1}`,
      name,
      userId: findFriendUserIdByName(name),
    }));

    setCreatingBill(true);
    try {
      const payload: Record<string, unknown> = {
        title: billTitle.trim(),
        mode: billMode,
        paymentChannelId: channel.id,
        promptPayTarget: channel.target,
        payeeName: channel.payeeName,
        bankCode: channel.bankCode,
        bankAccountNo: channel.bankAccountNo,
        participants,
      };

      if (billMode === "EQUAL") {
        payload.totalSatang = bahtToSatang(totalBaht || "0");
      } else if (billMode === "ITEMIZED") {
        const nameToId = new Map(participants.map((p) => [p.name, p.id]));
        payload.serviceChargePercent = scPercent;
        payload.vatPercent = vatPercent;
        payload.items = draftItems.map((item) => {
          const assignedIds = resolveItemAssigneeNames(item, selectedFriends)
            .map((n) => nameToId.get(n))
            .filter((id): id is string => Boolean(id));
          return {
            id: item.id,
            name: item.name || "รายการอาหาร",
            quantity: Math.max(1, Math.trunc(item.quantity) || 1),
            priceSatang: bahtToSatang(item.priceBaht || "0"),
            assigneeIds:
              assignedIds.length > 0
                ? assignedIds
                : participants.map((p) => p.id),
          };
        });
      } else {
        const each = Math.round(
          bahtToSatang(totalBaht || "0") / participants.length,
        );
        payload.participants = participants.map((p) => ({
          ...p,
          customAmountSatang: each,
        }));
      }

      const res = await fetch("/api/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.bill) {
        const created: BillRecord = data.bill;
        setBills((prev) => [created, ...prev]);
        setDirFilter("ALL");
        setActiveTab("bills");
        showToast(
          t("toast.billCreated", { title: created.title }),
          "success",
          `${origin}/p/${created.groupToken}`,
        );
      } else {
        showToast(
          data.error ??
            (locale === "en" ? "Failed to create bill" : "สร้างบิลไม่สำเร็จ"),
          "danger",
        );
      }
    } finally {
      setCreatingBill(false);
    }
  };

  // Recurring: Open Issue Modal
  const openIssueModal = (rule: RecurringRuleRecord) => {
    setIssueRule(rule);
    const initialAmts: Record<string, string> = {};
    for (const item of rule.items) {
      if (item.pricingMode === "VARIABLE") {
        const refSatang = item.lastAmountSatang ?? 0;
        initialAmts[item.id] = refSatang > 0 ? String(refSatang / 100) : "";
      }
    }
    setIssueAmountsBaht(initialAmts);
    setIssueOneTimeItems([]);
  };

  const handleConfirmIssueRule = async () => {
    if (!issueRule) return;
    setIssuingRule(true);
    try {
      const itemAmounts: Record<string, number> = {};
      for (const item of issueRule.items) {
        if (item.pricingMode === "VARIABLE") {
          const val = Number(issueAmountsBaht[item.id] ?? "0");
          itemAmounts[item.id] =
            Number.isFinite(val) && val >= 0 ? Math.round(val * 100) : 0;
        }
      }
      const oneTimeItems = issueOneTimeItems
        .filter((o) => o.name.trim() && Number(o.amountBaht) > 0)
        .map((o) => ({
          id: o.id,
          name: o.name.trim(),
          amountSatang: Math.round(Number(o.amountBaht) * 100),
          splitMode: "EQUAL" as const,
        }));

      const res = await fetch("/api/recurring", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: issueRule.id,
          action: "trigger",
          itemAmounts,
          oneTimeItems,
        }),
      });
      const data = await res.json();
      if (res.ok && data.bill) {
        const created: BillRecord = data.bill;
        setBills((prev) => [created, ...prev]);
        const rulesRes = await fetch("/api/recurring");
        if (rulesRes.ok) {
          const rulesData = await rulesRes.json();
          if (rulesData.rules) setRules(rulesData.rules);
        }
        setIssueRule(null);
        setActiveTab("bills");
        showToast(
          t("toast.billCreated", { title: created.title }),
          "success",
          `${origin}/p/${created.groupToken}`,
        );
      }
    } finally {
      setIssuingRule(false);
    }
  };

  // Recurring: Open Builder Modal
  const openBuilderForService = (serviceId: RecurringServiceId | null) => {
    const svc = serviceId
      ? RECURRING_SERVICES.find((s) => s.id === serviceId)
      : null;
    setEditingRuleId(null);
    setBuilderServiceId(serviceId);
    setBuilderTitle(svc ? svc.defaultTitleTh : "บิลประจำเดือนใหม่");
    setBuilderDay(String(svc?.defaultDayOfMonth ?? 1));
    setBuilderSelectedFriends(friendRoster.slice(0, 2));
    setBuilderFriendInput("");
    setBuilderItems([
      {
        id: `bi-${Date.now()}`,
        name: svc ? svc.labelTh : "ค่าบริการ",
        pricingMode: svc?.defaultRuleType ?? "FIXED",
        amountBaht:
          svc && svc.suggestedAmountBaht > 0
            ? String(svc.suggestedAmountBaht)
            : "500",
        ratioId: "EQUAL",
      },
    ]);
    setBuilderOpen(true);
  };

  const openBuilderForEdit = (rule: RecurringRuleRecord) => {
    setEditingRuleId(rule.id);
    setBuilderServiceId(rule.serviceId ?? null);
    setBuilderTitle(rule.title);
    setBuilderDay(String(rule.dayOfMonth));
    setBuilderChannelId(rule.paymentChannelId);
    const ruleNames = rule.participants.map((p) => p.name);
    const missingFromRoster = ruleNames.filter(
      (n) => !friendRoster.includes(n),
    );
    if (missingFromRoster.length > 0) {
      setFriendRoster((prev) => [...prev, ...missingFromRoster]);
    }
    setBuilderSelectedFriends(
      ruleNames.length > 0 ? ruleNames : [user.displayName],
    );
    setBuilderFriendInput("");
    setBuilderItems(
      rule.items.map((item) => {
        let ratioId: "EQUAL" | "60_40" | "70_30" = "EQUAL";
        if (item.splitMode === "PERCENTAGE" && item.splitWeights) {
          const vals = Object.values(item.splitWeights);
          if (vals.includes(60)) ratioId = "60_40";
          else if (vals.includes(70)) ratioId = "70_30";
        }
        const satang =
          item.pricingMode === "FIXED"
            ? (item.fixedAmountSatang ?? 0)
            : (item.lastAmountSatang ?? 0);
        return {
          id: item.id,
          name: item.name,
          pricingMode: item.pricingMode,
          amountBaht: satang > 0 ? String(satang / 100) : "0",
          ratioId,
        };
      }),
    );
    setBuilderOpen(true);
  };

  const toggleBuilderFriend = (name: string) => {
    setBuilderSelectedFriends((prev) =>
      prev.includes(name)
        ? prev.length > 1
          ? prev.filter((f) => f !== name)
          : prev
        : [...prev, name],
    );
  };

  const addBuilderFriend = () => {
    const trimmed = builderFriendInput.trim();
    if (!trimmed) return;
    if (!friendRoster.includes(trimmed)) {
      setFriendRoster((prev) => [...prev, trimmed]);
    }
    if (!builderSelectedFriends.includes(trimmed)) {
      setBuilderSelectedFriends((prev) => [...prev, trimmed]);
    }
    setBuilderFriendInput("");
  };

  const handleSaveBuilder = async (e: React.FormEvent) => {
    e.preventDefault();
    const names = builderSelectedFriends;
    if (
      !builderTitle.trim() ||
      names.length === 0 ||
      builderItems.length === 0
    ) {
      showToast(
        locale === "en"
          ? "Please complete all fields"
          : "กรุณากรอกข้อมูลให้ครบ",
        "danger",
      );
      return;
    }

    const participants = names.map((name, idx) => ({
      id: `p-${idx + 1}`,
      name,
    }));

    const items: RecurringRuleItemInput[] = builderItems.map((bi) => {
      const satang = bahtToSatang(bi.amountBaht || "0");
      const preset = SPLIT_RATIO_PRESETS.find((p) => p.id === bi.ratioId);
      let splitWeights: Record<string, number> | undefined;
      if (
        preset &&
        preset.splitMode === "PERCENTAGE" &&
        participants.length >= 2
      ) {
        splitWeights = {};
        participants.forEach((p, idx) => {
          splitWeights![p.id] =
            idx === 0 ? preset.weights[0] : preset.weights[1];
        });
      }
      return {
        id: bi.id,
        name: bi.name.trim() || "รายการ",
        pricingMode: bi.pricingMode,
        fixedAmountSatang: bi.pricingMode === "FIXED" ? satang : undefined,
        lastAmountSatang: bi.pricingMode === "VARIABLE" ? satang : undefined,
        splitMode: preset?.splitMode ?? "EQUAL",
        splitWeights,
      };
    });

    const hasVariable = items.some((i) => i.pricingMode === "VARIABLE");
    const totalSatang = items.reduce(
      (s, i) => s + (i.fixedAmountSatang ?? i.lastAmountSatang ?? 0),
      0,
    );

    if (editingRuleId) {
      const res = await fetch("/api/recurring", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingRuleId,
          action: "update",
          title: builderTitle.trim(),
          serviceId: builderServiceId,
          dayOfMonth: Number(builderDay || 1),
          paymentChannelId: builderChannelId,
          participants,
          items,
          amountSatang: totalSatang,
        }),
      });
      const data = await res.json();
      if (res.ok && data.rule) {
        setRules((prev) =>
          prev.map((r) => (r.id === editingRuleId ? data.rule : r)),
        );
        setBuilderOpen(false);
        showToast(locale === "en" ? "Saved recurring rule" : "บันทึกการแก้ไขแล้ว");
      }
    } else {
      const res = await fetch("/api/recurring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: builderTitle.trim(),
          serviceId: builderServiceId,
          ruleType: hasVariable ? "VARIABLE" : "FIXED",
          dayOfMonth: Number(builderDay || 1),
          amountSatang: totalSatang,
          paymentChannelId: builderChannelId,
          participants,
          items,
        }),
      });
      const data = await res.json();
      if (res.ok && data.rule) {
        setRules((prev) => [data.rule, ...prev]);
        setBuilderOpen(false);
        showToast(
          locale === "en" ? "Recurring rule created!" : "เพิ่มบิลรายเดือนแล้ว!",
        );
      }
    }
  };

  const handleDeleteRule = async (id: string) => {
    const res = await fetch(`/api/recurring?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setRules((prev) => prev.filter((r) => r.id !== id));
      setBuilderOpen(false);
      showToast(
        locale === "en" ? "Recurring rule deleted" : "ลบบิลรายเดือนแล้ว",
        "danger",
      );
    }
  };

  // Tab 4 Actions: Profile, Security, Friends, Logout, Demo Switch, Channels
  const handleAvatarFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCropperSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSaveCroppedAvatar = async (dataUrl: string) => {
    setCropperSrc(null);
    setUploadingAvatar(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: dataUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.user) {
        setUser(data.user);
        showToast(t("toast.profileSaved"), "success");
      } else {
        showToast(
          data.error ??
            (locale === "en"
              ? "Failed to save profile photo"
              : "บันทึกรูปโปรไฟล์ไม่สำเร็จ"),
          "danger",
        );
      }
    } catch {
      showToast(
        locale === "en"
          ? "Failed to save profile photo"
          : "บันทึกรูปโปรไฟล์ไม่สำเร็จ",
        "danger",
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.user) {
        setUser(data.user);
        showToast(t("toast.profileSaved"), "success");
      } else {
        showToast(
          data.error ??
            (locale === "en"
              ? "Failed to remove profile photo"
              : "ลบรูปโปรไฟล์ไม่สำเร็จ"),
          "danger",
        );
      }
    } catch {
      showToast(
        locale === "en"
          ? "Failed to remove profile photo"
          : "ลบรูปโปรไฟล์ไม่สำเร็จ",
        "danger",
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleTabSelect = (nextTab: DashboardTab) => {
    setActiveTab(nextTab);
    if (nextTab === "create" && channels.length === 0) {
      setNoChannelAlertOpen(true);
    }
  };

  const handleGoToAddChannel = () => {
    setNoChannelAlertOpen(false);
    setActiveTab("channels");
    setTimeout(() => {
      document
        .getElementById("add-channel-section")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: editName.trim() || user.displayName,
          phone: editPhone.trim() || undefined,
          avatarColor: editAvatarColor,
          defaultPayerBankCode: editDefaultBank,
          preferredLocale: locale,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.user) {
        setUser(data.user);
        showToast(t("toast.profileSaved"), "success");
      } else {
        setUser((prev) => ({
          ...prev,
          displayName: editName.trim() || prev.displayName,
          phone: editPhone.trim() || undefined,
          avatarColor: editAvatarColor,
          defaultPayerBankCode: editDefaultBank,
        }));
        showToast(t("toast.profileSaved"), "success");
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleBiometric = async () => {
    const nextVal = !user.biometricEnabled;
    if (nextVal) {
      await registerWebAuthnPlatformCredential(user);
    }
    const res = await fetch("/api/auth/pin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggleBiometric",
        biometricEnabled: nextVal,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.user) {
      setUser(data.user);
    } else {
      setUser((prev) => ({ ...prev, biometricEnabled: nextVal }));
    }
    showToast(
      nextVal
        ? locale === "en"
          ? "Biometrics enabled"
          : "เปิดใช้สแกนหน้า/ลายนิ้วมือแล้ว"
        : locale === "en"
          ? "Biometrics disabled"
          : "ปิดการสแกนหน้า/ลายนิ้วมือแล้ว",
    );
  };

  const handleRemoveFriend = async (friend: FriendRecord) => {
    const res = await fetch(
      `/api/friends?friendUserId=${encodeURIComponent(friend.userId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.friends)) {
        setFriends(data.friends);
      } else {
        setFriends((prev) => prev.filter((f) => f.userId !== friend.userId));
      }
      showToast(
        locale === "en"
          ? `Removed ${friend.displayName}`
          : `ลบ "${friend.displayName}" ออกจากเพื่อนแล้ว`,
        "danger",
      );
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/login";
  };

  // Tab 4: My QR Import (0-typing)
  const handleMyQrImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let decoded: string | null = null;
        for (const maxDim of [1200, 600]) {
          const canvas = document.createElement("canvas");
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) continue;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: "attemptBoth",
          });
          if (code?.data) {
            decoded = code.data;
            break;
          }
        }

        if (decoded) {
          const parsed = parsePromptPayPayload(decoded);
          if (parsed.valid && parsed.target) {
            setChTarget(parsed.target);
            setChBankCode("PROMPTPAY");
            if (!chLabel.trim()) {
              setChLabel("PromptPay (My QR)");
            }
            if (!chPayeeName.trim() && parsed.payeeName) {
              setChPayeeName(parsed.payeeName);
            }
            showToast(
              locale === "en"
                ? "PromptPay number extracted from My QR!"
                : "ดึงเบอร์ PromptPay จาก My QR สำเร็จ!",
            );
            return;
          }

          const digits = decoded.match(/0066\d{9}/)?.[0];
          if (digits) {
            setChTarget(`0${digits.slice(4)}`);
            setChBankCode("PROMPTPAY");
            if (!chLabel.trim()) {
              setChLabel("PromptPay (My QR)");
            }
            showToast(
              locale === "en"
                ? "PromptPay number extracted from My QR!"
                : "ดึงเบอร์ PromptPay จาก My QR สำเร็จ!",
            );
            return;
          }
        }
        showToast(
          locale === "en"
            ? "No PromptPay number found in image"
            : "ไม่พบข้อมูล PromptPay ในรูป กรุณากรอกเบอร์ด้านล่าง",
          "danger",
        );
      };
      img.src = typeof reader.result === "string" ? reader.result : "";
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/channels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label:
          chLabel.trim() ||
          (chBankCode === "PROMPTPAY"
            ? "PromptPay"
            : isValidPromptPayTarget(chTarget)
              ? `PromptPay ${chBankCode}`
              : locale === "en"
                ? `${chBankCode} Account`
                : `บัญชี ${chBankCode}`),
        target: chTarget,
        payeeName: chPayeeName.trim() || user.displayName,
        bankCode: chBankCode,
        isDefault: channels.length === 0,
      }),
    });
    const data = await res.json();
    if (res.ok && data.channel) {
      setChannels((prev) => [...prev, data.channel]);
      setChLabel("");
      setChTarget("");
      showToast(
        locale === "en"
          ? "Receive account saved!"
          : "เพิ่มช่องทางรับเงินแล้ว!",
      );
    } else {
      showToast(
        data.error ??
          (locale === "en" ? "Failed to add account" : "เพิ่มช่องทางไม่สำเร็จ"),
        "danger",
      );
    }
  };

  const handleDeleteChannel = async (id: string) => {
    const res = await fetch(`/api/channels?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setChannels((prev) => prev.filter((c) => c.id !== id));
      showToast(
        locale === "en" ? "Account removed" : "ลบช่องทางรับเงินแล้ว",
        "danger",
      );
    } else {
      showToast(
        locale === "en"
          ? "At least 1 receive account is required"
          : "ต้องมีช่องทางรับเงินอย่างน้อย 1 บัญชี",
        "danger",
      );
    }
  };

  return (
    <TinoAppFrame>
      {/* Rich Floating Alert Toast (Create / Delete / Info) */}
      {mounted &&
        richToast &&
        createPortal(
          <div
            role="status"
            className={`fixed left-1/2 z-[10050] tino-toast-safe-top -translate-x-1/2 flex w-[min(92vw,420px)] items-center gap-2.5 rounded-2xl border bg-[#141615]/95 px-4 py-3 text-xs font-extrabold text-white shadow-[0_14px_38px_rgba(0,0,0,0.45)] backdrop-blur-md transition-all ${
              richToast.tone === "danger"
                ? "border-rose-500/40"
                : "border-[#6CE052]/40"
            }`}
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black text-white ${
                richToast.tone === "danger" ? "bg-rose-500" : "tino-green-grad"
              }`}
            >
              {richToast.tone === "danger" ? (
                <Trash2 size={12} />
              ) : (
                <Check size={13} strokeWidth={3} />
              )}
            </span>
            <span className="flex-1 line-clamp-2 leading-snug">
              {richToast.message}
            </span>
            {richToast.copyUrl && (
              <button
                type="button"
                onClick={() =>
                  void copyText(richToast.copyUrl!, t("toast.groupCopied"))
                }
                className="shrink-0 rounded-full bg-[#6CE052] px-2.5 py-1 text-[11px] font-black text-[#141615]"
              >
                {t("toast.copyLinkBtn")}
              </button>
            )}
            <button
              type="button"
              onClick={() => setRichToast(null)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-full p-1 text-white/60 transition hover:bg-white/10 hover:text-white"
            >
              <X size={14} />
            </button>
          </div>,
          document.body,
        )}

      {/* Overlays */}
      <PinLockOverlay
        open={pinModal.open}
        mode={pinModal.mode}
        currentUser={user}
        biometricEnabled={user.biometricEnabled}
        skippable={pinModal.skippable}
        mandatory={pinModal.mandatory}
        onClose={() => setPinModal((prev) => ({ ...prev, open: false }))}
        onSuccess={(completedMode, updatedUser, usedBiometric) => {
          try {
            window.sessionStorage.setItem(`harnbill_unlocked_${user.id}`, "1");
            window.localStorage.setItem(
              "harnbill_last_active_at",
              String(Date.now()),
            );
          } catch {
            // ignore
          }
          if (updatedUser) {
            setUser(updatedUser);
          } else if (completedMode === "setup") {
            setUser((prev) => ({
              ...prev,
              pinEnabled: usedBiometric ? prev.pinEnabled : true,
              biometricEnabled: usedBiometric ? true : prev.biometricEnabled,
            }));
          }
          showToast(
            usedBiometric
              ? t("pin.bioVerified")
              : completedMode === "setup"
                ? t("pin.saved")
                : t("pin.unlocked"),
          );
        }}
      />

      <AvatarCropperModal
        open={Boolean(cropperSrc)}
        imageSrc={cropperSrc}
        onCancel={() => setCropperSrc(null)}
        onSave={(dataUrl) => void handleSaveCroppedAvatar(dataUrl)}
      />

      {mounted &&
        noChannelAlertOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-[#141615]/75 p-4 backdrop-blur-xs"
          >
            <div className="w-full max-w-[350px] rounded-[30px] bg-white p-6 text-center shadow-2xl">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
                <Wallet size={26} />
              </div>
              <h3 className="mt-3.5 text-base font-black text-[#141615]">
                {locale === "en"
                  ? "No Receive Account Yet"
                  : "ยังไม่มีบัญชีรับเงิน"}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5A625B]">
                {locale === "en"
                  ? "Add your PromptPay number or bank account first so friends can pay their share."
                  : "กรุณาเพิ่มบัญชีพร้อมเพย์สำหรับรับเงินก่อน เพื่อสร้าง QR ให้เพื่อนโอนเข้าบัญชีของคุณ"}
              </p>
              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={handleGoToAddChannel}
                  className="tino-green-btn w-full rounded-full py-3 text-xs font-extrabold text-white"
                >
                  {locale === "en"
                    ? "Add Receive Account →"
                    : "ไปเพิ่มบัญชีรับเงิน →"}
                </button>
                <button
                  type="button"
                  onClick={() => setNoChannelAlertOpen(false)}
                  className="w-full rounded-full bg-[#F2F4F2] py-2.5 text-xs font-bold text-[#5A625B]"
                >
                  {locale === "en" ? "Later" : "ภายหลัง"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      <FriendQrModal
        open={friendQrState.open}
        currentUser={user}
        billId={friendQrState.billId}
        billTitle={friendQrState.billTitle}
        onClose={() =>
          setFriendQrState({ open: false, billId: null, billTitle: null })
        }
        onFriendAdded={(friend, allFriends) => {
          if (Array.isArray(allFriends)) {
            setFriends(allFriends);
          } else {
            setFriends((prev) =>
              prev.some((x) => x.userId === friend.userId)
                ? prev
                : [...prev, friend],
            );
          }
          setFriendRoster((prev) =>
            prev.includes(friend.displayName)
              ? prev
              : [...prev, friend.displayName],
          );
          setSelectedFriends((prev) =>
            prev.includes(friend.displayName)
              ? prev
              : [...prev, friend.displayName],
          );
        }}
        onToast={(msg, tone) => showToast(msg, tone)}
      />

      <PaymentSuccessOverlay
        open={celebration.open}
        amountSatang={celebration.amountSatang}
        billTitle={celebration.billTitle}
        archivedToHistory={celebration.archivedToHistory}
        transRef={celebration.transRef}
        onClose={() => setCelebration((prev) => ({ ...prev, open: false }))}
      />

      {/* ============================================================ */}
      {/* TAB 1: HOME DASHBOARD (ACTIVE UNSETTLED BILLS ONLY) */}
      {/* ============================================================ */}
      {activeTab === "bills" && (
        <div className="flex-1">
          {/* Full-bleed Dark Charcoal Hero */}
          <div className="relative w-full overflow-hidden bg-[#141615] px-4 pb-11 tino-hero-safe-top text-white">
            <div
              className="pointer-events-none absolute -right-8 -top-6 h-40 w-40 rounded-full opacity-35 blur-2xl"
              style={{
                background:
                  "radial-gradient(circle, #6CE052 0%, transparent 70%)",
              }}
            />

            <div className="relative z-10 mx-auto w-full max-w-5xl">
              {/* Top Bar: Avatar -> Tab 4 + QR + Lock + Eye */}
              <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("channels")}
                className="group flex min-w-0 items-center gap-2.5 rounded-full pr-2 text-left transition hover:bg-white/10"
              >
                <div
                  style={{ backgroundColor: user.avatarColor || "#2EA63A" }}
                  className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-black text-white ring-2 ring-white/25"
                >
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.displayName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    getAvatarInitial(user.displayName)
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                    <span className="truncate">
                      {locale === "en"
                        ? `Hi, ${user.displayName}`
                        : `สวัสดี, ${user.displayName}`}
                    </span>
                    <span className="shrink-0 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-bold uppercase">
                      {user.authProvider}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-white/55">
                    {t("home.tapProfile")}
                  </div>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setNotifDrawerOpen(true)}
                  title={t("notif.title")}
                  aria-label={t("notif.title")}
                  className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
                >
                  <Bell size={16} />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#6CE052] px-1 text-[9px] font-black text-[#141615] ring-2 ring-[#141615]">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFriendQrState({
                      open: true,
                      billId: null,
                      billTitle: null,
                    })
                  }
                  title={t("fqr.title")}
                  aria-label={t("fqr.title")}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-[#6CE052] transition hover:bg-white/20"
                >
                  <QrCode size={16} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPinModal({
                      open: true,
                      mode: user.pinEnabled ? "unlock" : "setup",
                      skippable: !user.pinEnabled,
                      mandatory: false,
                    })
                  }
                  title={t("prof.pinLock")}
                  aria-label={t("prof.pinLock")}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
                >
                  <Lock size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setHideBalance((v) => !v)}
                  aria-label="Toggle balance visibility"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/80 transition hover:bg-white/20"
                >
                  {hideBalance ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {/* 2 Hero KPI Boxes: Owed to You vs You Owe */}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/8 p-3">
                <div className="text-xs text-white/60">{t("home.kpiOwed")}</div>
                {hideBalance ? (
                  <div className="mt-1 text-xl font-black text-[#6CE052]">
                    ฿••••
                  </div>
                ) : (
                  <SplitAmountText
                    satang={stats.owedToYouSatang}
                    className="mt-1 block text-xl font-black text-[#6CE052]"
                  />
                )}
              </div>

              <div className="rounded-2xl bg-white/8 p-3">
                <div className="text-xs text-white/60">
                  {t("home.kpiOwing")}
                </div>
                {hideBalance ? (
                  <div className="mt-1 text-xl font-black text-[#F5D227]">
                    ฿••••
                  </div>
                ) : (
                  <SplitAmountText
                    satang={stats.youOweSatang}
                    className="mt-1 block text-xl font-black text-[#F5D227]"
                  />
                )}
              </div>
            </div>
            </div>
          </div>

          {/* Overlapping Main Feed */}
          <div className="relative z-10 -mt-5 mx-auto w-full max-w-5xl space-y-3 px-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))]">
            {/* Collection Dynamics Green Card */}
            <div className="tino-green-grad rounded-[24px] p-3.5 text-[#141615] shadow-md">
              <div className="flex items-center justify-between text-xs font-extrabold">
                <span>{t("home.progressTitle")}</span>
                <span>{stats.collectedPct}%</span>
              </div>
              <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-black/15">
                <div
                  className="tino-bar-hatch h-full rounded-full bg-white transition-all"
                  style={{ width: `${Math.max(8, stats.collectedPct)}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] font-bold text-[#141615]/80">
                <span>
                  {t("home.collected", {
                    amount: formatThb(stats.totalCollectedSatang),
                  })}
                </span>
                <span>
                  {t("home.outstanding", {
                    amount: formatThb(stats.owedToYouSatang),
                  })}
                </span>
              </div>
            </div>

            {/* Quick Create + Invite Buttons */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleTabSelect("create")}
                className="tino-green-btn flex-1 rounded-full py-2.5 text-xs font-extrabold text-white transition active:scale-[0.98]"
              >
                {t("home.newBillCta")}
              </button>
              <button
                type="button"
                onClick={() =>
                  setFriendQrState({
                    open: true,
                    billId: null,
                    billTitle: null,
                  })
                }
                className="rounded-full bg-[#181A18] px-4 py-2.5 text-xs font-extrabold text-[#6CE052]"
              >
                {t("home.inviteCta")}
              </button>
            </div>

            {/* 3-Segment Role Filter Pills: ทั้งหมด | รอรับเงิน | ต้องโอน */}
            <div className="grid grid-cols-3 rounded-full border border-[#E5E8E5] bg-white p-1 text-xs font-bold shadow-2xs">
              {(
                [
                  { id: "ALL", label: t("home.dirAll") },
                  { id: "OWED", label: t("home.dirOwed") },
                  { id: "OWING", label: t("home.dirOwing") },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setDirFilter(pill.id)}
                  className={`rounded-full py-1.5 transition ${
                    dirFilter === pill.id
                      ? "bg-[#181A18] text-[#6CE052]"
                      : "text-[#5A625B] hover:text-[#141615]"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* Active Unsettled Bills List */}
            {visibleActiveBills.length === 0 ? (
              <div className="rounded-[24px] border border-[#E5E8E5] bg-white p-6 text-center shadow-xs">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EAF9E6] text-xl font-black text-[#2EA63A]">
                  <Check size={24} strokeWidth={3} />
                </div>
                <div className="mt-2.5 text-sm font-extrabold text-[#141615]">
                  {t("home.emptyTitle")}
                </div>
                <div className="mt-1 text-xs text-[#6B7280]">
                  {t("home.emptySub")}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
                {visibleActiveBills.map((bill) => {
                  const direction = getBillDirection(bill, user);
                  const isOwner = direction === "OWED";
                  const paidCount = bill.shares.filter(
                    (s) => s.status === "PAID",
                  ).length;
                  const myShare = findUserShareInBill(bill, user);
                  const isConfirmingDelete = confirmDeleteBillId === bill.id;

                  return (
                    <section
                      key={bill.id}
                      data-bill-id={bill.id}
                      className={`rounded-[26px] border bg-white p-4 shadow-xs transition-all ${
                        highlightedBillId === bill.id
                          ? "border-[#2EA63A] ring-2 ring-[#6CE052]"
                          : "border-[#E5E8E5]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <BankLogo code={bill.bankCode} size={36} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                  isOwner
                                    ? "bg-[#EAF9E6] text-[#228B2E]"
                                    : "bg-[#FEF7D6] text-[#8A6200]"
                                }`}
                              >
                                {isOwner
                                  ? t("home.ownerBadge")
                                  : t("home.owingBadge", {
                                      name: bill.payeeName,
                                    })}
                              </span>
                              {bill.isRecurring && (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  {t("home.monthlyBadge")}
                                </span>
                              )}
                            </div>
                            <h2 className="mt-1 truncate text-sm font-extrabold text-[#141615]">
                              {bill.title}
                            </h2>
                            <p className="text-[11px] text-[#5A625B]">
                              {t("home.paidRatio", {
                                paid: paidCount,
                                total: bill.shares.length,
                              })}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <SplitAmountText
                            satang={bill.grandTotalSatang}
                            className="text-base font-black text-[#141615]"
                          />
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteBillId((prev) =>
                                  prev === bill.id ? null : bill.id,
                                )
                              }
                              aria-label="Delete bill"
                              title="Delete bill"
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-50 text-rose-500 transition hover:bg-rose-100"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Inline Delete Confirmation Bar */}
                      {isOwner && isConfirmingDelete && (
                        <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs">
                          <span className="font-bold text-rose-700">
                            {t("home.confirmDeleteQ")}
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBillId(null)}
                              className="rounded-xl bg-white px-2.5 py-1 text-[11px] font-bold text-[#5A625B]"
                            >
                              {t("home.cancel")}
                            </button>
                            <button
                              type="button"
                              disabled={deletingBillId === bill.id}
                              onClick={() => void handleDeleteBill(bill.id)}
                              className="rounded-xl bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
                            >
                              {t("home.confirmDelete")}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Action Buttons */}
                      {isOwner ? (
                        <>
                          <div className="mt-3 flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(
                                  `${origin}/p/${bill.groupToken}`,
                                  t("toast.groupCopied"),
                                )
                              }
                              className="flex items-center justify-center gap-1 rounded-xl border border-[#E5E8E5] bg-[#F6F7F6] px-2.5 py-2 text-[11px] font-bold text-[#141615]"
                            >
                              <Copy size={12} />
                              <span>{t("home.groupLink")}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setFriendQrState({
                                  open: true,
                                  billId: bill.id,
                                  billTitle: bill.title,
                                })
                              }
                              className="flex items-center justify-center gap-1 rounded-xl border border-[#E5E8E5] bg-[#F6F7F6] px-2.5 py-2 text-[11px] font-bold text-[#228B2E]"
                            >
                              <UserPlus size={12} />
                              <span>{t("home.inviteToBill")}</span>
                            </button>

                            <Link
                              href={`/p/${bill.groupToken}`}
                              className="flex flex-1 items-center justify-center rounded-xl bg-[#141615] px-3 py-2 text-[11px] font-bold text-[#6CE052]"
                            >
                              {t("home.viewBillOwner")}
                            </Link>
                          </div>

                          {/* Per-member share status rows */}
                          <div className="mt-3 space-y-2 border-t border-[#F2F4F2] pt-3">
                            {bill.shares.map((share) => {
                              const isSelfShare = share.userId === user.id;
                              return (
                                <div
                                  key={share.id}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`h-2 w-2 rounded-full ${
                                        share.status === "PAID"
                                          ? "bg-[#2EA63A]"
                                          : share.status === "PENDING_VERIFY"
                                            ? "bg-[#F5D227]"
                                            : "bg-[#C5CCC5]"
                                      }`}
                                    />
                                    <span className="font-bold text-[#141615]">
                                      {share.participantName}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="tabular-nums font-extrabold text-[#141615]">
                                      {formatThb(share.amountSatang)}
                                    </span>
                                    {isSelfShare ? (
                                      <span className="rounded-full bg-[#EAF9E6] px-2 py-0.5 text-[10px] font-bold text-[#228B2E]">
                                        {locale === "en" ? "Owner" : "เจ้าของบิล"}
                                      </span>
                                    ) : (
                                      share.status !== "PAID" && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setNudgeTarget({ bill, share })
                                            }
                                            className="rounded-lg bg-[#F5D227]/30 px-2 py-1 text-[10px] font-extrabold text-[#141615]"
                                          >
                                            {t("home.nudge")}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleSetShareStatus(
                                                bill,
                                                share,
                                                "PAID",
                                              )
                                            }
                                            className="rounded-lg bg-[#2EA63A] px-2 py-1 text-[10px] font-extrabold text-white"
                                          >
                                            ✓
                                          </button>
                                        </>
                                      )
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      ) : (
                        <div className="mt-3 flex gap-2">
                          <Link
                            href={`/p/${myShare?.shareToken ?? bill.groupToken}`}
                            className="tino-green-btn flex flex-1 items-center justify-center rounded-xl py-2.5 text-xs font-extrabold text-white"
                          >
                            {t("home.payMyShare", {
                              amount: formatThb(
                                myShare?.amountSatang ?? bill.grandTotalSatang,
                              ),
                            })}
                          </Link>
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 2: SPLIT THE BILL (CREATE + AI OCR) */}
      {/* ============================================================ */}
      {activeTab === "create" && (
        <form onSubmit={handleCreateBill} className="flex-1">
          <div className="w-full bg-[#141615] px-4 pb-6 tino-hero-safe-top text-white">
            <div className="mx-auto w-full max-w-5xl">
              <div className="text-xs font-semibold text-white/60">
                {t("create.headerSub")}
              </div>

              {/* Step 1: Category Picker FIRST (before Bill Title & Amount) */}
              <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                {BILL_CATEGORIES.map((cat) => {
                  const selected = selectedCategoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId(cat.id);
                        setBillTitle(cat.defaultTitleTh);
                      }}
                      className={`flex flex-col items-center gap-1 rounded-2xl border px-1.5 py-2 text-center transition ${
                        selected
                          ? "border-[#6CE052] bg-[#6CE052]/20 text-[#6CE052]"
                          : "border-white/10 bg-white/5 text-white/75 hover:bg-white/10"
                      }`}
                    >
                      <CategoryIcon categoryId={cat.id} size={16} />
                      <span className="line-clamp-1 text-[10px] font-bold">
                        {cat.labelTh}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-white/55">
                  {t("create.billTitleLabel")}
                </label>
                <input
                  type="text"
                  required
                  value={billTitle}
                  onChange={(e) => setBillTitle(e.target.value)}
                  placeholder={t("create.titlePh")}
                  className="mt-0.5 w-full bg-transparent text-lg font-extrabold text-white placeholder:text-white/40 focus:outline-none"
                />
              </div>

            {billMode !== "ITEMIZED" && (
              <div className="mt-3">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-white/55">
                  {t("create.totalAmountLabel")}
                </label>
                <div className="mt-0.5 flex items-baseline gap-1">
                  <span className="text-2xl font-black text-[#6CE052]">฿</span>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    value={totalBaht}
                    onChange={(e) => setTotalBaht(e.target.value)}
                    className="tabular-nums w-full bg-transparent text-4xl font-black text-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* 5-Circle Action Bar */}
            <div className="mt-5 grid grid-cols-5 gap-2 text-center">
              <label className="flex cursor-pointer flex-col items-center gap-1">
                <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white">
                  {ocrLoading ? (
                    <OutlineMascotLoader size={24} inverted />
                  ) : (
                    <Camera size={18} />
                  )}
                </span>
                <span className="text-[10px] font-bold text-white/75">
                  {ocrLoading ? "OCR..." : "AI OCR"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleReceiptFile}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => void runReceiptOcr({ demo: true })}
                className="flex flex-col items-center gap-1"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white">
                  <Sparkles size={18} />
                </span>
                <span className="text-[10px] font-bold text-white/75">
                  Demo OCR
                </span>
              </button>

              <button
                type="button"
                onClick={() => setBillMode("EQUAL")}
                className="flex flex-col items-center gap-1"
              >
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-full border ${
                    billMode === "EQUAL"
                      ? "border-[#6CE052] bg-[#6CE052]/20 text-[#6CE052]"
                      : "border-white/15 bg-white/10 text-white"
                  }`}
                >
                  ÷
                </span>
                <span className="text-[10px] font-bold text-white/75">
                  {t("create.equal")}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setBillMode("ITEMIZED")}
                className="flex flex-col items-center gap-1"
              >
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-full border ${
                    billMode === "ITEMIZED"
                      ? "border-[#6CE052] bg-[#6CE052]/20 text-[#6CE052]"
                      : "border-white/15 bg-white/10 text-white"
                  }`}
                >
                  <Receipt size={18} />
                </span>
                <span className="text-[10px] font-bold text-white/75">
                  {t("create.itemized")}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("channels")}
                className="flex flex-col items-center gap-1"
              >
                <span className="tino-green-grad flex h-11 w-11 items-center justify-center rounded-full text-white shadow-md">
                  <Wallet size={18} />
                </span>
                <span className="text-[10px] font-bold text-[#6CE052]">
                  {t("create.channelShort")}
                </span>
              </button>
            </div>
            </div>
          </div>

          <div className="mx-auto w-full max-w-5xl space-y-4 px-4 pt-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))]">
            {/* 4-Column Circular Avatar Grid + Friend QR Invite Button */}
            <section className="rounded-[26px] border border-[#E5E8E5] bg-white p-4 shadow-xs">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#141615]">
                  {t("create.pickFriends", { count: selectedFriends.length })}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFriendQrState({
                      open: true,
                      billId: null,
                      billTitle: null,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-full bg-[#EAF9E6] px-2.5 py-1 text-[11px] font-extrabold text-[#228B2E]"
                >
                  <QrCode size={12} />
                  <span>{t("create.inviteQrBtn")}</span>
                </button>
              </div>

              <div className="grid grid-cols-4 gap-3">
                {friendRoster.map((name) => {
                  const active = selectedFriends.includes(name);
                  const customColor = friendColorMap.get(name);
                  return (
                    <div
                      key={name}
                      className="relative flex flex-col items-center gap-1"
                    >
                      {friendRoster.length > 1 && name !== user.displayName && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFriendFromRoster(name);
                          }}
                          aria-label={`Remove ${name}`}
                          className="absolute right-1 top-0 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-white shadow-xs transition hover:bg-rose-600"
                        >
                          <X size={9} strokeWidth={3} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleFriend(name)}
                        className="flex flex-col items-center gap-1"
                      >
                        <div
                          style={
                            active && customColor
                              ? { backgroundColor: customColor }
                              : undefined
                          }
                          className={`relative flex h-12 w-12 items-center justify-center rounded-full text-xs font-black transition ${
                            active
                              ? customColor
                                ? "text-white ring-2 ring-[#2EA63A]"
                                : "bg-[#141615] text-[#6CE052] ring-2 ring-[#2EA63A]"
                              : "bg-[#F6F7F6] text-[#5A625B]"
                          }`}
                        >
                          {getAvatarInitial(name)}
                          {active && (
                            <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#2EA63A] text-white">
                              <Check size={9} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <span className="max-w-[64px] truncate text-[11px] font-bold text-[#141615]">
                          {name}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={customFriendInput}
                  onChange={(e) => setCustomFriendInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomFriend();
                    }
                  }}
                  placeholder={t("create.addFriendPh")}
                  className="flex-1 rounded-xl border border-[#E5E8E5] px-3 py-2 text-xs focus:border-[#2EA63A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addCustomFriend}
                  className="rounded-xl bg-[#141615] px-3 py-2 text-xs font-bold text-white"
                >
                  {t("create.addBtn")}
                </button>
              </div>
            </section>

            {/* Itemized Items Editor */}
            {billMode === "ITEMIZED" && (
              <section className="space-y-3 rounded-[26px] border border-[#E5E8E5] bg-white p-4 shadow-xs">
                <div>
                  <label className="mb-1.5 block text-[11px] font-extrabold text-[#5A625B]">
                    {t("create.taxPresetLabel")}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {TAX_SC_PRESETS.map((preset) => {
                      const active =
                        scPercent === preset.sc && vatPercent === preset.vat;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setScPercent(preset.sc);
                            setVatPercent(preset.vat);
                          }}
                          className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                            active
                              ? "bg-[#141615] text-[#6CE052]"
                              : "bg-[#F6F7F6] text-[#5A625B] hover:bg-[#ECEFEC]"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3">
                  {draftItems.map((item, idx) => {
                    const qty = Math.max(1, Math.trunc(item.quantity) || 1);
                    const lineTotalSatang =
                      Math.round(Math.max(0, Number(item.priceBaht) || 0) * 100) *
                      qty;
                    const validAssignedNames =
                      item.assigneeNames === undefined
                        ? []
                        : item.assigneeNames.filter((n) =>
                            selectedFriends.includes(n),
                          );
                    const isEveryone =
                      item.assigneeNames === undefined ||
                      validAssignedNames.length === 0;
                    const assignedNames = isEveryone
                      ? selectedFriends
                      : validAssignedNames;

                    return (
                      <div
                        key={item.id}
                        className="space-y-3 rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6]/70 p-3.5"
                      >
                        {/* Card header */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-[#141615]">
                            {locale === "en"
                              ? `Item #${idx + 1}`
                              : `เมนูที่ ${idx + 1}`}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="tabular-nums rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-[#228B2E] ring-1 ring-[#E5E8E5]">
                              {t("create.itemSubtotal")}:{" "}
                              {formatThb(lineTotalSatang)}
                            </span>
                            {draftItems.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftItems((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                aria-label="Remove item"
                                className="rounded-lg p-1 text-rose-500 transition hover:bg-rose-50"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Field 1: Item Name */}
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-[#5A625B]">
                            {t("create.itemNameLabel")}
                          </label>
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) =>
                              setDraftItems((prev) =>
                                prev.map((d, i) =>
                                  i === idx ? { ...d, name: e.target.value } : d,
                                ),
                              )
                            }
                            placeholder={
                              locale === "en"
                                ? "e.g. Sliced Pork, Water"
                                : "เช่น ชุดหมูสไลซ์, น้ำเปล่า"
                            }
                            className="w-full rounded-xl border border-[#E5E8E5] bg-white px-3 py-2 text-xs font-semibold text-[#141615] placeholder:text-[#9AA39B] focus:border-[#2EA63A] focus:outline-none"
                          />
                        </div>

                        {/* Field 2 & 3: Unit Price & Quantity Stepper */}
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="mb-1 block text-[11px] font-bold text-[#5A625B]">
                              {t("create.itemPriceLabel")}
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              inputMode="decimal"
                              value={item.priceBaht}
                              onChange={(e) =>
                                setDraftItems((prev) =>
                                  prev.map((d, i) =>
                                    i === idx
                                      ? { ...d, priceBaht: e.target.value }
                                      : d,
                                  ),
                                )
                              }
                              placeholder="0.00"
                              className="tabular-nums w-full rounded-xl border border-[#E5E8E5] bg-white px-3 py-2 text-xs font-bold text-[#141615] focus:border-[#2EA63A] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-bold text-[#5A625B]">
                              {t("create.itemQtyLabel")}
                            </label>
                            <div className="flex h-[34px] items-center overflow-hidden rounded-xl border border-[#E5E8E5] bg-white">
                              <button
                                type="button"
                                disabled={qty <= 1}
                                onClick={() => stepItemQuantity(item.id, -1)}
                                aria-label="Decrease quantity"
                                className="flex h-full w-9 shrink-0 items-center justify-center text-[#141615] transition hover:bg-[#F6F7F6] disabled:cursor-not-allowed disabled:opacity-35"
                              >
                                <Minus size={14} />
                              </button>
                              <input
                                type="number"
                                min="1"
                                inputMode="numeric"
                                value={qty}
                                onChange={(e) => {
                                  const parsed = Math.max(
                                    1,
                                    parseInt(e.target.value, 10) || 1,
                                  );
                                  setDraftItems((prev) =>
                                    prev.map((d, i) =>
                                      i === idx
                                        ? { ...d, quantity: parsed }
                                        : d,
                                    ),
                                  );
                                }}
                                className="tabular-nums w-full min-w-0 bg-transparent text-center text-xs font-extrabold text-[#141615] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => stepItemQuantity(item.id, 1)}
                                aria-label="Increase quantity"
                                className="flex h-full w-9 shrink-0 items-center justify-center text-[#141615] transition hover:bg-[#F6F7F6]"
                              >
                                <Plus size={14} />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Field 4: Per-Item Assignees (Multi-Select) */}
                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <label className="text-[11px] font-bold text-[#5A625B]">
                              {t("create.itemAssigneesLabel")}
                            </label>
                            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#228B2E] ring-1 ring-[#E5E8E5]">
                              {isEveryone
                                ? t("create.itemEveryone")
                                : `${assignedNames.length}/${selectedFriends.length}`}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => setItemEveryone(item.id)}
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold transition ${
                                isEveryone
                                  ? "bg-[#141615] text-[#6CE052]"
                                  : "border border-[#E5E8E5] bg-white text-[#5A625B] hover:bg-[#F6F7F6]"
                              }`}
                            >
                              {isEveryone && <Check size={11} strokeWidth={3} />}
                              <span>{t("create.itemEveryone")}</span>
                            </button>

                            {selectedFriends.map((friendName) => {
                              const isAssigned =
                                !isEveryone && assignedNames.includes(friendName);
                              const customColor =
                                friendColorMap.get(friendName);
                              return (
                                <button
                                  key={friendName}
                                  type="button"
                                  onClick={() =>
                                    toggleItemAssignee(item.id, friendName)
                                  }
                                  className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-2.5 text-[11px] font-bold transition ${
                                    isAssigned
                                      ? "border border-[#2EA63A] bg-[#EAF9E6] text-[#141615]"
                                      : "border border-[#E5E8E5] bg-white text-[#5A625B] hover:bg-[#F6F7F6]"
                                  }`}
                                >
                                  <span
                                    style={
                                      customColor
                                        ? { backgroundColor: customColor }
                                        : undefined
                                    }
                                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-black text-white ${
                                      customColor ? "" : "bg-[#141615]"
                                    }`}
                                  >
                                    {getAvatarInitial(friendName)}
                                  </span>
                                  <span className="max-w-[90px] truncate">
                                    {friendName}
                                  </span>
                                  {isAssigned && (
                                    <Check
                                      size={11}
                                      strokeWidth={3}
                                      className="text-[#228B2E]"
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() =>
                      setDraftItems((prev) => [
                        ...prev,
                        {
                          id: `d-${Date.now()}`,
                          name: "",
                          priceBaht: "100",
                          quantity: 1,
                        },
                      ])
                    }
                    className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#2EA63A]/50 bg-[#EAF9E6]/60 py-2.5 text-xs font-extrabold text-[#228B2E] transition hover:bg-[#EAF9E6]"
                  >
                    {t("create.addItem")}
                  </button>
                </div>

                {/* Live Per-Person Split Preview */}
                {itemizedPreview && (
                  <div className="rounded-2xl border border-[#E5E8E5] bg-[#141615] p-3.5 text-white">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-white/80">
                        {t("create.itemPreviewTitle")}
                      </span>
                      <span className="tabular-nums text-sm font-black text-[#6CE052]">
                        {formatThb(itemizedPreview.grandTotalSatang)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {itemizedPreview.shares.map((share) => (
                        <div
                          key={share.participantId}
                          className="flex items-center justify-between gap-2 rounded-xl bg-white/10 px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="truncate font-bold text-white/85">
                            {share.name}
                          </span>
                          <span className="tabular-nums shrink-0 font-extrabold text-[#6CE052]">
                            {formatThb(share.totalSatang)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Visual Bank Channel Cards (tap cards, no dropdown) */}
            <section className="rounded-[26px] border border-[#E5E8E5] bg-white p-4 shadow-xs">
              <div className="mb-2.5 text-xs font-extrabold text-[#141615]">
                {t("create.receiveAccount")}
              </div>
              <div className="grid grid-cols-1 gap-2">
                {channels.map((c) => {
                  const selected = c.id === selectedChannelId;
                  const isPromptPay = isValidPromptPayTarget(c.target);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedChannelId(c.id)}
                      className={`flex items-center justify-between rounded-2xl border p-3 text-left transition ${
                        selected
                          ? "border-2 border-[#2EA63A] bg-[#EAF9E6]"
                          : "border-[#E5E8E5] bg-white hover:bg-[#F6F7F6]"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <BankLogo code={c.bankCode} size={34} />
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-extrabold text-[#141615]">
                              {c.label}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isPromptPay
                                  ? "bg-[#EAF9E6] text-[#228B2E]"
                                  : "bg-amber-50 text-amber-700"
                              }`}
                            >
                              {isPromptPay
                                ? "PromptPay QR"
                                : locale === "en"
                                  ? "Bank Account (No QR)"
                                  : "เลขบัญชี (ไม่มี QR)"}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5A625B]">
                            {c.target}
                          </div>
                        </div>
                      </div>
                      {selected && (
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2EA63A] text-white">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {(() => {
                const selectedCh = channels.find(
                  (c) => c.id === selectedChannelId,
                );
                if (!selectedCh || isValidPromptPayTarget(selectedCh.target)) {
                  return null;
                }
                return (
                  <p className="mt-2.5 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">
                    {locale === "en"
                      ? "⚠ Bank account numbers won't generate a PromptPay QR — friends will copy account & amount to transfer manually. Add a PromptPay number in Profile for auto-filled QR."
                      : "⚠ เลขบัญชีธนาคารจะไม่มี PromptPay QR (เพื่อนต้องคัดลอกเลขบัญชีและยอดโอนเอง) — เพิ่มเบอร์พร้อมเพย์ในหน้าโปรไฟล์เพื่อสร้าง QR กรอกยอดอัตโนมัติ"}
                  </p>
                );
              })()}
            </section>

            <button
              type="submit"
              disabled={creatingBill}
              className="tino-green-btn inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-extrabold text-white disabled:opacity-60"
            >
              {creatingBill ? (
                <>
                  <OutlineMascotLoader size={24} inverted />
                  <span>{t("create.submitting")}</span>
                </>
              ) : (
                t("create.submit")
              )}
            </button>
          </div>
        </form>
      )}

      {/* ============================================================ */}
      {/* TAB 3: RECURRING MONTHLY BILLS */}
      {/* ============================================================ */}
      {activeTab === "recurring" && (
        <div className="flex-1">
          <div className="w-full bg-[#141615] px-4 pb-6 tino-hero-safe-top text-white">
            <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-white/60">
                  {t("rec.headerSub")}
                </div>
                <h2 className="mt-0.5 text-xl font-black text-white">
                  {t("rec.headerCount", { count: rules.length })}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => openBuilderForService(null)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#6CE052] px-3.5 py-2 text-xs font-extrabold text-[#141615]"
              >
                <Plus size={14} />
                {t("rec.addCustom")}
              </button>
            </div>
          </div>

          <div className="mx-auto w-full max-w-5xl space-y-4 px-4 pt-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))]">
            {/* 8-Service Logo Grid */}
            <section className="rounded-[26px] border border-[#E5E8E5] bg-white p-4 shadow-xs">
              <div className="mb-3 text-xs font-extrabold text-[#141615]">
                {t("rec.popularTitle")}
              </div>
              <div className="grid grid-cols-4 gap-2.5">
                {RECURRING_SERVICES.map((svc) => (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => openBuilderForService(svc.id)}
                    className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6]/60 p-2.5 text-center transition hover:border-[#2EA63A] hover:bg-[#EAF9E6]"
                  >
                    <ServiceLogo
                      serviceId={svc.id}
                      logoFile={svc.logoFile}
                      brandColor={svc.brandColor}
                      size={36}
                    />
                    <span className="line-clamp-1 text-[10px] font-bold text-[#141615]">
                      {svc.labelTh}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Rules List */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
              {rules.map((rule) => {
                const svc = rule.serviceId
                  ? RECURRING_SERVICES.find((s) => s.id === rule.serviceId)
                  : null;
                return (
                  <section
                    key={rule.id}
                    className="rounded-[26px] border border-[#E5E8E5] bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <ServiceLogo
                          serviceId={svc?.id ?? "rent"}
                          logoFile={svc?.logoFile ?? null}
                          brandColor={svc?.brandColor ?? "#141615"}
                          size={42}
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                rule.ruleType === "VARIABLE"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-[#EAF9E6] text-[#2EA63A]"
                              }`}
                            >
                              {rule.ruleType === "VARIABLE"
                                ? t("rec.variableBadge")
                                : t("rec.fixedBadge")}
                            </span>
                            <span className="text-[11px] text-[#5A625B]">
                              {t("rec.everyDay", { day: rule.dayOfMonth })}
                            </span>
                          </div>
                          <h3 className="mt-1 text-sm font-extrabold text-[#141615]">
                            {rule.title}
                          </h3>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openBuilderForEdit(rule)}
                          className="rounded-full bg-[#F6F7F6] p-2 text-[#5A625B] hover:text-[#141615]"
                          title="Edit"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteRuleId((prev) =>
                              prev === rule.id ? null : rule.id,
                            )
                          }
                          className="rounded-full bg-rose-50 p-2 text-rose-500 hover:bg-rose-100"
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {confirmDeleteRuleId === rule.id && (
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs">
                        <span className="font-bold text-rose-700">
                          {t("rec.confirmDeleteRule")}
                        </span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRuleId(null)}
                            className="rounded-xl bg-white px-2.5 py-1 text-[11px] font-bold text-[#5A625B]"
                          >
                            {t("home.cancel")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteRuleId(null);
                              void handleDeleteRule(rule.id);
                            }}
                            className="rounded-xl bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            {t("home.confirmDelete")}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Items summary + bundle totals */}
                    <div className="mt-3 space-y-1.5 rounded-2xl bg-[#F6F7F6] p-3 text-[11px]">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 border-b border-[#E5E8E5] pb-1.5">
                        <span className="font-extrabold text-[#141615]">
                          {locale === "en"
                            ? `${rule.items.length} items in bundle`
                            : `รวม ${rule.items.length} รายการในบิลนี้`}
                        </span>
                        <span className="rounded-full bg-[#EAF9E6] px-2 py-0.5 text-[10px] font-extrabold text-[#228B2E]">
                          {(() => {
                            const fixedSum = rule.items
                              .filter((i) => i.pricingMode === "FIXED")
                              .reduce(
                                (s, i) => s + (i.fixedAmountSatang ?? 0),
                                0,
                              );
                            const varCount = rule.items.filter(
                              (i) => i.pricingMode === "VARIABLE",
                            ).length;
                            return locale === "en"
                              ? `Fixed ${formatThb(fixedSum)}${varCount > 0 ? ` + ${varCount} var` : ""}`
                              : `Fix ${formatThb(fixedSum)}${varCount > 0 ? ` + ผันแปร ${varCount}` : ""}`;
                          })()}
                        </span>
                      </div>
                      {rule.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between text-[#5A625B]"
                        >
                          <span>
                            {item.name}{" "}
                            <span className="text-[10px] opacity-75">
                              (
                              {item.pricingMode === "FIXED"
                                ? "Fix"
                                : "Variable"}
                              {item.splitMode === "PERCENTAGE"
                                ? ` • ${Object.values(item.splitWeights ?? {}).join("/")}`
                                : ""}
                              )
                            </span>
                          </span>
                          <span className="tabular-nums font-bold text-[#141615]">
                            {item.pricingMode === "FIXED"
                              ? formatThb(item.fixedAmountSatang ?? 0)
                              : formatThb(item.lastAmountSatang ?? 0)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => openIssueModal(rule)}
                        className="tino-green-btn flex-1 rounded-xl py-2.5 text-xs font-extrabold text-white"
                      >
                        {t("rec.issueBtn")}
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 4: PROFILE + TH/EN + FRIEND QR + PIN/BIO + HISTORY + CHANNELS */}
      {/* ============================================================ */}
      {activeTab === "channels" && (
        <div className="flex-1">
          {/* (1) Full-bleed Dark Charcoal Profile Header + TH|EN + Logout */}
          <div className="w-full bg-[#141615] px-4 pb-10 tino-hero-safe-top text-white">
            <div className="mx-auto w-full max-w-5xl">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-black tracking-tight text-white">
                  {t("prof.title")}
                </h2>
                <div className="flex items-center gap-2">
                  <LocalePill />
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-300 transition hover:bg-rose-500/25"
                  >
                    <LogOut size={12} />
                    <span>{t("prof.logout")}</span>
                  </button>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-3.5">
                <div
                  style={{ backgroundColor: editAvatarColor || "#2EA63A" }}
                  className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full text-xl font-black text-white ring-2 ring-white/25"
                >
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.displayName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    getAvatarInitial(editName || user.displayName)
                  )}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-base font-black text-white">
                    {user.displayName}
                  </div>
                  <div className="truncate text-xs text-white/60">
                    {user.email} •{" "}
                    <span className="uppercase">{user.authProvider}</span>
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#6CE052]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#6CE052]">
                    <span>ID: {user.friendCode}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="-mt-6 mx-auto grid w-full max-w-5xl grid-cols-1 gap-3.5 px-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))] md:grid-cols-2 md:gap-4">
            {/* (2) Friend QR & Invite Link + Friends List */}
            <section className="rounded-[24px] border border-[#E5E8E5] bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#141615]">
                    {t("prof.friendTitle")}
                  </div>
                  <div className="text-[11px] text-[#6B7280]">
                    {t("prof.friendSub")}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-[#EAF9E6] px-2.5 py-0.5 text-xs font-extrabold text-[#228B2E]">
                  {t("prof.friendsCount", { count: friends.length })}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setFriendQrState({
                      open: true,
                      billId: null,
                      billTitle: null,
                    })
                  }
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#181A18] py-2.5 text-xs font-extrabold text-[#6CE052]"
                >
                  <QrCode size={14} />
                  <span>{t("prof.showMyQr")}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      `${origin}/invite/${encodeURIComponent(user.friendCode)}`,
                      t("fqr.copied"),
                    )
                  }
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E5E2] bg-[#F6F7F6] py-2.5 text-xs font-extrabold text-[#141615]"
                >
                  <Link2 size={14} />
                  <span>{t("prof.copyInvite")}</span>
                </button>
              </div>

              {friends.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {friends.map((f) => (
                    <span
                      key={f.userId}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F7F6] py-1 pl-2 pr-1.5 text-[11px] font-bold text-[#141615]"
                    >
                      <span
                        style={{ backgroundColor: f.avatarColor || "#2EA63A" }}
                        className="flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-black text-white"
                      >
                        {getAvatarInitial(f.displayName)}
                      </span>
                      <span>{f.displayName}</span>
                      <button
                        type="button"
                        onClick={() => void handleRemoveFriend(f)}
                        aria-label={`Remove ${f.displayName}`}
                        className="flex h-4 w-4 items-center justify-center rounded-full text-[#6B7280] hover:bg-rose-100 hover:text-rose-600"
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </section>

            {/* (3) Security Card: 6-Digit PIN + Biometrics */}
            <section className="rounded-[24px] border border-[#E5E8E5] bg-white p-4 shadow-xs">
              <div className="text-xs font-extrabold text-[#141615]">
                {t("prof.secTitle")}
              </div>

              <div className="mt-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F6F7F6] px-3 py-2.5">
                  <div>
                    <div className="text-xs font-bold text-[#141615]">
                      {t("prof.pinLock")}
                    </div>
                    <div
                      className={`text-[11px] ${
                        user.pinEnabled ? "text-[#228B2E]" : "text-[#6B7280]"
                      }`}
                    >
                      {user.pinEnabled
                        ? t("prof.pinEnabledStatus")
                        : t("prof.pinDisabledStatus")}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {user.pinEnabled && (
                      <button
                        type="button"
                        onClick={() =>
                          setPinModal({
                            open: true,
                            mode: "unlock",
                            skippable: false,
                            mandatory: true,
                          })
                        }
                        className="rounded-full border border-[#E2E5E2] bg-white px-2.5 py-1 text-[11px] font-bold text-[#141615]"
                      >
                        {t("prof.lockNow")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setPinModal({
                          open: true,
                          mode: "setup",
                          skippable: true,
                          mandatory: false,
                        })
                      }
                      className="rounded-full bg-[#181A18] px-3 py-1 text-[11px] font-bold text-[#6CE052]"
                    >
                      {user.pinEnabled ? t("prof.changePin") : t("prof.setPin")}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F6F7F6] px-3 py-2.5">
                  <div>
                    <div className="text-xs font-bold text-[#141615]">
                      {t("prof.bioLock")}
                    </div>
                    <div className="text-[11px] text-[#6B7280]">
                      {t("prof.bioSub")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleBiometric()}
                    className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition ${
                      user.biometricEnabled
                        ? "bg-[#EAF9E6] text-[#228B2E]"
                        : "bg-[#EAECE9] text-[#6B7280]"
                    }`}
                  >
                    {user.biometricEnabled ? t("prof.bioOn") : t("prof.bioOff")}
                  </button>
                </div>
              </div>
            </section>

            {/* (4) Edit Profile + Avatar Photo Upload */}
            <form
              onSubmit={handleSaveProfile}
              className="rounded-[24px] border border-[#E5E8E5] bg-white p-4 shadow-xs"
            >
              <div className="text-xs font-extrabold text-[#141615]">
                {locale === "en" ? "Profile Settings" : "ตั้งค่าโปรไฟล์"}
              </div>

              {/* Avatar Photo Upload & Remove */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#181A18] px-3.5 py-1.5 text-[11px] font-extrabold text-[#6CE052] transition hover:opacity-90">
                  <Camera size={13} />
                  <span>
                    {uploadingAvatar
                      ? locale === "en"
                        ? "Saving..."
                        : "กำลังบันทึก..."
                      : locale === "en"
                        ? "Upload Profile Photo"
                        : "อัปโหลดรูปโปรไฟล์"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingAvatar}
                    onChange={handleAvatarFileSelect}
                    className="hidden"
                  />
                </label>

                {user.avatarUrl && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => void handleRemoveAvatar()}
                    className="rounded-full bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-100"
                  >
                    {locale === "en" ? "Remove Photo" : "ลบรูป"}
                  </button>
                )}
              </div>

              {/* Avatar Color Presets */}
              <div className="mt-3 flex flex-wrap gap-2">
                {AVATAR_COLOR_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setEditAvatarColor(hex)}
                    aria-label={`Avatar color ${hex}`}
                    style={{ backgroundColor: hex }}
                    className={`h-6 w-6 rounded-full transition ${
                      editAvatarColor === hex
                        ? "ring-2 ring-[#141615] ring-offset-2"
                        : "opacity-80 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="rounded-xl border border-[#E2E5E2] bg-[#F6F7F6] px-3 py-2 text-xs font-bold text-[#141615] focus:border-[#2EA63A] focus:outline-none"
                />
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder={t("prof.phonePh")}
                  className="rounded-xl border border-[#E2E5E2] bg-[#F6F7F6] px-3 py-2 text-xs font-bold text-[#141615] focus:border-[#2EA63A] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="tino-green-btn mt-3.5 inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold text-white disabled:opacity-60"
              >
                {savingProfile && <OutlineMascotLoader size={24} inverted />}
                <span>{t("prof.save")}</span>
              </button>
            </form>

            {/* (5) Settled Bills History */}
            <section className="rounded-[24px] border border-[#E5E8E5] bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="text-xs font-extrabold text-[#141615]">
                  {t("prof.histTitle")} ({settledBills.length})
                </div>
              </div>

              {settledBills.length === 0 ? (
                <p className="mt-2.5 text-xs text-[#6B7280]">
                  {t("prof.histEmpty")}
                </p>
              ) : (
                <div className="mt-2.5 space-y-2">
                  {settledBills.map((b) => {
                    const isOwner = getBillDirection(b, user) === "OWED";
                    return (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#F6F7F6] p-2.5 text-xs"
                      >
                        <Link
                          href={`/p/${b.groupToken}`}
                          className="flex min-w-0 flex-1 items-center gap-2"
                        >
                          <BankLogo code={b.bankCode} size={28} />
                          <span className="truncate font-bold text-[#141615]">
                            {b.title}
                          </span>
                        </Link>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tabular-nums font-black text-[#228B2E]">
                            {formatThb(b.grandTotalSatang)}
                          </span>
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteBill(b.id)}
                              aria-label={`Delete ${b.title}`}
                              className="rounded-lg p-1 text-rose-500 hover:bg-rose-100"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* (6) Receive Channels & My QR */}
            <section className="space-y-3 rounded-[24px] border border-[#E5E8E5] bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2">
                <PromptPayLogo size={20} />
                <div className="text-xs font-extrabold text-[#141615]">
                  {t("prof.channelsTitle")}
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#181A18] px-4 py-2.5 text-xs font-extrabold text-[#6CE052]">
                <QrCode size={15} />
                <span>{t("prof.importMyQr")}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleMyQrImport}
                  className="hidden"
                />
              </label>

              <div className="space-y-2">
                {channels.map((ch) => {
                  const isPromptPay = isValidPromptPayTarget(ch.target);
                  return (
                    <div
                      key={ch.id}
                      className="flex items-center justify-between rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6]/60 p-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <BankLogo code={ch.bankCode} size={34} />
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-extrabold text-[#141615]">
                              {ch.label}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isPromptPay
                                  ? "bg-[#EAF9E6] text-[#228B2E]"
                                  : "bg-amber-50 text-amber-700"
                              }`}
                            >
                              {isPromptPay
                                ? "PromptPay QR"
                                : locale === "en"
                                  ? "Bank Account (No QR)"
                                  : "เลขบัญชี (ไม่มี QR)"}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5A625B]">
                            {ch.payeeName} • {ch.target}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteChannel(ch.id)}
                        className="rounded-xl p-1.5 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <form
                id="add-channel-section"
                onSubmit={handleAddChannel}
                className="space-y-2.5 border-t border-[#E5E8E5] pt-3"
              >
                <div className="text-xs font-extrabold text-[#141615]">
                  {t("prof.addChannelTitle")}
                </div>
                <BankPickerGrid
                  value={chBankCode}
                  onChange={setChBankCode}
                  variant="compact"
                  includePromptPay
                />
                <input
                  type="text"
                  required
                  value={chTarget}
                  onChange={(e) => setChTarget(e.target.value)}
                  placeholder={t("prof.promptPayPh")}
                  className="w-full rounded-xl border border-[#E5E8E5] px-3 py-2 text-xs focus:border-[#2EA63A] focus:outline-none"
                />
                {chTarget.trim().length > 0 && (
                  <p
                    className={`text-[11px] font-medium ${
                      isValidPromptPayTarget(chTarget)
                        ? "text-[#228B2E]"
                        : chTarget.replace(/\D/g, "").length >= 10
                          ? "text-amber-700"
                          : "text-[#5A625B]"
                    }`}
                  >
                    {isValidPromptPayTarget(chTarget)
                      ? locale === "en"
                        ? "✓ Valid PromptPay — auto-generates exact-amount QR (friends scan to auto-fill recipient & amount)"
                        : "✓ เบอร์/รหัสพร้อมเพย์ถูกต้อง — สร้าง PromptPay QR อัตโนมัติ (เพื่อนสแกนแล้วดึงผู้รับ + ยอดเงินเป๊ะทันที)"
                      : chTarget.replace(/\D/g, "").length >= 10
                        ? locale === "en"
                          ? "⚠ Bank account number (cannot generate PromptPay QR or auto-fill in bank apps) — friends must copy & paste manually. Use a 10-digit PromptPay mobile (0xx...) or 13-digit National ID for auto-filled QR."
                          : "⚠ เลขบัญชีธนาคาร (ไม่สามารถสร้าง PromptPay QR และแอปธนาคารไม่กรอกยอดอัตโนมัติ) — เพื่อนจะต้องคัดลอกเลขบัญชีและยอดไปวางโอนเอง แนะนำให้ใช้เบอร์พร้อมเพย์ 10 หลัก (0xx...) หรือเลขบัตร 13 หลักแทน"
                        : locale === "en"
                          ? "Enter 10-digit mobile (0xx...), 13-digit National ID, or 15-digit e-Wallet"
                          : "กรอกเบอร์มือถือ 10 หลัก (0xx...), เลขบัตรประชาชน 13 หลัก หรือ e-Wallet 15 หลัก"}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={chPayeeName}
                    onChange={(e) => setChPayeeName(e.target.value)}
                    placeholder={t("prof.payeePh")}
                    className="rounded-xl border border-[#E5E8E5] px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={chLabel}
                    onChange={(e) => setChLabel(e.target.value)}
                    placeholder={t("prof.channelLabelPh")}
                    className="rounded-xl border border-[#E5E8E5] px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="tino-green-btn w-full rounded-2xl py-2.5 text-xs font-extrabold text-white"
                >
                  {t("prof.saveChannel")}
                </button>
              </form>
            </section>
          </div>
        </div>
      )}

      {/* Docked Tino Bottom Navigation */}
      <TinoBottomNav
        activeId={activeTab}
        onSelect={handleTabSelect}
        items={[
          {
            id: "bills",
            label: t("nav.home"),
            badge: stats.pendingManualCount,
            icon: () => <Home size={20} />,
          },
          {
            id: "create",
            label: t("nav.create"),
            icon: () => <Plus size={20} />,
          },
          {
            id: "recurring",
            label: t("nav.recurring"),
            icon: () => <CalendarClock size={20} />,
          },
          {
            id: "channels",
            label: t("nav.profile"),
            icon: () => <User size={20} />,
          },
        ]}
      />

      {/* ============================================================ */}
      {/* MODAL 1: ISSUE THIS MONTH (VARIABLE + BUNDLE + ONE-TIME) */}
      {/* ============================================================ */}
      {issueRule && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 pt-[calc(env(safe-area-inset-top,0px)+3.25rem)] sm:items-center sm:p-4 sm:pt-4">
          <div className="max-h-full w-full max-w-[430px] overflow-y-auto rounded-t-[30px] bg-white p-5 shadow-2xl sm:max-h-[90vh] sm:rounded-[30px]">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#141615]">
                  {t("rec.issueBtn")}: {issueRule.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIssueRule(null)}
                className="rounded-full bg-[#F6F7F6] p-2 text-[#5A625B]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {issueRule.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#E5E8E5] p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#141615]">
                      {item.name}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        item.pricingMode === "FIXED"
                          ? "bg-[#EAF9E6] text-[#2EA63A]"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {item.pricingMode === "FIXED"
                        ? t("rec.fixedBadge")
                        : t("rec.variableBadge")}
                    </span>
                  </div>

                  {item.pricingMode === "FIXED" ? (
                    <div className="tabular-nums mt-1.5 text-sm font-black text-[#141615]">
                      {formatThb(item.fixedAmountSatang ?? 0)}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.01"
                          value={issueAmountsBaht[item.id] ?? ""}
                          onChange={(e) =>
                            setIssueAmountsBaht((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="฿"
                          className="tabular-nums flex-1 rounded-xl border border-[#E5E8E5] px-3 py-2 text-sm font-bold focus:border-[#2EA63A] focus:outline-none"
                        />
                        {item.lastAmountSatang ? (
                          <button
                            type="button"
                            onClick={() =>
                              setIssueAmountsBaht((prev) => ({
                                ...prev,
                                [item.id]: String(
                                  (item.lastAmountSatang ?? 0) / 100,
                                ),
                              }))
                            }
                            className="rounded-xl bg-[#F6F7F6] px-2.5 py-2 text-[10px] font-bold text-[#5A625B]"
                          >
                            {formatThb(item.lastAmountSatang)}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {/* One-time Extra Items */}
              {issueOneTimeItems.map((extra, idx) => (
                <div
                  key={extra.id}
                  className="flex items-center gap-2 rounded-2xl border border-dashed border-[#2EA63A] bg-[#EAF9E6]/50 p-2.5"
                >
                  <input
                    type="text"
                    value={extra.name}
                    onChange={(e) =>
                      setIssueOneTimeItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, name: e.target.value } : x,
                        ),
                      )
                    }
                    className="flex-1 rounded-xl border border-[#E5E8E5] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    value={extra.amountBaht}
                    onChange={(e) =>
                      setIssueOneTimeItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, amountBaht: e.target.value } : x,
                        ),
                      )
                    }
                    placeholder="฿"
                    className="w-20 rounded-xl border border-[#E5E8E5] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setIssueOneTimeItems((prev) =>
                        prev.filter((_, i) => i !== idx),
                      )
                    }
                    aria-label="Delete one-time item"
                    className="rounded-xl p-1.5 text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={() =>
                  setIssueOneTimeItems((prev) => [
                    ...prev,
                    {
                      id: `ot-${Date.now()}`,
                      name: locale === "en" ? "AC Cleaning" : "ค่าล้างแอร์",
                      amountBaht: "600",
                    },
                  ])
                }
                className="w-full rounded-xl border border-dashed border-[#C5CCC5] py-2 text-xs font-bold text-[#5A625B] hover:border-[#2EA63A] hover:text-[#2EA63A]"
              >
                {locale === "en"
                  ? "+ Add one-time item this month"
                  : "+ เพิ่มรายการพิเศษเฉพาะเดือนนี้"}
              </button>

              {issuePreview && (
                <div className="rounded-2xl bg-[#141615] p-4 text-white">
                  <div className="flex items-center justify-between text-xs text-white/70">
                    <span>{locale === "en" ? "Total" : "ยอดรวมเดือนนี้"}</span>
                    <span className="tabular-nums text-base font-black text-[#6CE052]">
                      {formatThb(issuePreview.grandTotalSatang)}
                    </span>
                  </div>
                  <div className="mt-2.5 space-y-1.5 border-t border-white/10 pt-2.5 text-xs">
                    {issuePreview.shares.map((s) => (
                      <div key={s.participantId} className="flex justify-between">
                        <span className="font-semibold">{s.name}</span>
                        <span className="tabular-nums font-extrabold text-[#6CE052]">
                          {formatThb(s.totalSatang)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={issuingRule}
                onClick={() => void handleConfirmIssueRule()}
                className="tino-green-btn inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-extrabold text-white disabled:opacity-60"
              >
                {issuingRule ? (
                  <>
                    <OutlineMascotLoader size={24} inverted />
                    <span>{t("create.submitting")}</span>
                  </>
                ) : (
                  t("rec.issueBtn")
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 2: ADD/EDIT RECURRING RULE BUILDER (tap cards, no dropdown) */}
      {/* ============================================================ */}
      {builderOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 pt-[calc(env(safe-area-inset-top,0px)+3.25rem)] sm:items-center sm:p-4 sm:pt-4">
          <form
            onSubmit={handleSaveBuilder}
            className="max-h-full w-full max-w-[430px] overflow-y-auto rounded-t-[30px] bg-white p-5 shadow-2xl sm:max-h-[90vh] sm:rounded-[30px]"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#141615]">
                  {editingRuleId
                    ? locale === "en"
                      ? "Edit Monthly Bill Bundle"
                      : "แก้ไขบิลรายเดือน"
                    : locale === "en"
                      ? "New Monthly Bill Bundle"
                      : "สร้างบิลรายเดือนใหม่"}
                </h3>
                <p className="mt-0.5 text-[11px] text-[#5A625B]">
                  {locale === "en"
                    ? "Combine multiple fixed & variable items (e.g. rent + water + electric) into 1 monthly bill."
                    : "รวมหลายรายการทั้งยอดคงที่และผันแปร (เช่น ค่าห้อง + ค่าไฟ + ค่าน้ำ + ค่าเน็ต) ใน 1 บิลได้"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="rounded-full bg-[#F6F7F6] p-2 text-[#5A625B]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <input
                type="text"
                required
                value={builderTitle}
                onChange={(e) => setBuilderTitle(e.target.value)}
                placeholder="Netflix / Rent"
                className="w-full rounded-xl border border-[#E5E8E5] px-3 py-2.5 text-xs font-bold"
              />

              <div>
                <label className="text-[10px] font-bold text-[#5A625B]">
                  {locale === "en" ? "Billing Date (Monthly)" : "วันที่ออกบิลประจำเดือน"}
                </label>
                <input
                  type="date"
                  value={(() => {
                    const now = new Date();
                    const d = Math.min(28, Math.max(1, Number(builderDay) || 1));
                    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                  })()}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const dayPart = Number(val.split("-")[2]);
                    if (Number.isFinite(dayPart) && dayPart >= 1 && dayPart <= 31) {
                      setBuilderDay(String(dayPart));
                    }
                  }}
                  className="mt-1 w-full rounded-xl border border-[#E5E8E5] bg-[#F6F7F6] px-3 py-2 text-xs font-bold text-[#141615] focus:border-[#2EA63A] focus:outline-none"
                />
              </div>

              {/* Visual Bank Channel Cards in Builder */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-[#5A625B]">
                  {t("create.receiveAccount")}
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {channels.map((c) => {
                    const selected = c.id === builderChannelId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setBuilderChannelId(c.id)}
                        className={`flex items-center justify-between rounded-2xl border p-2.5 text-left transition ${
                          selected
                            ? "border-2 border-[#2EA63A] bg-[#EAF9E6]"
                            : "border-[#E5E8E5] bg-white hover:bg-[#F6F7F6]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <BankLogo code={c.bankCode} size={30} />
                          <div>
                            <div className="text-xs font-extrabold text-[#141615]">
                              {c.label}
                            </div>
                            <div className="text-[10px] text-[#5A625B]">
                              {c.target}
                            </div>
                          </div>
                        </div>
                        {selected && (
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#2EA63A] text-white">
                            <Check size={10} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4-Col Circular Avatar Picker */}
              <div className="space-y-2 rounded-2xl border border-[#E5E8E5] p-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-extrabold text-[#141615]">
                    {t("create.pickFriends", {
                      count: builderSelectedFriends.length,
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setFriendQrState({
                        open: true,
                        billId: null,
                        billTitle: null,
                      })
                    }
                    className="text-[11px] font-extrabold text-[#228B2E]"
                  >
                    + {t("create.inviteQrBtn")}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2.5">
                  {friendRoster.map((name) => {
                    const active = builderSelectedFriends.includes(name);
                    return (
                      <div
                        key={name}
                        className="relative flex flex-col items-center gap-1"
                      >
                        {friendRoster.length > 1 &&
                          name !== user.displayName && (
                            <button
                              type="button"
                              onClick={() => removeFriendFromRoster(name)}
                              aria-label={`Remove ${name}`}
                              className="absolute -top-1 right-1 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-600 hover:bg-rose-500 hover:text-white"
                            >
                              ×
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => toggleBuilderFriend(name)}
                          className="flex flex-col items-center gap-1"
                        >
                          <div
                            className={`relative flex h-10 w-10 items-center justify-center rounded-full text-xs font-black transition ${
                              active
                                ? "bg-[#141615] text-[#6CE052] ring-2 ring-[#2EA63A]"
                                : "bg-[#F6F7F6] text-[#5A625B]"
                            }`}
                          >
                            {getAvatarInitial(name)}
                            {active && (
                              <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#2EA63A] text-white">
                                <Check size={9} strokeWidth={3} />
                              </span>
                            )}
                          </div>
                          <span className="max-w-[60px] truncate text-[10px] font-bold text-[#141615]">
                            {name}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={builderFriendInput}
                    onChange={(e) => setBuilderFriendInput(e.target.value)}
                    placeholder={t("create.addFriendPh")}
                    className="flex-1 rounded-xl border border-[#E5E8E5] px-2.5 py-1.5 text-xs focus:border-[#2EA63A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addBuilderFriend}
                    className="rounded-xl bg-[#141615] px-3 py-1.5 text-xs font-bold text-white"
                  >
                    {t("create.addBtn")}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#141615]">
                    {locale === "en"
                      ? `Expense Items (${builderItems.length})`
                      : `รายการค่าใช้จ่ายในบิลนี้ (${builderItems.length})`}
                  </span>
                  <span className="rounded-full bg-[#EAF9E6] px-2.5 py-0.5 text-[10px] font-extrabold text-[#228B2E]">
                    {(() => {
                      const fixedBaht = builderItems
                        .filter((x) => x.pricingMode === "FIXED")
                        .reduce((s, x) => s + (Number(x.amountBaht) || 0), 0);
                      const varCount = builderItems.filter(
                        (x) => x.pricingMode === "VARIABLE",
                      ).length;
                      return locale === "en"
                        ? `Fixed ฿${fixedBaht.toLocaleString("en-US")}${varCount > 0 ? ` + ${varCount} variable` : ""}`
                        : `ยอด Fix ฿${fixedBaht.toLocaleString("en-US")}${varCount > 0 ? ` + ผันแปร ${varCount} รายการ` : ""}`;
                    })()}
                  </span>
                </div>
                {builderItems.map((bi, idx) => (
                  <div
                    key={bi.id}
                    className="space-y-2 rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6]/60 p-3"
                  >
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={bi.name}
                        onChange={(e) =>
                          setBuilderItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, name: e.target.value } : x,
                            ),
                          )
                        }
                        className="flex-1 rounded-xl border border-[#E5E8E5] bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        value={bi.amountBaht}
                        onChange={(e) =>
                          setBuilderItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, amountBaht: e.target.value }
                                : x,
                            ),
                          )
                        }
                        placeholder="฿"
                        className="w-20 rounded-xl border border-[#E5E8E5] bg-white px-2.5 py-1.5 text-xs"
                      />
                      {builderItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setBuilderItems((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label="Delete sub-item"
                          className="rounded-xl p-1.5 text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex gap-1">
                        {(["FIXED", "VARIABLE"] as const).map((pm) => (
                          <button
                            key={pm}
                            type="button"
                            onClick={() =>
                              setBuilderItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, pricingMode: pm } : x,
                                ),
                              )
                            }
                            className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                              bi.pricingMode === pm
                                ? "bg-[#141615] text-[#6CE052]"
                                : "bg-white text-[#5A625B]"
                            }`}
                          >
                            {pm === "FIXED" ? "Fix" : "Variable"}
                          </button>
                        ))}
                      </div>

                      <div className="flex gap-1">
                        {SPLIT_RATIO_PRESETS.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              setBuilderItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, ratioId: p.id } : x,
                                ),
                              )
                            }
                            className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                              bi.ratioId === p.id
                                ? "bg-[#2EA63A] text-white"
                                : "bg-white text-[#5A625B]"
                            }`}
                          >
                            {p.id === "EQUAL"
                              ? t("create.equal")
                              : p.id === "60_40"
                                ? "60/40"
                                : "70/30"}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setBuilderItems((prev) => [
                      ...prev,
                      {
                        id: `bi-${Date.now()}`,
                        name:
                          locale === "en" ? "Water / Electric" : "ค่าน้ำ/ค่าไฟ",
                        pricingMode: "VARIABLE",
                        amountBaht: "0",
                        ratioId: "EQUAL",
                      },
                    ])
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#2EA63A]/50 bg-[#EAF9E6]/50 py-2.5 text-xs font-extrabold text-[#228B2E] transition hover:bg-[#EAF9E6]"
                >
                  {locale === "en"
                    ? "+ Add Expense Item to Bill"
                    : "+ เพิ่มรายการค่าใช้จ่ายในบิลนี้"}
                </button>
              </div>

              <div className="flex gap-2 pt-2">
                {editingRuleId && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteRule(editingRuleId)}
                    className="rounded-2xl border border-rose-200 px-4 py-3 text-xs font-extrabold text-rose-600"
                  >
                    {t("home.confirmDelete")}
                  </button>
                )}
                <button
                  type="submit"
                  className="tino-green-btn flex-1 rounded-2xl py-3 text-xs font-extrabold text-white"
                >
                  {t("prof.save")}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 3: POLITE NUDGE */}
      {/* ============================================================ */}
      {nudgeTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 pt-[calc(env(safe-area-inset-top,0px)+3.25rem)] sm:items-center sm:p-4 sm:pt-4">
          <div className="w-full max-w-[430px] rounded-t-[30px] bg-white p-5 shadow-2xl sm:rounded-[30px]">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#141615]">
                {t("home.nudge")} ({nudgeTarget.share.participantName})
              </h3>
              <button
                type="button"
                onClick={() => setNudgeTarget(null)}
                className="rounded-full bg-[#F6F7F6] p-2 text-[#5A625B]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-3 flex gap-2">
              {(
                [
                  { id: "polite", label: "🙏 Polite" },
                  { id: "friendly", label: "👋 Friendly" },
                  { id: "bot", label: "🤖 Auto Bot" },
                ] as const
              ).map((toneOpt) => (
                <button
                  key={toneOpt.id}
                  type="button"
                  onClick={() => setNudgeTone(toneOpt.id)}
                  className={`flex-1 rounded-xl border py-2 text-xs font-bold ${
                    nudgeTone === toneOpt.id
                      ? "border-[#2EA63A] bg-[#EAF9E6] text-[#141615]"
                      : "border-[#E5E8E5] text-[#5A625B]"
                  }`}
                >
                  {toneOpt.label}
                </button>
              ))}
            </div>

            <textarea
              readOnly
              rows={6}
              value={nudgeMessage}
              className="mt-3 w-full rounded-2xl border border-[#E5E8E5] bg-[#F6F7F6] p-3 text-xs leading-relaxed text-[#141615] focus:outline-none"
            />

            <button
              type="button"
              onClick={() => {
                void copyText(
                  nudgeMessage,
                  locale === "en"
                    ? "Copied nudge message!"
                    : "คัดลอกข้อความทวงเงินแล้ว!",
                );
                setNudgeTarget(null);
              }}
              className="tino-green-btn mt-4 w-full rounded-2xl py-3 text-xs font-extrabold text-white"
            >
              {locale === "en"
                ? "📋 Copy for LINE"
                : "📋 คัดลอกไปวางใน LINE"}
            </button>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 4: NOTIFICATION CENTER DRAWER */}
      {/* ============================================================ */}
      {mounted &&
        notifDrawerOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("notif.title")}
            onClick={() => setNotifDrawerOpen(false)}
            className="fixed inset-0 z-[10020] flex items-end justify-center bg-[#141615]/60 p-0 pt-[calc(env(safe-area-inset-top,0px)+3.25rem)] backdrop-blur-xs sm:items-center sm:p-4 sm:pt-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-full w-full max-w-[440px] flex-col overflow-hidden rounded-t-[30px] bg-white shadow-2xl sm:max-h-[85vh] sm:rounded-[30px]"
            >
              {/* Drawer Header */}
              <div className="flex items-center justify-between border-b border-[#E5E8E5] px-5 py-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF9E6] text-[#228B2E]">
                    <Bell size={16} />
                  </span>
                  <h3 className="text-base font-extrabold text-[#141615]">
                    {t("notif.title")}
                  </h3>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-[#6CE052] px-2 py-0.5 text-[10px] font-black text-[#141615]">
                      {unreadCount}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllNotifsRead}
                      className="rounded-full bg-[#F6F7F6] px-2.5 py-1 text-[11px] font-bold text-[#228B2E] transition hover:bg-[#EAF9E6]"
                    >
                      {t("notif.markAllRead")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifDrawerOpen(false)}
                    aria-label="Close notifications"
                    className="rounded-full bg-[#F6F7F6] p-2 text-[#5A625B] transition hover:bg-[#E5E8E5]"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Optional Browser Alert Toggle (desktop / supported PWA only) */}
              {browserNotifPerm !== "unsupported" &&
                browserNotifPerm !== "denied" && (
                  <div className="flex items-center justify-between border-b border-[#F2F4F2] bg-[#F6F7F6]/60 px-5 py-2.5 text-xs">
                    {browserNotifPerm === "granted" ? (
                      <span className="font-bold text-[#228B2E]">
                        {t("notif.enabledBrowser")}
                      </span>
                    ) : (
                      <>
                        <span className="font-medium text-[#5A625B]">
                          {t("notif.enableBrowser")}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              typeof window !== "undefined" &&
                              "Notification" in window
                            ) {
                              void Notification.requestPermission().then(
                                (perm) => {
                                  setBrowserNotifPerm(perm);
                                },
                              );
                            }
                          }}
                          className="rounded-full bg-[#181A18] px-3 py-1 text-[11px] font-extrabold text-[#6CE052]"
                        >
                          {locale === "en" ? "Enable" : "เปิดใช้งาน"}
                        </button>
                      </>
                    )}
                  </div>
                )}

              {/* Notification Feed */}
              <div className="flex-1 space-y-2 overflow-y-auto p-4">
                {notifEvents.length === 0 ? (
                  <div className="py-10 text-center text-xs font-medium text-[#6B7280]">
                    {t("notif.empty")}
                  </div>
                ) : (
                  notifEvents.map((ev) => {
                    const isUnread = !readNotifSet.has(ev.id);
                    const iconEmoji =
                      ev.kind === "PAID"
                        ? "🎉"
                        : ev.kind === "PENDING_VERIFY"
                          ? "⏳"
                          : "✅";
                    const messageText =
                      ev.kind === "PAID"
                        ? t("notif.paidToast", {
                            name: ev.actorName,
                            amount: formatThb(ev.amountSatang),
                            title: ev.billTitle,
                          })
                        : ev.kind === "PENDING_VERIFY"
                          ? t("notif.pendingToast", {
                              name: ev.actorName,
                              amount: formatThb(ev.amountSatang),
                              title: ev.billTitle,
                            })
                          : t("notif.yourSharePaid", {
                              amount: formatThb(ev.amountSatang),
                              title: ev.billTitle,
                            });

                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          markNotifRead(ev.id);
                          setNotifDrawerOpen(false);
                          setActiveTab("bills");
                          setDirFilter("ALL");
                          setHighlightedBillId(ev.billId);
                          setTimeout(() => {
                            const el = document.querySelector(
                              `[data-bill-id="${ev.billId}"]`,
                            );
                            if (el) {
                              el.scrollIntoView({
                                behavior: "smooth",
                                block: "center",
                              });
                            }
                          }, 80);
                          setTimeout(() => {
                            setHighlightedBillId((prev) =>
                              prev === ev.billId ? null : prev,
                            );
                          }, 2200);
                        }}
                        className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition ${
                          isUnread
                            ? "border-[#6CE052]/60 bg-[#EAF9E6]/45"
                            : "border-[#E5E8E5] bg-white hover:bg-[#F6F7F6]"
                        }`}
                      >
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-sm shadow-2xs ring-1 ring-[#E5E8E5]">
                          {iconEmoji}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold leading-snug text-[#141615]">
                              {messageText}
                            </p>
                            {isUnread && (
                              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#2EA63A]" />
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-[#EAF9E6] px-2 py-0.5 text-[10px] font-extrabold text-[#228B2E]">
                              {formatThb(ev.amountSatang)}
                            </span>
                            {(ev.bankName || ev.transRef) && (
                              <span className="truncate rounded-full bg-[#F6F7F6] px-2 py-0.5 text-[10px] font-medium text-[#5A625B]">
                                {[ev.bankName, ev.transRef]
                                  .filter(Boolean)
                                  .join(" • ")}
                              </span>
                            )}
                            <span className="ml-auto text-[10px] text-[#6B7280]">
                              {formatRelativeNotifTime(
                                ev.timestamp,
                                locale,
                                t("notif.justNow"),
                              )}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </TinoAppFrame>
  );
}

export default HostDashboard;
