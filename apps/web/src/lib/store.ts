import crypto from "node:crypto";
import {
  AVATAR_COLOR_PRESETS,
  calculateRecurringMonthlyBill,
  calculateSplit,
  normalizeLocale,
  parseBotSlipQr,
  type AppLocale,
  type AuthProvider,
  type BillItemInput,
  type BillParticipantInput,
  type ChannelLogoCode,
  type FriendRecord,
  type InviteBillShareOption,
  type InviteInfo,
  type RecurringOneTimeItemInput,
  type RecurringRuleItemInput,
  type RecurringServiceId,
  type ShareStatus,
  type SplitMode,
  type ThaiBankCode,
  type UserProfile,
} from "@harnbill/core";
import { getSupabaseAdmin, isSupabaseConfigured } from "./supabase-server";
import { isUuid } from "./supabase-profile";
import {
  sbAcceptInvite,
  sbAddFriendshipByCode,
  sbClaimShareForUser,
  sbClaimShareItems,
  sbCreateBill,
  sbCreateRecurringRule,
  sbDeleteBill,
  sbDeleteChannel,
  sbDeleteRecurringRule,
  sbGetBillById,
  sbGetBillByToken,
  sbGetInviteInfo,
  sbListBillsForUser,
  sbListChannelsForUser,
  sbListFriendsForUser,
  sbListRecurringRulesForUser,
  sbRecordWebhookPayment,
  sbRemoveFriendship,
  sbSetSharePaidStatus,
  sbToggleRecurringRule,
  sbTriggerRecurringRuleNow,
  sbUpdateBill,
  sbUpdateRecurringRule,
  sbUpsertChannel,
  sbVerifySlipForShare,
} from "./supabase-store";

export interface PaymentChannelRecord {
  id: string;
  ownerUserId: string;
  label: string;
  target: string;
  payeeName: string;
  bankCode: ChannelLogoCode;
  bankAccountNo?: string;
  isDefault: boolean;
}

export interface BillItemRecord {
  id: string;
  billId: string;
  name: string;
  priceSatang: number;
  quantity: number;
  assigneeIds: string[];
}

export interface SlipVerificationRecord {
  id: string;
  billShareId: string;
  billId: string;
  transRef: string | null;
  sendingBankCode: string | null;
  sendingBankName: string | null;
  status: "VERIFIED" | "PENDING_MANUAL" | "DUPLICATE_REJECTED";
  tier: "TIER1_MINI_QR" | "TIER2_SLIPOK" | "MANUAL";
  message: string;
  createdAt: string;
  slipImagePreview?: string;
}

export interface BillShareRecord {
  id: string;
  billId: string;
  participantId: string;
  participantName: string;
  userId?: string;
  shareToken: string;
  subtotalSatang: number;
  discountSatang: number;
  serviceChargeSatang: number;
  vatSatang: number;
  amountSatang: number;
  status: ShareStatus;
  paidAt?: string;
  slipVerification?: SlipVerificationRecord;
}

export interface BillRecord {
  id: string;
  ownerUserId: string;
  direction?: "OWED" | "OWING";
  title: string;
  mode: SplitMode;
  status: "DRAFT" | "OPEN" | "SETTLED";
  groupToken: string;
  paymentChannelId: string;
  promptPayTarget: string;
  payeeName: string;
  bankCode: ChannelLogoCode;
  bankAccountNo?: string;
  subtotalSatang: number;
  discountSatang: number;
  serviceChargePercent: number;
  vatPercent: number;
  grandTotalSatang: number;
  isRecurring?: boolean;
  recurringRuleId?: string;
  createdAt: string;
  updatedAt: string;
  items: BillItemRecord[];
  shares: BillShareRecord[];
}

export interface RecurringRuleRecord {
  id: string;
  ownerUserId: string;
  title: string;
  serviceId?: RecurringServiceId | null;
  bankCode?: ChannelLogoCode;
  ruleType: "FIXED" | "VARIABLE";
  dayOfMonth: number;
  amountSatang: number;
  paymentChannelId: string;
  participants: { id: string; name: string }[];
  items: RecurringRuleItemInput[];
  active: boolean;
  nextRunDate: string;
  lastRunDate?: string;
}

export interface DemoUserRecord extends UserProfile {
  password: string;
  pinHash?: string;
}

interface FriendshipEdge {
  id: string;
  userId: string;
  friendUserId: string;
  addedAt: string;
}

interface QuotaBucket {
  dateKey: string;
  gemini: number;
  slipok: number;
}

interface DemoMemoryState {
  users: DemoUserRecord[];
  friendships: FriendshipEdge[];
  channels: PaymentChannelRecord[];
  bills: BillRecord[];
  recurringRules: RecurringRuleRecord[];
  verifications: SlipVerificationRecord[];
  usedTransRefs: Set<string>;
  quota: QuotaBucket;
}

function randomToken(bytes = 8): string {
  return crypto.randomBytes(bytes).toString("hex");
}

function generateFriendCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = `HB-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  return `HB-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function toPublicProfile(record: DemoUserRecord): UserProfile {
  const { password: _password, pinHash, ...rest } = record;
  void _password;
  return {
    ...rest,
    pinEnabled: Boolean(pinHash),
  };
}

function matchesUserName(participantName: string, displayName: string): boolean {
  const p = participantName.trim().toLowerCase();
  const d = displayName.trim().toLowerCase();
  if (!p || !d) return false;
  return p === d || p.startsWith(`${d} `) || p.startsWith(`${d}(`);
}

function createSeedState(): DemoMemoryState {
  const now = new Date().toISOString();
  const earlier = new Date(Date.now() - 1000 * 60 * 60 * 24 * 14).toISOString();

  const users: DemoUserRecord[] = [
    {
      id: "user-nut",
      email: "nut@harnbill.app",
      password: "123456",
      displayName: "นัท",
      phone: "0812345678",
      avatarColor: "#2EA63A",
      authProvider: "google",
      friendCode: "HB-NUT888",
      preferredLocale: "th",
      defaultPayerBankCode: "KBANK",
      pinEnabled: false,
      biometricEnabled: false,
      createdAt: earlier,
    },
    {
      id: "user-mint",
      email: "mint@harnbill.app",
      password: "123456",
      displayName: "มิ้นท์",
      phone: "0861112233",
      avatarColor: "#0D9488",
      authProvider: "line",
      friendCode: "HB-MNT246",
      preferredLocale: "th",
      defaultPayerBankCode: "SCB",
      pinEnabled: false,
      biometricEnabled: false,
      createdAt: earlier,
    },
    {
      id: "user-boss",
      email: "boss@harnbill.app",
      password: "123456",
      displayName: "บอส",
      phone: "0845556677",
      avatarColor: "#2563EB",
      authProvider: "facebook",
      friendCode: "HB-BOS777",
      preferredLocale: "th",
      defaultPayerBankCode: "KTB",
      pinEnabled: false,
      biometricEnabled: false,
      createdAt: earlier,
    },
  ];

  const friendships: FriendshipEdge[] = [
    { id: "fr-1", userId: "user-nut", friendUserId: "user-mint", addedAt: earlier },
    { id: "fr-2", userId: "user-mint", friendUserId: "user-nut", addedAt: earlier },
    { id: "fr-3", userId: "user-nut", friendUserId: "user-boss", addedAt: earlier },
    { id: "fr-4", userId: "user-boss", friendUserId: "user-nut", addedAt: earlier },
    { id: "fr-5", userId: "user-mint", friendUserId: "user-boss", addedAt: earlier },
    { id: "fr-6", userId: "user-boss", friendUserId: "user-mint", addedAt: earlier },
  ];

  const channel1: PaymentChannelRecord = {
    id: "ch-kbank-main",
    ownerUserId: "user-nut",
    label: "พร้อมเพย์หลัก (กสิกร K PLUS)",
    target: "0812345678",
    payeeName: "นัทตี้ (Nut)",
    bankCode: "KBANK",
    bankAccountNo: "012-3-45678-9",
    isDefault: true,
  };
  const channel2: PaymentChannelRecord = {
    id: "ch-scb-rent",
    ownerUserId: "user-nut",
    label: "บัญชีค่าห้อง (SCB EASY)",
    target: "0898765432",
    payeeName: "นัทตี้ — กองกลางคอนโด",
    bankCode: "SCB",
    bankAccountNo: "405-8-11223-4",
    isDefault: false,
  };
  const channelMint: PaymentChannelRecord = {
    id: "ch-mint-scb",
    ownerUserId: "user-mint",
    label: "พร้อมเพย์มิ้นท์ (SCB)",
    target: "0861112233",
    payeeName: "มิ้นท์ (Mint)",
    bankCode: "SCB",
    isDefault: true,
  };
  const channelBoss: PaymentChannelRecord = {
    id: "ch-boss-ktb",
    ownerUserId: "user-boss",
    label: "พร้อมเพย์บอส (กรุงไทย NEXT)",
    target: "0845556677",
    payeeName: "บอส (Boss)",
    bankCode: "KTB",
    isDefault: true,
  };

  // Sample Bill 1: Shabu Dinner (ITEMIZED, owned by user-nut -> OWED)
  const shabuId = "bill-shabu-demo";
  const shabuParticipants: BillParticipantInput[] = [
    { id: "p-nut", name: "นัท (Host)" },
    { id: "p-mint", name: "มิ้นท์" },
    { id: "p-boss", name: "บอส" },
    { id: "p-ploy", name: "พลอย" },
  ];
  const shabuItemsInput: BillItemInput[] = [
    {
      id: "item-wagyu",
      name: "ชุดเนื้อวากิว A5 พรีเมียม",
      priceSatang: 68000,
      quantity: 1,
      assigneeIds: ["p-nut", "p-boss"],
    },
    {
      id: "item-kurobuta",
      name: "ชุดหมูคุโรบูตะ + ผักรวม",
      priceSatang: 42000,
      quantity: 2,
      assigneeIds: ["p-nut", "p-mint", "p-ploy"],
    },
    {
      id: "item-cheese",
      name: "ชีสยืด + ลูกชิ้นกุ้งจักรพรรดิ",
      priceSatang: 24000,
      quantity: 1,
      assigneeIds: ["p-nut", "p-mint", "p-boss", "p-ploy"],
    },
    {
      id: "item-drink",
      name: "เครื่องดื่มรีฟิล + ไอศกรีม",
      priceSatang: 5900,
      quantity: 4,
      assigneeIds: ["p-nut", "p-mint", "p-boss", "p-ploy"],
    },
  ];
  const shabuSplit = calculateSplit({
    mode: "ITEMIZED",
    participants: shabuParticipants,
    items: shabuItemsInput,
    discountSatang: 0,
    serviceChargePercent: 10,
    vatPercent: 7,
  });

  const shabuTokenMap: Record<string, string> = {
    "p-nut": "nut-shabu-demo",
    "p-mint": "mint-shabu-demo",
    "p-boss": "boss-shabu-demo",
    "p-ploy": "ploy-shabu-demo",
  };
  const shabuUserMap: Record<string, string | undefined> = {
    "p-nut": "user-nut",
    "p-mint": "user-mint",
    "p-boss": "user-boss",
  };

  const shabuBill: BillRecord = {
    id: shabuId,
    ownerUserId: "user-nut",
    title: "MK / Shabu Shi ฉลองปิดโปรเจกต์ 🍲",
    mode: "ITEMIZED",
    status: "OPEN",
    groupToken: "shabu-demo-2026",
    paymentChannelId: channel1.id,
    promptPayTarget: channel1.target,
    payeeName: channel1.payeeName,
    bankCode: channel1.bankCode,
    bankAccountNo: channel1.bankAccountNo,
    subtotalSatang: shabuSplit.subtotalSatang,
    discountSatang: shabuSplit.discountSatang,
    serviceChargePercent: 10,
    vatPercent: 7,
    grandTotalSatang: shabuSplit.grandTotalSatang,
    createdAt: now,
    updatedAt: now,
    items: shabuItemsInput.map((item) => ({ ...item, billId: shabuId })),
    shares: shabuSplit.shares.map((s) => ({
      id: `share-${shabuId}-${s.participantId}`,
      billId: shabuId,
      participantId: s.participantId,
      participantName: s.name,
      userId: shabuUserMap[s.participantId],
      shareToken: shabuTokenMap[s.participantId] ?? randomToken(6),
      subtotalSatang: s.subtotalSatang,
      discountSatang: s.discountSatang,
      serviceChargeSatang: s.serviceChargeSatang,
      vatSatang: s.vatSatang,
      amountSatang: s.totalSatang,
      status: s.participantId === "p-nut" ? "PAID" : "UNPAID",
      paidAt: s.participantId === "p-nut" ? now : undefined,
    })),
  };

  // Sample Bill 2: Specialty Coffee owned by user-boss where user-nut owes ฿145.00 (OWING)
  const coffeeId = "bill-coffee-demo";
  const coffeeParticipants: BillParticipantInput[] = [
    { id: "p-boss", name: "บอส (Host)" },
    { id: "p-nut", name: "นัท" },
    { id: "p-mint", name: "มิ้นท์" },
  ];
  const coffeeSplit = calculateSplit({
    mode: "EQUAL",
    participants: coffeeParticipants,
    totalSatang: 43500, // 3 x ฿145.00
  });
  const coffeeUserMap: Record<string, string> = {
    "p-boss": "user-boss",
    "p-nut": "user-nut",
    "p-mint": "user-mint",
  };
  const coffeeTokenMap: Record<string, string> = {
    "p-boss": "boss-coffee-demo",
    "p-nut": "nut-coffee-demo",
    "p-mint": "mint-coffee-demo",
  };

  const coffeeBill: BillRecord = {
    id: coffeeId,
    ownerUserId: "user-boss",
    title: "กาแฟ Specialty ออฟฟิศ ☕",
    mode: "EQUAL",
    status: "OPEN",
    groupToken: "coffee-demo-2026",
    paymentChannelId: channelBoss.id,
    promptPayTarget: channelBoss.target,
    payeeName: channelBoss.payeeName,
    bankCode: channelBoss.bankCode,
    subtotalSatang: coffeeSplit.subtotalSatang,
    discountSatang: 0,
    serviceChargePercent: 0,
    vatPercent: 0,
    grandTotalSatang: coffeeSplit.grandTotalSatang,
    createdAt: now,
    updatedAt: now,
    items: [],
    shares: coffeeSplit.shares.map((s) => ({
      id: `share-${coffeeId}-${s.participantId}`,
      billId: coffeeId,
      participantId: s.participantId,
      participantName: s.name,
      userId: coffeeUserMap[s.participantId],
      shareToken: coffeeTokenMap[s.participantId] ?? randomToken(6),
      subtotalSatang: s.subtotalSatang,
      discountSatang: 0,
      serviceChargeSatang: 0,
      vatSatang: 0,
      amountSatang: s.totalSatang,
      status: s.participantId === "p-boss" ? "PAID" : "UNPAID",
      paidAt: s.participantId === "p-boss" ? now : undefined,
    })),
  };

  // Sample Bill 3: Monthly Room Rent (RECURRING / EQUAL, owned by user-nut)
  const rentId = "bill-rent-demo";
  const rentRuleId = "rule-rent-demo";
  const rentParticipants: BillParticipantInput[] = [
    { id: "p-nut", name: "นัท (Host)" },
    { id: "p-james", name: "เจมส์ (รูมเมท)" },
  ];
  const rentSplit = calculateSplit({
    mode: "EQUAL",
    participants: rentParticipants,
    totalSatang: 1450000,
  });

  const rentBill: BillRecord = {
    id: rentId,
    ownerUserId: "user-nut",
    title: "ค่าเช่าคอนโด + ค่าน้ำไฟ (ธ.ค. 2026) 🏠",
    mode: "EQUAL",
    status: "OPEN",
    groupToken: "rent-demo-2026",
    paymentChannelId: channel2.id,
    promptPayTarget: channel2.target,
    payeeName: channel2.payeeName,
    bankCode: channel2.bankCode,
    bankAccountNo: channel2.bankAccountNo,
    subtotalSatang: rentSplit.subtotalSatang,
    discountSatang: 0,
    serviceChargePercent: 0,
    vatPercent: 0,
    grandTotalSatang: rentSplit.grandTotalSatang,
    isRecurring: true,
    recurringRuleId: rentRuleId,
    createdAt: now,
    updatedAt: now,
    items: [],
    shares: rentSplit.shares.map((s) => ({
      id: `share-${rentId}-${s.participantId}`,
      billId: rentId,
      participantId: s.participantId,
      participantName: s.name,
      userId: s.participantId === "p-nut" ? "user-nut" : undefined,
      shareToken:
        s.participantId === "p-nut" ? "nut-rent-demo" : "james-rent-demo",
      subtotalSatang: s.subtotalSatang,
      discountSatang: 0,
      serviceChargeSatang: 0,
      vatSatang: 0,
      amountSatang: s.totalSatang,
      status: s.participantId === "p-nut" ? "PAID" : "UNPAID",
      paidAt: s.participantId === "p-nut" ? now : undefined,
    })),
  };

  // Sample Bill 4: Settled Pizza Party (฿960.00, status: SETTLED, all shares PAID)
  const pizzaId = "bill-pizza-settled";
  const pizzaParticipants: BillParticipantInput[] = [
    { id: "p-nut", name: "นัท (Host)" },
    { id: "p-mint", name: "มิ้นท์" },
    { id: "p-boss", name: "บอส" },
    { id: "p-ploy", name: "พลอย" },
  ];
  const pizzaSplit = calculateSplit({
    mode: "EQUAL",
    participants: pizzaParticipants,
    totalSatang: 96000,
  });

  const pizzaBill: BillRecord = {
    id: pizzaId,
    ownerUserId: "user-nut",
    title: "ปาร์ตี้พิซซ่าเดือนก่อน 🍕",
    mode: "EQUAL",
    status: "SETTLED",
    groupToken: "pizza-demo-2026",
    paymentChannelId: channel1.id,
    promptPayTarget: channel1.target,
    payeeName: channel1.payeeName,
    bankCode: channel1.bankCode,
    bankAccountNo: channel1.bankAccountNo,
    subtotalSatang: pizzaSplit.subtotalSatang,
    discountSatang: 0,
    serviceChargePercent: 0,
    vatPercent: 0,
    grandTotalSatang: pizzaSplit.grandTotalSatang,
    createdAt: earlier,
    updatedAt: earlier,
    items: [],
    shares: pizzaSplit.shares.map((s) => ({
      id: `share-${pizzaId}-${s.participantId}`,
      billId: pizzaId,
      participantId: s.participantId,
      participantName: s.name,
      userId: shabuUserMap[s.participantId],
      shareToken: `${s.participantId}-pizza-demo`,
      subtotalSatang: s.subtotalSatang,
      discountSatang: 0,
      serviceChargeSatang: 0,
      vatSatang: 0,
      amountSatang: s.totalSatang,
      status: "PAID",
      paidAt: earlier,
    })),
  };

  const recurringRules: RecurringRuleRecord[] = [
    {
      id: rentRuleId,
      ownerUserId: "user-nut",
      title: "บิลค่าห้อง Ideo Q (รวมน้ำไฟ)",
      serviceId: "rent",
      bankCode: "SCB",
      ruleType: "VARIABLE",
      dayOfMonth: 1,
      amountSatang: 1349000,
      paymentChannelId: channel2.id,
      participants: [
        { id: "p-nut", name: "นัท (Host)" },
        { id: "p-james", name: "เจมส์ (รูมเมท)" },
      ],
      items: [
        {
          id: "item-rent-fixed",
          name: "ค่าเช่าห้อง",
          pricingMode: "FIXED",
          fixedAmountSatang: 1200000,
          splitMode: "PERCENTAGE",
          splitWeights: { "p-nut": 60, "p-james": 40 },
        },
        {
          id: "item-rent-elec",
          name: "ค่าไฟ",
          pricingMode: "VARIABLE",
          lastAmountSatang: 128000,
          splitMode: "EQUAL",
        },
        {
          id: "item-rent-water",
          name: "ค่าน้ำ",
          pricingMode: "VARIABLE",
          lastAmountSatang: 21000,
          splitMode: "EQUAL",
        },
      ],
      active: true,
      nextRunDate: "2027-01-01",
      lastRunDate: "2026-12-01",
    },
    {
      id: "rule-netflix-demo",
      ownerUserId: "user-nut",
      title: "Netflix Premium (หารตี้)",
      serviceId: "netflix",
      bankCode: "KBANK",
      ruleType: "FIXED",
      dayOfMonth: 15,
      amountSatang: 41900,
      paymentChannelId: channel1.id,
      participants: [
        { id: "p-nut", name: "นัท (Host)" },
        { id: "p-mint", name: "มิ้นท์" },
        { id: "p-boss", name: "บอส" },
        { id: "p-ploy", name: "พลอย" },
      ],
      items: [
        {
          id: "item-nf-plan",
          name: "Netflix 4K รายเดือน",
          pricingMode: "FIXED",
          fixedAmountSatang: 41900,
          splitMode: "EQUAL",
        },
      ],
      active: true,
      nextRunDate: "2026-12-15",
    },
    {
      id: "rule-electric-demo",
      ownerUserId: "user-nut",
      title: "ค่าไฟบ้าน",
      serviceId: "electricity",
      bankCode: "KBANK",
      ruleType: "VARIABLE",
      dayOfMonth: 25,
      amountSatang: 165000,
      paymentChannelId: channel1.id,
      participants: [
        { id: "p-nut", name: "นัท (Host)" },
        { id: "p-james", name: "เจมส์ (รูมเมท)" },
      ],
      items: [
        {
          id: "item-home-elec",
          name: "ค่าไฟฟ้าประจำเดือน",
          pricingMode: "VARIABLE",
          lastAmountSatang: 165000,
          splitMode: "EQUAL",
        },
      ],
      active: true,
      nextRunDate: "2026-12-25",
    },
  ];

  return {
    users,
    friendships,
    channels: [channel1, channel2, channelMint, channelBoss],
    bills: [shabuBill, coffeeBill, rentBill, pizzaBill],
    recurringRules,
    verifications: [],
    usedTransRefs: new Set<string>(),
    quota: {
      dateKey: todayKey(),
      gemini: 0,
      slipok: 0,
    },
  };
}

const globalForStore = globalThis as unknown as {
  __harnbillDemoStore?: DemoMemoryState;
};

function getDemoState(): DemoMemoryState {
  if (
    !globalForStore.__harnbillDemoStore ||
    !Array.isArray(globalForStore.__harnbillDemoStore.users) ||
    !Array.isArray(globalForStore.__harnbillDemoStore.friendships)
  ) {
    globalForStore.__harnbillDemoStore = createSeedState();
  }
  return globalForStore.__harnbillDemoStore;
}

export function getStoreMode(): "supabase" | "demo" {
  return isSupabaseConfigured() ? "supabase" : "demo";
}

// ============================================================================
// Users, Auth, PIN & Profile Helpers
// ============================================================================

export function listDemoUsers(): UserProfile[] {
  return getDemoState().users.map(toPublicProfile);
}

export function findUserById(userId: string): UserProfile | null {
  const user = getDemoState().users.find((u) => u.id === userId);
  return user ? toPublicProfile(user) : null;
}

export function findUserByEmail(email: string): UserProfile | null {
  const norm = email.trim().toLowerCase();
  const user = getDemoState().users.find((u) => u.email.toLowerCase() === norm);
  return user ? toPublicProfile(user) : null;
}

export function findUserByFriendCode(codeOrInput: string): UserProfile | null {
  const extracted = extractFriendCode(codeOrInput);
  if (!extracted) return null;
  const user = getDemoState().users.find(
    (u) => u.friendCode.toUpperCase() === extracted,
  );
  return user ? toPublicProfile(user) : null;
}

export function extractFriendCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.toUpperCase().match(/HB-[A-Z0-9]{4,12}/);
  if (match) return match[0];
  return trimmed.toUpperCase();
}

export function authenticateEmailPassword(
  email: string,
  password: string,
): UserProfile | null {
  const norm = email.trim().toLowerCase();
  const user = getDemoState().users.find(
    (u) => u.email.toLowerCase() === norm && u.password === password,
  );
  return user ? toPublicProfile(user) : null;
}

export function registerDemoUser(input: {
  email: string;
  password: string;
  displayName: string;
  preferredLocale?: AppLocale;
  authProvider?: AuthProvider;
}): UserProfile {
  const state = getDemoState();
  const normEmail = input.email.trim().toLowerCase();
  const existing = state.users.find((u) => u.email.toLowerCase() === normEmail);
  if (existing) {
    throw new Error("อีเมลนี้ถูกใช้งานแล้ว");
  }

  const existingCodes = new Set(state.users.map((u) => u.friendCode));
  const color =
    AVATAR_COLOR_PRESETS[state.users.length % AVATAR_COLOR_PRESETS.length] ??
    "#2EA63A";
  const now = new Date().toISOString();
  const id = `user-${randomToken(4)}`;

  const created: DemoUserRecord = {
    id,
    email: normEmail,
    password: input.password,
    displayName: input.displayName.trim() || normEmail.split("@")[0] || "ผู้ใช้",
    avatarColor: color,
    authProvider: input.authProvider ?? "email",
    friendCode: generateFriendCode(existingCodes),
    preferredLocale: normalizeLocale(input.preferredLocale),
    defaultPayerBankCode: "KBANK",
    pinEnabled: false,
    biometricEnabled: false,
    createdAt: now,
  };

  state.users.push(created);

  // Seed a default receive channel so new users can split bills immediately
  state.channels.push({
    id: `ch-${randomToken(4)}`,
    ownerUserId: id,
    label: `พร้อมเพย์ ${created.displayName}`,
    target: "0812345678",
    payeeName: created.displayName,
    bankCode: "KBANK",
    isDefault: true,
  });

  return toPublicProfile(created);
}

export function findOrCreateOAuthUser(
  provider: Exclude<AuthProvider, "email">,
  hint?: { email?: string; displayName?: string; avatarUrl?: string },
): UserProfile {
  const state = getDemoState();

  if (hint?.email) {
    const norm = hint.email.trim().toLowerCase();
    const byEmail = state.users.find((u) => u.email.toLowerCase() === norm);
    if (byEmail) {
      if (hint.avatarUrl) byEmail.avatarUrl = hint.avatarUrl;
      return toPublicProfile(byEmail);
    }
    const created = registerDemoUser({
      email: norm,
      password: randomToken(8),
      displayName: hint.displayName || norm.split("@")[0] || provider,
      authProvider: provider,
    });
    if (hint.avatarUrl) {
      updateUserProfile(created.id, { avatarUrl: hint.avatarUrl });
    }
    return findUserById(created.id) ?? created;
  }

  // Demo OAuth mapping: google -> user-nut, line -> user-mint, facebook -> user-boss
  const demoMap: Record<Exclude<AuthProvider, "email">, string> = {
    google: "user-nut",
    line: "user-mint",
    facebook: "user-boss",
  };
  const targetId = demoMap[provider];
  const found = state.users.find((u) => u.id === targetId) ?? state.users[0]!;
  return toPublicProfile(found);
}

export function upsertExternalUser(
  profile: UserProfile,
  pinHash?: string | null,
): UserProfile {
  const state = getDemoState();
  const existing = state.users.find((u) => u.id === profile.id);

  if (existing) {
    existing.email = profile.email || existing.email;
    existing.displayName = profile.displayName || existing.displayName;
    existing.phone = profile.phone;
    existing.avatarColor = profile.avatarColor || existing.avatarColor;
    existing.avatarUrl = profile.avatarUrl;
    existing.authProvider = profile.authProvider;
    existing.friendCode = profile.friendCode || existing.friendCode;
    existing.preferredLocale = normalizeLocale(profile.preferredLocale);
    existing.defaultPayerBankCode =
      profile.defaultPayerBankCode || existing.defaultPayerBankCode;
    existing.biometricEnabled = profile.biometricEnabled;
    if (pinHash !== undefined) {
      existing.pinHash = pinHash ?? undefined;
      existing.pinEnabled = Boolean(pinHash);
    } else {
      existing.pinEnabled = profile.pinEnabled;
    }
    return toPublicProfile(existing);
  }

  const created: DemoUserRecord = {
    ...profile,
    password: randomToken(8),
    pinHash: pinHash ?? undefined,
    pinEnabled: pinHash !== undefined ? Boolean(pinHash) : profile.pinEnabled,
  };
  state.users.push(created);

  return toPublicProfile(created);
}

export function updateUserProfile(
  userId: string,
  patch: {
    displayName?: string;
    phone?: string;
    avatarColor?: string;
    avatarUrl?: string;
    defaultPayerBankCode?: ThaiBankCode;
    preferredLocale?: AppLocale;
    biometricEnabled?: boolean;
  },
): UserProfile | null {
  const user = getDemoState().users.find((u) => u.id === userId);
  if (!user) return null;

  if (typeof patch.displayName === "string" && patch.displayName.trim()) {
    user.displayName = patch.displayName.trim();
  }
  if (typeof patch.phone === "string") {
    user.phone = patch.phone.trim() || undefined;
  }
  if (typeof patch.avatarColor === "string" && patch.avatarColor.trim()) {
    user.avatarColor = patch.avatarColor.trim();
  }
  if (typeof patch.avatarUrl === "string") {
    user.avatarUrl = patch.avatarUrl.trim() || undefined;
  }
  if (patch.defaultPayerBankCode) {
    user.defaultPayerBankCode = patch.defaultPayerBankCode;
  }
  if (patch.preferredLocale) {
    user.preferredLocale = normalizeLocale(patch.preferredLocale);
  }
  if (typeof patch.biometricEnabled === "boolean") {
    user.biometricEnabled = patch.biometricEnabled;
  }

  return toPublicProfile(user);
}

export function setUserPinHash(
  userId: string,
  pinHash: string | null,
): UserProfile | null {
  const user = getDemoState().users.find((u) => u.id === userId);
  if (!user) return null;
  user.pinHash = pinHash ?? undefined;
  user.pinEnabled = Boolean(pinHash);
  return toPublicProfile(user);
}

export function getUserPinHash(userId: string): string | null {
  const user = getDemoState().users.find((u) => u.id === userId);
  return user?.pinHash ?? null;
}

// ============================================================================
// Friendships & Invites
// ============================================================================

export async function listFriendsForUser(
  userId: string,
): Promise<FriendRecord[]> {
  if (isSupabaseConfigured() && isUuid(userId)) {
    return sbListFriendsForUser(userId);
  }
  const state = getDemoState();
  const edges = state.friendships.filter((f) => f.userId === userId);
  const results: FriendRecord[] = [];

  for (const edge of edges) {
    const friendUser = state.users.find((u) => u.id === edge.friendUserId);
    if (friendUser) {
      results.push({
        id: edge.id,
        userId: friendUser.id,
        displayName: friendUser.displayName,
        avatarColor: friendUser.avatarColor,
        authProvider: friendUser.authProvider,
        friendCode: friendUser.friendCode,
        addedAt: edge.addedAt,
      });
    }
  }
  return results;
}

export async function addFriendshipByCode(
  actorUserId: string,
  friendCodeOrUrl: string,
): Promise<{ friend: FriendRecord; friends: FriendRecord[] }> {
  const state = getDemoState();
  const code = extractFriendCode(friendCodeOrUrl);
  if (!code) {
    throw new Error("รหัสเพื่อนไม่ถูกต้อง");
  }
  if (isSupabaseConfigured() && isUuid(actorUserId)) {
    return sbAddFriendshipByCode(actorUserId, code);
  }

  const targetUser = state.users.find(
    (u) => u.friendCode.toUpperCase() === code,
  );
  if (!targetUser) {
    throw new Error(`ไม่พบผู้ใช้รหัส ${code}`);
  }
  if (targetUser.id === actorUserId) {
    throw new Error("ไม่สามารถเพิ่มรหัสของตัวเองเป็นเพื่อนได้");
  }

  const now = new Date().toISOString();
  const ensureEdge = (uId: string, fId: string): FriendshipEdge => {
    const existing = state.friendships.find(
      (e) => e.userId === uId && e.friendUserId === fId,
    );
    if (existing) return existing;
    const created: FriendshipEdge = {
      id: `fr-${randomToken(4)}`,
      userId: uId,
      friendUserId: fId,
      addedAt: now,
    };
    state.friendships.push(created);
    return created;
  };

  const forward = ensureEdge(actorUserId, targetUser.id);
  ensureEdge(targetUser.id, actorUserId);

  const friend: FriendRecord = {
    id: forward.id,
    userId: targetUser.id,
    displayName: targetUser.displayName,
    avatarColor: targetUser.avatarColor,
    authProvider: targetUser.authProvider,
    friendCode: targetUser.friendCode,
    addedAt: forward.addedAt,
  };

  return {
    friend,
    friends: await listFriendsForUser(actorUserId),
  };
}

export async function removeFriendship(
  actorUserId: string,
  friendUserIdOrEdgeId: string,
): Promise<FriendRecord[]> {
  if (isSupabaseConfigured() && isUuid(actorUserId)) {
    return sbRemoveFriendship(actorUserId, friendUserIdOrEdgeId);
  }
  const state = getDemoState();
  const matchedEdge = state.friendships.find(
    (e) =>
      e.userId === actorUserId &&
      (e.friendUserId === friendUserIdOrEdgeId || e.id === friendUserIdOrEdgeId),
  );
  const targetFriendUserId = matchedEdge?.friendUserId ?? friendUserIdOrEdgeId;

  state.friendships = state.friendships.filter(
    (e) =>
      !(
        (e.userId === actorUserId && e.friendUserId === targetFriendUserId) ||
        (e.userId === targetFriendUserId && e.friendUserId === actorUserId)
      ),
  );

  return listFriendsForUser(actorUserId);
}

export async function getInviteInfo(
  code: string,
  billId?: string | null,
  viewerUserId?: string | null,
): Promise<InviteInfo | null> {
  const normCode = extractFriendCode(code);
  if (!normCode) return null;
  if (isSupabaseConfigured()) {
    const sbInvite = await sbGetInviteInfo(normCode, billId, viewerUserId);
    if (sbInvite) return sbInvite;
  }
  const state = getDemoState();

  const inviter = state.users.find(
    (u) => u.friendCode.toUpperCase() === normCode,
  );
  if (!inviter) return null;

  const bill = billId ? state.bills.find((b) => b.id === billId) : undefined;
  const billShares: InviteBillShareOption[] | undefined = bill
    ? bill.shares.map((s) => ({
        id: s.id,
        participantName: s.participantName,
        amountSatang: s.amountSatang,
        status: s.status,
        claimed: Boolean(s.userId),
        isClaimedByMe: Boolean(viewerUserId && s.userId === viewerUserId),
      }))
    : undefined;

  return {
    code: inviter.friendCode,
    inviter: {
      id: inviter.id,
      displayName: inviter.displayName,
      avatarColor: inviter.avatarColor,
      authProvider: inviter.authProvider,
      friendCode: inviter.friendCode,
    },
    billId: bill?.id,
    billTitle: bill?.title,
    billShareToken: bill?.groupToken,
    billMode: bill?.mode,
    billTotalSatang: bill?.grandTotalSatang,
    billShares,
  };
}

export async function acceptInvite(
  actorUserId: string,
  code: string,
  billId?: string | null,
  options?: { shareId?: string | null; joinAsNew?: boolean },
): Promise<{
  friend: FriendRecord;
  billToken?: string;
  redirectTo: string;
}> {
  if (isSupabaseConfigured() && isUuid(actorUserId)) {
    return sbAcceptInvite(actorUserId, code, billId, options);
  }
  const state = getDemoState();
  const info = await getInviteInfo(code, billId, actorUserId);
  if (!info) {
    throw new Error("ไม่พบคำเชิญหรือรหัสเพื่อนไม่ถูกต้อง");
  }

  let friendRecord: FriendRecord;
  if (info.inviter.id === actorUserId) {
    const selfUser = state.users.find((u) => u.id === actorUserId)!;
    friendRecord = {
      id: "self",
      userId: selfUser.id,
      displayName: selfUser.displayName,
      avatarColor: selfUser.avatarColor,
      authProvider: selfUser.authProvider,
      friendCode: selfUser.friendCode,
      addedAt: new Date().toISOString(),
    };
  } else {
    friendRecord = (await addFriendshipByCode(actorUserId, info.code)).friend;
  }

  if (billId) {
    const bill = state.bills.find((b) => b.id === billId);
    const actor = state.users.find((u) => u.id === actorUserId);
    if (bill && actor) {
      // Owner scanning their own QR should never modify shares
      if (bill.ownerUserId === actorUserId) {
        return {
          friend: friendRecord,
          billToken: bill.groupToken,
          redirectTo: `/p/${bill.groupToken}`,
        };
      }

      // Case 1: Already linked
      const existingMine = bill.shares.find((s) => s.userId === actor.id);
      if (existingMine) {
        return {
          friend: friendRecord,
          billToken: existingMine.shareToken,
          redirectTo: `/p/${existingMine.shareToken}`,
        };
      }

      // Case 2: Explicit shareId selected (and not joinAsNew)
      const requestedShareId = options?.shareId?.trim() || null;
      if (requestedShareId && !options?.joinAsNew) {
        const targetShare = bill.shares.find((s) => s.id === requestedShareId);
        if (!targetShare) {
          throw new Error("ไม่พบรายชื่อที่เลือกในบิลนี้");
        }
        if (targetShare.userId && targetShare.userId !== actor.id) {
          throw new Error(
            "ชื่อนี้ถูกผูกกับบัญชีอื่นไปแล้ว กรุณาเลือกชื่ออื่นหรือเข้าร่วมเป็นสมาชิกใหม่",
          );
        }
        targetShare.userId = actor.id;
        bill.updatedAt = new Date().toISOString();
        return {
          friend: friendRecord,
          billToken: targetShare.shareToken,
          redirectTo: `/p/${targetShare.shareToken}`,
        };
      }

      // Case 3: Auto-claim when no shareId and not joinAsNew
      if (!options?.joinAsNew) {
        const unclaimed = bill.shares.filter((s) => !s.userId);
        const chosen =
          unclaimed.find((s) =>
            matchesUserName(s.participantName, actor.displayName),
          ) ?? (unclaimed.length === 1 ? unclaimed[0] : undefined);
        if (chosen) {
          chosen.userId = actor.id;
          bill.updatedAt = new Date().toISOString();
          return {
            friend: friendRecord,
            billToken: chosen.shareToken,
            redirectTo: `/p/${chosen.shareToken}`,
          };
        }
      }

      // Case 4: Join as new participant and recalculate splits
      const prevParticipantIds = bill.shares.map((s) => s.participantId);
      const newParticipantId = `p-${randomToken(3)}`;
      const newShareToken = randomToken(6);
      const newShare: BillShareRecord = {
        id: `share-${bill.id}-${newParticipantId}`,
        billId: bill.id,
        participantId: newParticipantId,
        participantName: actor.displayName,
        userId: actor.id,
        shareToken: newShareToken,
        subtotalSatang: 0,
        discountSatang: 0,
        serviceChargeSatang: 0,
        vatSatang: 0,
        amountSatang: 0,
        status: "UNPAID",
      };
      bill.shares.push(newShare);

      if (bill.mode === "EQUAL") {
        const recalculated = calculateSplit({
          mode: "EQUAL",
          participants: bill.shares.map((s) => ({
            id: s.participantId,
            name: s.participantName,
          })),
          totalSatang: bill.grandTotalSatang,
        });
        for (const share of bill.shares) {
          const next = recalculated.shares.find(
            (r) => r.participantId === share.participantId,
          );
          if (next) {
            share.subtotalSatang = next.subtotalSatang;
            share.amountSatang = next.totalSatang;
          }
        }
      } else if (bill.mode === "ITEMIZED" && bill.items.length > 0) {
        for (const item of bill.items) {
          const assignedToAllPrev =
            prevParticipantIds.length > 0 &&
            prevParticipantIds.every((pid) => item.assigneeIds.includes(pid));
          if (assignedToAllPrev) {
            item.assigneeIds = [...item.assigneeIds, newParticipantId];
          }
        }
        const recalculated = calculateSplit({
          mode: "ITEMIZED",
          participants: bill.shares.map((s) => ({
            id: s.participantId,
            name: s.participantName,
          })),
          items: bill.items.map((item) => ({
            id: item.id,
            name: item.name,
            priceSatang: item.priceSatang,
            quantity: item.quantity,
            assigneeIds: item.assigneeIds,
          })),
          discountSatang: bill.discountSatang,
          serviceChargePercent: bill.serviceChargePercent,
          vatPercent: bill.vatPercent,
        });
        bill.subtotalSatang = recalculated.subtotalSatang;
        bill.grandTotalSatang = recalculated.grandTotalSatang;
        for (const share of bill.shares) {
          const next = recalculated.shares.find(
            (r) => r.participantId === share.participantId,
          );
          if (next) {
            share.subtotalSatang = next.subtotalSatang;
            share.discountSatang = next.discountSatang;
            share.serviceChargeSatang = next.serviceChargeSatang;
            share.vatSatang = next.vatSatang;
            share.amountSatang = next.totalSatang;
          }
        }
      }

      syncBillSettledStatus(bill);
      return {
        friend: friendRecord,
        billToken: newShareToken,
        redirectTo: `/p/${newShareToken}`,
      };
    }
  }

  return {
    friend: friendRecord,
    redirectTo: "/",
  };
}

// ============================================================================
// Channels, Bills, Recurring Rules & Slip Verification
// ============================================================================

export async function listChannelsForUser(
  userId: string,
): Promise<PaymentChannelRecord[]> {
  if (isSupabaseConfigured() && isUuid(userId)) {
    return sbListChannelsForUser(userId);
  }
  return getDemoState().channels.filter((c) => c.ownerUserId === userId);
}

export async function listChannels(
  userId?: string,
): Promise<PaymentChannelRecord[]> {
  if (userId) return listChannelsForUser(userId);
  return getDemoState().channels;
}

export async function upsertChannel(
  input: Omit<PaymentChannelRecord, "id" | "ownerUserId"> & {
    id?: string;
    ownerUserId?: string;
  },
): Promise<PaymentChannelRecord> {
  if (isSupabaseConfigured() && input.ownerUserId && isUuid(input.ownerUserId)) {
    return sbUpsertChannel({
      id: input.id,
      ownerUserId: input.ownerUserId,
      label: input.label,
      target: input.target,
      payeeName: input.payeeName,
      bankCode: input.bankCode,
      isDefault: input.isDefault,
    });
  }
  const state = getDemoState();
  const ownerUserId = input.ownerUserId ?? "user-nut";

  if (input.isDefault) {
    state.channels.forEach((c) => {
      if (c.ownerUserId === ownerUserId) {
        c.isDefault = false;
      }
    });
  }

  if (input.id) {
    const existing = state.channels.find((c) => c.id === input.id);
    if (existing) {
      Object.assign(existing, input, { ownerUserId });
      return existing;
    }
  }

  const userChannelsCount = state.channels.filter(
    (c) => c.ownerUserId === ownerUserId,
  ).length;

  const created: PaymentChannelRecord = {
    id: `ch-${randomToken(4)}`,
    ownerUserId,
    label: input.label,
    target: input.target.replace(/\D/g, ""),
    payeeName: input.payeeName,
    bankCode: input.bankCode,
    bankAccountNo: input.bankAccountNo,
    isDefault: input.isDefault || userChannelsCount === 0,
  };
  state.channels.push(created);
  return created;
}

export async function deleteChannel(
  id: string,
  ownerUserId?: string,
): Promise<boolean> {
  if (isSupabaseConfigured() && isUuid(id)) {
    return sbDeleteChannel(id, ownerUserId);
  }
  const state = getDemoState();
  const target = state.channels.find((c) => c.id === id);
  if (!target) return false;
  const scopeOwner = ownerUserId ?? target.ownerUserId;
  const userChannels = state.channels.filter(
    (c) => c.ownerUserId === scopeOwner,
  );
  if (userChannels.length <= 1) return false;

  const idx = state.channels.findIndex((c) => c.id === id);
  if (idx === -1) return false;
  const [removed] = state.channels.splice(idx, 1);
  if (removed?.isDefault) {
    const nextDefault = state.channels.find((c) => c.ownerUserId === scopeOwner);
    if (nextDefault) nextDefault.isDefault = true;
  }
  return true;
}

export async function listBillsForUser(
  user: UserProfile,
): Promise<BillRecord[]> {
  if (isSupabaseConfigured() && isUuid(user.id)) {
    return sbListBillsForUser(user);
  }
  const state = getDemoState();
  const results: BillRecord[] = [];

  for (const bill of state.bills) {
    if (bill.ownerUserId === user.id) {
      results.push({ ...bill, direction: "OWED" });
      continue;
    }
    const isParticipant = bill.shares.some(
      (s) =>
        s.userId === user.id ||
        matchesUserName(s.participantName, user.displayName),
    );
    if (isParticipant) {
      results.push({ ...bill, direction: "OWING" });
    }
  }

  return results.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export async function listBills(user?: UserProfile | null): Promise<BillRecord[]> {
  if (user) return listBillsForUser(user);
  return [...getDemoState().bills].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export async function getBillById(id: string): Promise<BillRecord | null> {
  if (isSupabaseConfigured() && isUuid(id)) {
    return sbGetBillById(id);
  }
  const state = getDemoState();
  return state.bills.find((b) => b.id === id) ?? null;
}

export async function deleteBill(
  id: string,
  actorUserId: string,
): Promise<{ ok: boolean; status: number; error?: string }> {
  if (isSupabaseConfigured() && isUuid(id)) {
    return sbDeleteBill(id, actorUserId);
  }
  const state = getDemoState();
  const idx = state.bills.findIndex((b) => b.id === id);
  if (idx === -1) {
    return { ok: false, status: 404, error: "ไม่พบบิลที่ต้องการลบ" };
  }
  const bill = state.bills[idx]!;
  if (bill.ownerUserId !== actorUserId) {
    return {
      ok: false,
      status: 403,
      error: "เฉพาะเจ้าของบิลเท่านั้นที่สามารถลบบิลนี้ได้",
    };
  }
  state.bills.splice(idx, 1);
  return { ok: true, status: 200 };
}

export async function getBillByToken(token: string): Promise<{
  bill: BillRecord;
  focusedShareId: string | null;
} | null> {
  if (isSupabaseConfigured()) {
    const sbMatch = await sbGetBillByToken(token);
    if (sbMatch) return sbMatch;
  }
  const state = getDemoState();
  const byGroup = state.bills.find((b) => b.groupToken === token);
  if (byGroup) {
    return { bill: byGroup, focusedShareId: null };
  }

  for (const bill of state.bills) {
    const share = bill.shares.find((s) => s.shareToken === token);
    if (share) {
      return { bill, focusedShareId: share.id };
    }
  }

  return null;
}

export interface CreateBillInput {
  ownerUserId?: string;
  title: string;
  mode: SplitMode;
  paymentChannelId?: string;
  promptPayTarget?: string;
  payeeName?: string;
  bankCode?: ChannelLogoCode;
  bankAccountNo?: string;
  participants: BillParticipantInput[];
  totalSatang?: number;
  items?: BillItemInput[];
  discountSatang?: number;
  serviceChargePercent?: number;
  vatPercent?: number;
  isRecurring?: boolean;
  recurringRuleId?: string;
}

function resolveParticipantUserId(
  state: DemoMemoryState,
  participantName: string,
): string | undefined {
  const found = state.users.find((u) =>
    matchesUserName(participantName, u.displayName),
  );
  return found?.id;
}

export async function createBill(input: CreateBillInput): Promise<BillRecord> {
  if (
    isSupabaseConfigured() &&
    input.ownerUserId &&
    isUuid(input.ownerUserId)
  ) {
    return sbCreateBill(input);
  }
  const state = getDemoState();
  const ownerUserId = input.ownerUserId ?? "user-nut";
  const userChannels = await listChannelsForUser(ownerUserId);
  const channel =
    state.channels.find((c) => c.id === input.paymentChannelId) ??
    userChannels.find((c) => c.isDefault) ??
    userChannels[0] ??
    state.channels[0]!;

  const splitResult = calculateSplit({
    mode: input.mode,
    participants: input.participants,
    totalSatang: input.totalSatang,
    items: input.items,
    discountSatang: input.discountSatang ?? 0,
    serviceChargePercent: input.serviceChargePercent ?? 0,
    vatPercent: input.vatPercent ?? 0,
  });

  const billId = `bill-${randomToken(4)}`;
  const now = new Date().toISOString();

  const bill: BillRecord = {
    id: billId,
    ownerUserId,
    direction: "OWED",
    title: input.title,
    mode: input.mode,
    status: "OPEN",
    groupToken: randomToken(8),
    paymentChannelId: channel.id,
    promptPayTarget: (input.promptPayTarget ?? channel.target).replace(/\D/g, ""),
    payeeName: input.payeeName ?? channel.payeeName,
    bankCode: input.bankCode ?? channel.bankCode,
    bankAccountNo: input.bankAccountNo ?? channel.bankAccountNo,
    subtotalSatang: splitResult.subtotalSatang,
    discountSatang: splitResult.discountSatang,
    serviceChargePercent: input.serviceChargePercent ?? 0,
    vatPercent: input.vatPercent ?? 0,
    grandTotalSatang: splitResult.grandTotalSatang,
    isRecurring: input.isRecurring,
    recurringRuleId: input.recurringRuleId,
    createdAt: now,
    updatedAt: now,
    items: (input.items ?? []).map((item) => ({
      ...item,
      billId,
    })),
    shares: splitResult.shares.map((s) => {
      const pInput = input.participants.find((p) => p.id === s.participantId);
      const matchedUserId =
        pInput?.userId ?? resolveParticipantUserId(state, s.name);
      const isOwnerShare =
        Boolean(matchedUserId && matchedUserId === ownerUserId) ||
        Boolean(
          !matchedUserId &&
            input.ownerUserId &&
            pInput?.userId === input.ownerUserId,
        );
      return {
        id: `share-${billId}-${s.participantId}`,
        billId,
        participantId: s.participantId,
        participantName: s.name,
        userId: matchedUserId,
        shareToken: randomToken(6),
        subtotalSatang: s.subtotalSatang,
        discountSatang: s.discountSatang,
        serviceChargeSatang: s.serviceChargeSatang,
        vatSatang: s.vatSatang,
        amountSatang: s.totalSatang,
        status: isOwnerShare ? "PAID" : "UNPAID",
        ...(isOwnerShare ? { paidAt: now } : {}),
      };
    }),
  };

  const supabase = getSupabaseAdmin();
  if (supabase) {
    void supabase;
  }

  state.bills.unshift(bill);
  return bill;
}

export async function updateBill(
  id: string,
  patch: { status?: "DRAFT" | "OPEN" | "SETTLED"; title?: string },
): Promise<BillRecord | null> {
  if (isSupabaseConfigured() && isUuid(id)) {
    return sbUpdateBill(id, patch);
  }
  const bill = await getBillById(id);
  if (!bill) return null;
  if (patch.status) bill.status = patch.status;
  if (patch.title) bill.title = patch.title;
  bill.updatedAt = new Date().toISOString();
  return bill;
}

function syncBillSettledStatus(bill: BillRecord): void {
  const allPaid =
    bill.shares.length > 0 && bill.shares.every((s) => s.status === "PAID");
  bill.status = allPaid ? "SETTLED" : "OPEN";
  bill.updatedAt = new Date().toISOString();
}

export async function claimShareForUser(
  billId: string,
  shareId: string,
  actorUserId: string,
): Promise<{ ok: boolean; status: number; bill?: BillRecord; error?: string }> {
  if (isSupabaseConfigured() && isUuid(billId)) {
    return sbClaimShareForUser(billId, shareId, actorUserId);
  }
  const bill = await getBillById(billId);
  if (!bill) {
    return { ok: false, status: 404, error: "ไม่พบบิลนี้" };
  }
  if (bill.ownerUserId === actorUserId) {
    return { ok: true, status: 200, bill };
  }
  const target = bill.shares.find((s) => s.id === shareId);
  if (!target) {
    return { ok: false, status: 404, error: "ไม่พบรายชื่อนี้ในบิล" };
  }
  const alreadyMine = bill.shares.find((s) => s.userId === actorUserId);
  if (alreadyMine && alreadyMine.id !== shareId) {
    return {
      ok: false,
      status: 400,
      error: "บัญชีของคุณผูกกับรายชื่ออื่นในบิลนี้แล้ว",
    };
  }
  if (target.userId && target.userId !== actorUserId) {
    return {
      ok: false,
      status: 409,
      error: "ชื่อนี้ถูกผูกกับบัญชีอื่นไปแล้ว",
    };
  }
  target.userId = actorUserId;
  bill.updatedAt = new Date().toISOString();
  return { ok: true, status: 200, bill };
}

export async function claimShareItems(
  billId: string,
  participantId: string,
  itemIds: string[],
): Promise<BillRecord | null> {
  if (isSupabaseConfigured() && isUuid(billId)) {
    return sbClaimShareItems(billId, participantId, itemIds);
  }
  const bill = await getBillById(billId);
  if (!bill || bill.mode !== "ITEMIZED") return null;

  const selectedSet = new Set(itemIds);
  for (const item of bill.items) {
    const hasParticipant = item.assigneeIds.includes(participantId);
    const shouldHave = selectedSet.has(item.id);
    if (shouldHave && !hasParticipant) {
      item.assigneeIds = [...item.assigneeIds, participantId];
    } else if (!shouldHave && hasParticipant && item.assigneeIds.length > 1) {
      item.assigneeIds = item.assigneeIds.filter((id) => id !== participantId);
    }
  }

  const participants: BillParticipantInput[] = bill.shares.map((s) => ({
    id: s.participantId,
    name: s.participantName,
  }));
  const recalculated = calculateSplit({
    mode: "ITEMIZED",
    participants,
    items: bill.items.map((item) => ({
      id: item.id,
      name: item.name,
      priceSatang: item.priceSatang,
      quantity: item.quantity,
      assigneeIds: item.assigneeIds,
    })),
    discountSatang: bill.discountSatang,
    serviceChargePercent: bill.serviceChargePercent,
    vatPercent: bill.vatPercent,
  });

  bill.subtotalSatang = recalculated.subtotalSatang;
  bill.grandTotalSatang = recalculated.grandTotalSatang;

  for (const share of bill.shares) {
    const next = recalculated.shares.find(
      (s) => s.participantId === share.participantId,
    );
    if (next) {
      share.subtotalSatang = next.subtotalSatang;
      share.discountSatang = next.discountSatang;
      share.serviceChargeSatang = next.serviceChargeSatang;
      share.vatSatang = next.vatSatang;
      share.amountSatang = next.totalSatang;
    }
  }

  bill.updatedAt = new Date().toISOString();
  return bill;
}

export async function setSharePaidStatus(
  billId: string,
  shareId: string,
  status: ShareStatus,
): Promise<BillRecord | null> {
  if (isSupabaseConfigured() && isUuid(billId)) {
    return sbSetSharePaidStatus(billId, shareId, status);
  }
  const bill = await getBillById(billId);
  if (!bill) return null;
  const share = bill.shares.find((s) => s.id === shareId);
  if (!share) return null;

  share.status = status;
  share.paidAt = status === "PAID" ? new Date().toISOString() : undefined;
  if (status === "PAID" && share.slipVerification?.status === "PENDING_MANUAL") {
    share.slipVerification.status = "VERIFIED";
    share.slipVerification.message = "โฮสต์อนุมัติสลิปด้วยตนเองแล้ว";
  }

  syncBillSettledStatus(bill);
  return bill;
}

export async function checkAndIncrementQuota(
  service: "gemini" | "slipok",
  dailyLimit: number,
): Promise<{ allowed: boolean; used: number; limit: number }> {
  const state = getDemoState();
  const today = todayKey();
  if (state.quota.dateKey !== today) {
    state.quota = { dateKey: today, gemini: 0, slipok: 0 };
  }

  const current = state.quota[service];
  if (current >= dailyLimit) {
    return { allowed: false, used: current, limit: dailyLimit };
  }
  state.quota[service] = current + 1;
  return { allowed: true, used: current + 1, limit: dailyLimit };
}

export async function verifySlipForShare(params: {
  billShareId: string;
  qrPayload?: string;
  amountSatang?: number;
  slipImagePreview?: string;
  actorUserId?: string;
}): Promise<{
  verification: SlipVerificationRecord | null;
  bill: BillRecord | null;
  share: BillShareRecord | null;
  status?: number;
  error?: string;
}> {
  if (isSupabaseConfigured() && isUuid(params.billShareId)) {
    return sbVerifySlipForShare(params);
  }
  const state = getDemoState();
  let targetBill: BillRecord | null = null;
  let targetShare: BillShareRecord | null = null;

  for (const bill of state.bills) {
    const found = bill.shares.find((s) => s.id === params.billShareId);
    if (found) {
      targetBill = bill;
      targetShare = found;
      break;
    }
  }

  if (
    params.actorUserId &&
    targetBill?.ownerUserId &&
    params.actorUserId === targetBill.ownerUserId
  ) {
    return {
      verification: null,
      bill: null,
      share: null,
      status: 403,
      error: "เจ้าของบิลไม่สามารถอัปโหลดสลิปเพื่อโอนเงินเข้าบิลของตัวเองได้",
    };
  }

  if (
    targetBill &&
    targetShare &&
    params.actorUserId &&
    targetBill.ownerUserId !== params.actorUserId &&
    !targetShare.userId &&
    !targetBill.shares.some((s) => s.userId === params.actorUserId)
  ) {
    targetShare.userId = params.actorUserId;
  }

  const now = new Date().toISOString();
  const rawQr = params.qrPayload?.trim() ?? "";

  if (rawQr.length > 0) {
    const parsed = parseBotSlipQr(rawQr);
    if (parsed.valid && parsed.transRef) {
      if (state.usedTransRefs.has(parsed.transRef)) {
        const dupRecord: SlipVerificationRecord = {
          id: `slip-${randomToken(4)}`,
          billShareId: params.billShareId,
          billId: targetBill?.id ?? "unknown",
          transRef: parsed.transRef,
          sendingBankCode: parsed.sendingBankCode,
          sendingBankName: parsed.sendingBankName,
          status: "DUPLICATE_REJECTED",
          tier: "TIER1_MINI_QR",
          message: `สลิปซ้ำ! เลขอ้างอิง ${parsed.transRef} เคยถูกใช้ตรวจสอบแล้ว`,
          createdAt: now,
          slipImagePreview: params.slipImagePreview,
        };
        state.verifications.unshift(dupRecord);
        return {
          verification: dupRecord,
          bill: targetBill,
          share: targetShare,
        };
      }

      let tier: SlipVerificationRecord["tier"] = "TIER1_MINI_QR";
      let tierMessage = `ตรวจ BOT Mini-QR สำเร็จ (${parsed.sendingBankName ?? parsed.sendingBankCode ?? "Bank"})`;

      const slipOkKey = process.env.SLIPOK_API_KEY?.trim();
      const slipOkBranch = process.env.SLIPOK_BRANCH_ID?.trim();
      if (slipOkKey && slipOkBranch) {
        const quota = await checkAndIncrementQuota("slipok", 50);
        if (quota.allowed) {
          try {
            const resp = await fetch(
              `https://api.slipok.com/api/line/apikey/${slipOkBranch}`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "x-authorization": slipOkKey,
                },
                body: JSON.stringify({ data: rawQr }),
              },
            );
            if (resp.ok) {
              tier = "TIER2_SLIPOK";
              tierMessage = `ยืนยันผ่าน SlipOK API + BOT Mini-QR สำเร็จ (${parsed.sendingBankName ?? "Bank"})`;
            }
          } catch {
            // Fallback to Tier 1 BOT Mini-QR
          }
        }
      }

      state.usedTransRefs.add(parsed.transRef);

      const verifiedRecord: SlipVerificationRecord = {
        id: `slip-${randomToken(4)}`,
        billShareId: params.billShareId,
        billId: targetBill?.id ?? "unknown",
        transRef: parsed.transRef,
        sendingBankCode: parsed.sendingBankCode,
        sendingBankName: parsed.sendingBankName,
        status: "VERIFIED",
        tier,
        message: tierMessage,
        createdAt: now,
        slipImagePreview: params.slipImagePreview,
      };
      state.verifications.unshift(verifiedRecord);

      if (targetBill && targetShare) {
        targetShare.status = "PAID";
        targetShare.paidAt = now;
        targetShare.slipVerification = verifiedRecord;
        syncBillSettledStatus(targetBill);
      }

      return {
        verification: verifiedRecord,
        bill: targetBill,
        share: targetShare,
      };
    }
  }

  const manualRecord: SlipVerificationRecord = {
    id: `slip-${randomToken(4)}`,
    billShareId: params.billShareId,
    billId: targetBill?.id ?? "unknown",
    transRef: null,
    sendingBankCode: null,
    sendingBankName: null,
    status: "PENDING_MANUAL",
    tier: "MANUAL",
    message:
      "ไม่พบ BOT Mini-QR ในรูปสลิป ระบบส่งให้โฮสต์ตรวจสอบและกดอนุมัติแล้ว",
    createdAt: now,
    slipImagePreview: params.slipImagePreview,
  };
  state.verifications.unshift(manualRecord);

  if (targetBill && targetShare) {
    targetShare.status = "PENDING_VERIFY";
    targetShare.slipVerification = manualRecord;
    targetBill.updatedAt = now;
  }

  return {
    verification: manualRecord,
    bill: targetBill,
    share: targetShare,
  };
}

export async function listRecurringRulesForUser(
  userId: string,
): Promise<RecurringRuleRecord[]> {
  if (isSupabaseConfigured() && isUuid(userId)) {
    return sbListRecurringRulesForUser(userId);
  }
  return getDemoState().recurringRules.filter((r) => r.ownerUserId === userId);
}

export async function listRecurringRules(
  userId?: string,
): Promise<RecurringRuleRecord[]> {
  if (userId) return listRecurringRulesForUser(userId);
  return getDemoState().recurringRules;
}

export async function createRecurringRule(
  input: Omit<
    RecurringRuleRecord,
    "id" | "nextRunDate" | "active" | "items" | "ownerUserId"
  > & {
    ownerUserId?: string;
    items?: RecurringRuleItemInput[];
  },
): Promise<RecurringRuleRecord> {
  if (
    isSupabaseConfigured() &&
    input.ownerUserId &&
    isUuid(input.ownerUserId)
  ) {
    return sbCreateRecurringRule({
      ...input,
      ownerUserId: input.ownerUserId,
    });
  }
  const state = getDemoState();
  const nextDate = new Date();
  nextDate.setMonth(nextDate.getMonth() + 1);
  nextDate.setDate(Math.min(Math.max(input.dayOfMonth, 1), 28));

  const items: RecurringRuleItemInput[] =
    input.items && input.items.length > 0
      ? input.items
      : [
          {
            id: `item-${randomToken(3)}`,
            name: input.title,
            pricingMode: input.ruleType,
            fixedAmountSatang:
              input.ruleType === "FIXED" ? input.amountSatang : undefined,
            lastAmountSatang:
              input.ruleType === "VARIABLE" ? input.amountSatang : undefined,
            splitMode: "EQUAL",
          },
        ];

  const hasVariable = items.some((i) => i.pricingMode === "VARIABLE");
  const totalSatang = items.reduce(
    (sum, i) =>
      sum +
      (i.pricingMode === "FIXED"
        ? (i.fixedAmountSatang ?? 0)
        : (i.lastAmountSatang ?? 0)),
    0,
  );

  const rule: RecurringRuleRecord = {
    ...input,
    ownerUserId: input.ownerUserId ?? "user-nut",
    ruleType: hasVariable ? "VARIABLE" : input.ruleType,
    amountSatang: totalSatang > 0 ? totalSatang : input.amountSatang,
    items,
    id: `rule-${randomToken(4)}`,
    active: true,
    nextRunDate: nextDate.toISOString().slice(0, 10),
  };
  state.recurringRules.unshift(rule);
  return rule;
}

export async function updateRecurringRule(
  id: string,
  patch: Partial<Omit<RecurringRuleRecord, "id">>,
): Promise<RecurringRuleRecord | null> {
  if (isSupabaseConfigured() && isUuid(id)) {
    return sbUpdateRecurringRule(id, patch);
  }
  const rule = getDemoState().recurringRules.find((r) => r.id === id);
  if (!rule) return null;

  if (patch.title !== undefined) rule.title = patch.title;
  if (patch.serviceId !== undefined) rule.serviceId = patch.serviceId;
  if (patch.bankCode !== undefined) rule.bankCode = patch.bankCode;
  if (patch.dayOfMonth !== undefined) rule.dayOfMonth = patch.dayOfMonth;
  if (patch.paymentChannelId !== undefined)
    rule.paymentChannelId = patch.paymentChannelId;
  if (patch.participants !== undefined) rule.participants = patch.participants;
  if (patch.active !== undefined) rule.active = patch.active;

  if (patch.items !== undefined && patch.items.length > 0) {
    rule.items = patch.items;
    rule.ruleType = patch.items.some((i) => i.pricingMode === "VARIABLE")
      ? "VARIABLE"
      : "FIXED";
    rule.amountSatang = patch.items.reduce(
      (sum, i) =>
        sum +
        (i.pricingMode === "FIXED"
          ? (i.fixedAmountSatang ?? 0)
          : (i.lastAmountSatang ?? 0)),
      0,
    );
  } else if (patch.amountSatang !== undefined) {
    rule.amountSatang = patch.amountSatang;
  }

  return rule;
}

export async function deleteRecurringRule(id: string): Promise<boolean> {
  if (isSupabaseConfigured() && isUuid(id)) {
    return sbDeleteRecurringRule(id);
  }
  const state = getDemoState();
  const idx = state.recurringRules.findIndex((r) => r.id === id);
  if (idx === -1) return false;
  state.recurringRules.splice(idx, 1);
  return true;
}

export async function toggleRecurringRule(
  id: string,
): Promise<RecurringRuleRecord | null> {
  if (isSupabaseConfigured() && isUuid(id)) {
    return sbToggleRecurringRule(id);
  }
  const rule = getDemoState().recurringRules.find((r) => r.id === id);
  if (!rule) return null;
  rule.active = !rule.active;
  return rule;
}

export async function triggerRecurringRuleNow(
  id: string,
  options?: {
    itemAmounts?: Record<string, number>;
    oneTimeItems?: RecurringOneTimeItemInput[];
  },
): Promise<BillRecord | null> {
  if (isSupabaseConfigured() && isUuid(id)) {
    return sbTriggerRecurringRuleNow(id, options);
  }
  const state = getDemoState();
  const rule = state.recurringRules.find((r) => r.id === id);
  if (!rule) return null;

  const userChannels = await listChannelsForUser(rule.ownerUserId);
  const channel =
    state.channels.find((c) => c.id === rule.paymentChannelId) ??
    userChannels.find((c) => c.isDefault) ??
    userChannels[0] ??
    state.channels[0]!;

  const calc = calculateRecurringMonthlyBill({
    participants: rule.participants,
    items: rule.items,
    actualAmountsByItemId: options?.itemAmounts,
    oneTimeItems: options?.oneTimeItems,
  });

  for (const item of rule.items) {
    const calculatedItem = calc.items.find((c) => c.id === item.id);
    if (calculatedItem && item.pricingMode === "VARIABLE") {
      item.lastAmountSatang = calculatedItem.actualAmountSatang;
    }
  }
  rule.amountSatang = calc.grandTotalSatang;
  rule.lastRunDate = todayKey();

  const billId = `bill-${randomToken(4)}`;
  const now = new Date().toISOString();
  const monthLabel = new Date().toLocaleDateString("th-TH", {
    month: "short",
    year: "numeric",
  });

  const bill: BillRecord = {
    id: billId,
    ownerUserId: rule.ownerUserId,
    direction: "OWED",
    title: `${rule.title} (${monthLabel})`,
    mode: "ITEMIZED",
    status: "OPEN",
    groupToken: randomToken(8),
    paymentChannelId: channel.id,
    promptPayTarget: channel.target,
    payeeName: channel.payeeName,
    bankCode: rule.bankCode ?? channel.bankCode,
    bankAccountNo: channel.bankAccountNo,
    subtotalSatang: calc.grandTotalSatang,
    discountSatang: 0,
    serviceChargePercent: 0,
    vatPercent: 0,
    grandTotalSatang: calc.grandTotalSatang,
    isRecurring: true,
    recurringRuleId: rule.id,
    createdAt: now,
    updatedAt: now,
    items: calc.items.map((item) => ({
      id: item.id,
      billId,
      name: item.name,
      priceSatang: item.actualAmountSatang,
      quantity: 1,
      assigneeIds: Object.entries(item.sharesByParticipantId)
        .filter(([, amt]) => amt > 0)
        .map(([pid]) => pid),
    })),
    shares: calc.shares.map((s) => ({
      id: `share-${billId}-${s.participantId}`,
      billId,
      participantId: s.participantId,
      participantName: s.name,
      userId: resolveParticipantUserId(state, s.name),
      shareToken: randomToken(6),
      subtotalSatang: s.totalSatang,
      discountSatang: 0,
      serviceChargeSatang: 0,
      vatSatang: 0,
      amountSatang: s.totalSatang,
      status: "UNPAID",
    })),
  };

  state.bills.unshift(bill);
  return bill;
}

export async function recordWebhookPayment(params: {
  billShareId?: string;
  shareToken?: string;
  amountSatang?: number;
  transRef: string;
  sendingBankCode?: string;
  provider: string;
  rawPayload: unknown;
}): Promise<{
  ok: boolean;
  alreadyProcessed?: boolean;
  statusCode: number;
  status?: "PAID";
  billId?: string;
  billShareId?: string;
  billStatus?: string;
  transRef?: string;
  error?: string;
}> {
  if (isSupabaseConfigured()) {
    const sbResult = await sbRecordWebhookPayment(params);
    if (sbResult.ok || sbResult.statusCode !== 404) {
      return sbResult;
    }
  }

  const state = getDemoState();
  if (state.usedTransRefs.has(params.transRef)) {
    return {
      ok: true,
      alreadyProcessed: true,
      statusCode: 200,
      transRef: params.transRef,
    };
  }

  let targetBill: BillRecord | null = null;
  let targetShare: BillShareRecord | null = null;

  for (const bill of state.bills) {
    const found = bill.shares.find(
      (s) =>
        (params.billShareId && s.id === params.billShareId) ||
        (params.shareToken && s.shareToken === params.shareToken),
    );
    if (found) {
      targetBill = bill;
      targetShare = found;
      break;
    }
  }

  if (!targetBill || !targetShare) {
    return { ok: false, statusCode: 404, error: "Target bill share not found" };
  }

  if (
    typeof params.amountSatang === "number" &&
    params.amountSatang < targetShare.amountSatang
  ) {
    return {
      ok: false,
      statusCode: 400,
      error: `Amount ${params.amountSatang} is less than required ${targetShare.amountSatang}`,
    };
  }

  const now = new Date().toISOString();
  state.usedTransRefs.add(params.transRef);

  const verification: SlipVerificationRecord = {
    id: `wh-${randomToken(4)}`,
    billShareId: targetShare.id,
    billId: targetBill.id,
    transRef: params.transRef,
    sendingBankCode: params.sendingBankCode ?? null,
    sendingBankName: params.provider,
    status: "VERIFIED",
    tier: "TIER2_SLIPOK",
    message: `ชำระเงินอัตโนมัติผ่าน Webhook (${params.provider})`,
    createdAt: now,
  };
  state.verifications.unshift(verification);

  targetShare.status = "PAID";
  targetShare.paidAt = now;
  targetShare.slipVerification = verification;
  syncBillSettledStatus(targetBill);

  return {
    ok: true,
    statusCode: 200,
    status: "PAID",
    billId: targetBill.id,
    billShareId: targetShare.id,
    billStatus: targetBill.status,
    transRef: params.transRef,
  };
}
