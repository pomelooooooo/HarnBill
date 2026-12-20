import {
  AVATAR_COLOR_PRESETS,
  calculateRecurringMonthlyBill,
  calculateSplit,
  detectPromptPayTargetType,
  type AppLocale,
  type AuthProvider,
  type BillItemInput,
  type BillParticipantInput,
  type ChannelLogoCode,
  type FriendRecord,
  type PromptPayTargetType,
  type RecurringOneTimeItemInput,
  type RecurringRuleItemInput,
  type RecurringServiceId,
  type ShareStatus,
  type SplitMode,
  type ThaiBankCode,
  type UserProfile,
} from '@harnbill/core';

export interface PaymentChannel {
  id: string;
  ownerUserId?: string;
  label: string;
  target: string;
  targetType: PromptPayTargetType;
  payeeName: string;
  bankCode: ChannelLogoCode;
  isDefault: boolean;
}

export interface BillShareRecord {
  id: string;
  participantId: string;
  userId?: string;
  name: string;
  amountSatang: number;
  status: ShareStatus;
  paidAt?: string;
  payToken: string;
  slipTransRef?: string;
  slipBankName?: string;
}

export interface BillRecord {
  id: string;
  ownerUserId: string;
  title: string;
  mode: SplitMode;
  status: 'OPEN' | 'SETTLED';
  totalSatang: number;
  promptPayTarget: string;
  payeeName: string;
  bankCode: ChannelLogoCode;
  createdAt: string;
  direction: 'OWED' | 'OWING';
  shares: BillShareRecord[];
  items?: BillItemInput[];
}

export interface RecurringRuleRecord {
  id: string;
  ownerUserId?: string;
  title: string;
  serviceId?: RecurringServiceId;
  bankCode: ChannelLogoCode;
  ruleType: 'FIXED' | 'VARIABLE';
  amountSatang: number;
  dayOfMonth: number;
  nextRunDate: string;
  participants: string[];
  items: RecurringRuleItemInput[];
  channelId: string;
  active: boolean;
}

export interface ReceiptOcrResponse {
  merchantName: string;
  items: Array<{ name: string; quantity: number; priceSatang: number }>;
  discountSatang: number;
  serviceChargePercent: number;
  vatPercent: number;
  totalSatang: number;
  demoMode?: boolean;
}

export interface CreateBillPayload {
  title: string;
  mode: SplitMode;
  promptPayTarget: string;
  payeeName: string;
  bankCode: ChannelLogoCode;
  participants: BillParticipantInput[];
  totalSatang?: number;
  items?: BillItemInput[];
  discountSatang?: number;
  serviceChargePercent?: number;
  vatPercent?: number;
}

export interface ToastNotice {
  id: string;
  kind: 'created' | 'deleted' | 'settled' | 'info';
  messageKey: string;
  params?: Record<string, string | number>;
  shareUrl?: string;
}

const API_BASE_URL = (process.env.EXPO_PUBLIC_API_BASE_URL ?? '').replace(/\/$/, '');

export function getWebBaseUrl(): string {
  return API_BASE_URL || 'http://localhost:3000';
}

// --- Multi-User Demo Directory & Auth State ---

interface DemoUserAccount extends UserProfile {
  password: string;
}

let demoUsers: DemoUserAccount[] = [
  {
    id: 'user-nut',
    email: 'nut@harnbill.app',
    password: '123456',
    displayName: 'นัท',
    phone: '0812345678',
    avatarColor: '#2EA63A',
    authProvider: 'google',
    friendCode: 'HB-NUT888',
    preferredLocale: 'th',
    defaultPayerBankCode: 'KBANK',
    pinEnabled: false,
    biometricEnabled: true,
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'user-mint',
    email: 'mint@harnbill.app',
    password: '123456',
    displayName: 'มิ้นท์',
    phone: '0898765432',
    avatarColor: '#0D9488',
    authProvider: 'line',
    friendCode: 'HB-MNT246',
    preferredLocale: 'th',
    defaultPayerBankCode: 'SCB',
    pinEnabled: false,
    biometricEnabled: true,
    createdAt: '2026-11-02T09:00:00.000Z',
  },
  {
    id: 'user-boss',
    email: 'boss@harnbill.app',
    password: '123456',
    displayName: 'บอส',
    phone: '0865554444',
    avatarColor: '#2563EB',
    authProvider: 'facebook',
    friendCode: 'HB-BOS777',
    preferredLocale: 'th',
    defaultPayerBankCode: 'KTB',
    pinEnabled: false,
    biometricEnabled: false,
    createdAt: '2026-11-05T10:00:00.000Z',
  },
];

let currentUserId: string | null = 'user-nut';

// Mutual friendships map: userId -> FriendRecord[]
const friendshipsByUser: Record<string, FriendRecord[]> = {
  'user-nut': [
    {
      id: 'fr-nut-mint',
      userId: 'user-mint',
      displayName: 'มิ้นท์',
      avatarColor: '#0D9488',
      authProvider: 'line',
      friendCode: 'HB-MNT246',
      addedAt: '2026-11-10T09:00:00.000Z',
    },
    {
      id: 'fr-nut-boss',
      userId: 'user-boss',
      displayName: 'บอส',
      avatarColor: '#2563EB',
      authProvider: 'facebook',
      friendCode: 'HB-BOS777',
      addedAt: '2026-11-11T09:00:00.000Z',
    },
    {
      id: 'fr-nut-ploy',
      userId: 'user-ploy',
      displayName: 'พลอย',
      avatarColor: '#DB2777',
      authProvider: 'line',
      friendCode: 'HB-PLY999',
      addedAt: '2026-11-12T09:00:00.000Z',
    },
    {
      id: 'fr-nut-james',
      userId: 'user-james',
      displayName: 'เจมส์',
      avatarColor: '#7C3AED',
      authProvider: 'google',
      friendCode: 'HB-JMS321',
      addedAt: '2026-11-13T09:00:00.000Z',
    },
  ],
  'user-mint': [
    {
      id: 'fr-mint-nut',
      userId: 'user-nut',
      displayName: 'นัท',
      avatarColor: '#2EA63A',
      authProvider: 'google',
      friendCode: 'HB-NUT888',
      addedAt: '2026-11-10T09:00:00.000Z',
    },
    {
      id: 'fr-mint-boss',
      userId: 'user-boss',
      displayName: 'บอส',
      avatarColor: '#2563EB',
      authProvider: 'facebook',
      friendCode: 'HB-BOS777',
      addedAt: '2026-11-11T09:00:00.000Z',
    },
  ],
  'user-boss': [
    {
      id: 'fr-boss-nut',
      userId: 'user-nut',
      displayName: 'นัท',
      avatarColor: '#2EA63A',
      authProvider: 'google',
      friendCode: 'HB-NUT888',
      addedAt: '2026-11-11T09:00:00.000Z',
    },
    {
      id: 'fr-boss-mint',
      userId: 'user-mint',
      displayName: 'มิ้นท์',
      avatarColor: '#0D9488',
      authProvider: 'line',
      friendCode: 'HB-MNT246',
      addedAt: '2026-11-11T09:00:00.000Z',
    },
  ],
};

let latestToast: ToastNotice | null = null;

export function pushToast(notice: Omit<ToastNotice, 'id'>): ToastNotice {
  latestToast = {
    ...notice,
    id: `toast-${Date.now()}`,
  };
  return latestToast;
}

export function getLatestToast(): ToastNotice | null {
  return latestToast;
}

export function clearLatestToast(): void {
  latestToast = null;
}

function toPublicProfile(u: DemoUserAccount): UserProfile {
  const { password: _pw, ...rest } = u;
  return rest;
}

export function getCurrentUser(): UserProfile | null {
  if (!currentUserId) return null;
  const found = demoUsers.find((u) => u.id === currentUserId);
  return found ? toPublicProfile(found) : null;
}

export function listDemoUsers(): UserProfile[] {
  return demoUsers.map(toPublicProfile);
}

export function switchDemoUser(userId: string): UserProfile | null {
  const found = demoUsers.find((u) => u.id === userId);
  if (!found) return null;
  currentUserId = found.id;
  defaultPayerBank = found.defaultPayerBankCode;
  return toPublicProfile(found);
}

export function oauthLogin(provider: Exclude<AuthProvider, 'email'>): {
  user: UserProfile;
  needsPinSetup: boolean;
} {
  const providerMap: Record<Exclude<AuthProvider, 'email'>, string> = {
    google: 'user-nut',
    line: 'user-mint',
    facebook: 'user-boss',
  };
  const targetId = providerMap[provider];
  const user = switchDemoUser(targetId) ?? toPublicProfile(demoUsers[0]!);
  return {
    user,
    needsPinSetup: !user.pinEnabled,
  };
}

export function loginWithEmail(
  email: string,
  password: string,
): { user?: UserProfile; needsPinSetup?: boolean; error?: string } {
  const cleanEmail = email.trim().toLowerCase();
  const found = demoUsers.find(
    (u) => u.email.toLowerCase() === cleanEmail && u.password === password,
  );
  if (!found) {
    return { error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง (ลอง nut@harnbill.app / 123456)' };
  }
  currentUserId = found.id;
  defaultPayerBank = found.defaultPayerBankCode;
  return {
    user: toPublicProfile(found),
    needsPinSetup: !found.pinEnabled,
  };
}

export function registerWithEmail(input: {
  displayName: string;
  email: string;
  password: string;
  preferredLocale?: AppLocale;
}): { user?: UserProfile; needsPinSetup?: boolean; error?: string } {
  const cleanEmail = input.email.trim().toLowerCase();
  if (!cleanEmail || !input.password || !input.displayName.trim()) {
    return { error: 'กรุณากรอกชื่อ อีเมล และรหัสผ่านให้ครบถ้วน' };
  }
  if (demoUsers.some((u) => u.email.toLowerCase() === cleanEmail)) {
    return { error: 'อีเมลนี้ถูกใช้งานแล้ว' };
  }
  const codeSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
  const color =
    AVATAR_COLOR_PRESETS[demoUsers.length % AVATAR_COLOR_PRESETS.length] ??
    '#2EA63A';
  const newUser: DemoUserAccount = {
    id: `user-${Date.now()}`,
    email: cleanEmail,
    password: input.password,
    displayName: input.displayName.trim(),
    avatarColor: color,
    authProvider: 'email',
    friendCode: `HB-${codeSuffix}`,
    preferredLocale: input.preferredLocale ?? 'th',
    defaultPayerBankCode: 'KBANK',
    pinEnabled: false,
    biometricEnabled: false,
    createdAt: new Date().toISOString(),
  };
  demoUsers = [...demoUsers, newUser];
  friendshipsByUser[newUser.id] = [];
  currentUserId = newUser.id;
  defaultPayerBank = newUser.defaultPayerBankCode;
  return {
    user: toPublicProfile(newUser),
    needsPinSetup: true,
  };
}

export function logout(): void {
  currentUserId = null;
}

export function updateProfile(
  patch: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'phone'
      | 'avatarColor'
      | 'defaultPayerBankCode'
      | 'preferredLocale'
      | 'pinEnabled'
      | 'biometricEnabled'
    >
  >,
): UserProfile | null {
  if (!currentUserId) return null;
  let updated: UserProfile | null = null;
  demoUsers = demoUsers.map((u) => {
    if (u.id !== currentUserId) return u;
    const next: DemoUserAccount = {
      ...u,
      ...patch,
    };
    if (patch.defaultPayerBankCode) {
      defaultPayerBank = patch.defaultPayerBankCode;
    }
    updated = toPublicProfile(next);
    return next;
  });
  return updated;
}

export function getFriends(): FriendRecord[] {
  const uid = currentUserId ?? 'user-nut';
  return [...(friendshipsByUser[uid] ?? [])];
}

export function addFriendByCode(rawCodeOrUrl: string): FriendRecord | null {
  const uid = currentUserId ?? 'user-nut';
  const match = rawCodeOrUrl.toUpperCase().match(/HB-[A-Z0-9]{4,8}/);
  const code = match ? match[0] : rawCodeOrUrl.trim().toUpperCase();
  if (!code) return null;

  // Look up in demoUsers or create a friendly external friend entry if HB-* format
  const targetUser = demoUsers.find(
    (u) => u.friendCode.toUpperCase() === code && u.id !== uid,
  );

  const existing = (friendshipsByUser[uid] ?? []).find(
    (f) => f.friendCode.toUpperCase() === code,
  );
  if (existing) return existing;

  let record: FriendRecord | null = null;
  if (targetUser) {
    record = {
      id: `fr-${Date.now()}`,
      userId: targetUser.id,
      displayName: targetUser.displayName,
      avatarColor: targetUser.avatarColor,
      authProvider: targetUser.authProvider,
      friendCode: targetUser.friendCode,
      addedAt: new Date().toISOString(),
    };
  } else if (/^HB-[A-Z0-9]{4,8}$/.test(code)) {
    record = {
      id: `fr-${Date.now()}`,
      userId: `ext-${code}`,
      displayName: `เพื่อน (${code.slice(3)})`,
      avatarColor: '#7C3AED',
      authProvider: 'line',
      friendCode: code,
      addedAt: new Date().toISOString(),
    };
  }

  if (!record) return null;
  friendshipsByUser[uid] = [...(friendshipsByUser[uid] ?? []), record];
  return record;
}

export function removeFriend(friendIdOrUserId: string): FriendRecord[] {
  const uid = currentUserId ?? 'user-nut';
  const next = (friendshipsByUser[uid] ?? []).filter(
    (f) => f.id !== friendIdOrUserId && f.userId !== friendIdOrUserId,
  );
  friendshipsByUser[uid] = next;
  return [...next];
}

// --- In-memory Demo Fallback State ---

let defaultPayerBank: ThaiBankCode = 'KBANK';

let paymentChannels: PaymentChannel[] = [
  {
    id: 'ch-1',
    ownerUserId: 'user-nut',
    label: 'พร้อมเพย์เบอร์มือถือ (หลัก)',
    target: '0812345678',
    targetType: 'MOBILE',
    payeeName: 'นัท ใจดี',
    bankCode: 'KBANK',
    isDefault: true,
  },
  {
    id: 'ch-2',
    ownerUserId: 'user-nut',
    label: 'TrueMoney Wallet',
    target: '140001234567890',
    targetType: 'EWALLET',
    payeeName: 'นัท ใจดี',
    bankCode: 'TRUEMONEY',
    isDefault: false,
  },
];

let demoBills: BillRecord[] = [
  {
    id: 'bill-shabu-01',
    ownerUserId: 'user-nut',
    title: 'ชาบูริมน้ำ ทองหล่อ',
    mode: 'EQUAL',
    status: 'OPEN',
    totalSatang: 184000,
    promptPayTarget: '0812345678',
    payeeName: 'นัท',
    bankCode: 'KBANK',
    createdAt: '2026-12-14T09:30:00.000Z',
    direction: 'OWED',
    shares: [
      {
        id: 'share-1',
        participantId: 'p1',
        userId: 'user-mint',
        name: 'มิ้นท์',
        amountSatang: 46000,
        status: 'PAID',
        paidAt: '2026-12-14T10:15:00.000Z',
        payToken: 'demo-shabu-mint',
        slipTransRef: '2026121400019283',
        slipBankName: 'SCB EASY',
      },
      {
        id: 'share-2',
        participantId: 'p2',
        userId: 'user-boss',
        name: 'บอส',
        amountSatang: 46000,
        status: 'PENDING_VERIFY',
        payToken: 'demo-shabu-boss',
        slipTransRef: '2026121400019999',
        slipBankName: 'Krungthai NEXT',
      },
      {
        id: 'share-3',
        participantId: 'p3',
        name: 'พลอย',
        amountSatang: 46000,
        status: 'UNPAID',
        payToken: 'demo-shabu-ploy',
      },
      {
        id: 'share-4',
        participantId: 'p4',
        userId: 'user-nut',
        name: 'นัท (Host)',
        amountSatang: 46000,
        status: 'PAID',
        paidAt: '2026-12-14T09:30:00.000Z',
        payToken: 'demo-shabu-nut',
      },
    ],
  },
  {
    id: 'bill-coffee-02',
    ownerUserId: 'user-boss',
    title: 'กาแฟ Specialty ออฟฟิศ',
    mode: 'ITEMIZED',
    status: 'OPEN',
    totalSatang: 29000,
    promptPayTarget: '0865554444',
    payeeName: 'บอส',
    bankCode: 'KTB',
    createdAt: '2026-12-13T14:15:00.000Z',
    direction: 'OWING',
    shares: [
      {
        id: 'share-c1',
        participantId: 'p-nut',
        userId: 'user-nut',
        name: 'นัท',
        amountSatang: 14500,
        status: 'UNPAID',
        payToken: 'demo-coffee-nut',
      },
      {
        id: 'share-c2',
        participantId: 'p-boss',
        userId: 'user-boss',
        name: 'บอส (Host)',
        amountSatang: 14500,
        status: 'PAID',
        paidAt: '2026-12-13T14:15:00.000Z',
        payToken: 'demo-coffee-boss',
      },
    ],
  },
  {
    id: 'bill-pizza-settled',
    ownerUserId: 'user-nut',
    title: 'ปาร์ตี้พิซซ่าเดือนก่อน',
    mode: 'EQUAL',
    status: 'SETTLED',
    totalSatang: 96000,
    promptPayTarget: '0812345678',
    payeeName: 'นัท',
    bankCode: 'KBANK',
    createdAt: '2026-11-28T19:00:00.000Z',
    direction: 'OWED',
    shares: [
      {
        id: 'share-pz-1',
        participantId: 'p1',
        userId: 'user-nut',
        name: 'นัท',
        amountSatang: 32000,
        status: 'PAID',
        paidAt: '2026-11-28T19:00:00.000Z',
        payToken: 'demo-pz-nut',
      },
      {
        id: 'share-pz-2',
        participantId: 'p2',
        userId: 'user-mint',
        name: 'มิ้นท์',
        amountSatang: 32000,
        status: 'PAID',
        paidAt: '2026-11-28T20:10:00.000Z',
        payToken: 'demo-pz-mint',
        slipTransRef: '2026112800088112',
        slipBankName: 'SCB EASY',
      },
      {
        id: 'share-pz-3',
        participantId: 'p3',
        userId: 'user-boss',
        name: 'บอส',
        amountSatang: 32000,
        status: 'PAID',
        paidAt: '2026-11-28T20:15:00.000Z',
        payToken: 'demo-pz-boss',
        slipTransRef: '2026112800088445',
        slipBankName: 'Krungthai NEXT',
      },
    ],
  },
];

let demoRecurringRules: RecurringRuleRecord[] = [
  {
    id: 'rec-ideo-bundle',
    ownerUserId: 'user-nut',
    title: 'บิลค่าห้อง Ideo Q (รวมน้ำไฟ)',
    serviceId: 'rent',
    bankCode: 'KBANK',
    ruleType: 'VARIABLE',
    amountSatang: 1200000,
    dayOfMonth: 1,
    nextRunDate: '2027-01-01',
    participants: ['นัท', 'เจมส์'],
    items: [
      {
        id: 'item-rent',
        name: 'ค่าเช่าห้อง',
        pricingMode: 'FIXED',
        fixedAmountSatang: 1200000,
        lastAmountSatang: 1200000,
        splitMode: 'PERCENTAGE',
        splitWeights: { 'rp-1': 60, 'rp-2': 40 },
      },
      {
        id: 'item-elec',
        name: 'ค่าไฟ (ตามบิล)',
        pricingMode: 'VARIABLE',
        lastAmountSatang: 128000,
        splitMode: 'EQUAL',
      },
      {
        id: 'item-water',
        name: 'ค่าน้ำ (ตามบิล)',
        pricingMode: 'VARIABLE',
        lastAmountSatang: 21000,
        splitMode: 'EQUAL',
      },
    ],
    channelId: 'ch-1',
    active: true,
  },
  {
    id: 'rec-netflix',
    ownerUserId: 'user-nut',
    title: 'Netflix Premium (หารตี้)',
    serviceId: 'netflix',
    bankCode: 'KBANK',
    ruleType: 'FIXED',
    amountSatang: 41900,
    dayOfMonth: 1,
    nextRunDate: '2027-01-01',
    participants: ['นัท', 'มิ้นท์', 'บอส', 'พลอย'],
    items: [
      {
        id: 'item-nf',
        name: 'Netflix Premium 4K',
        pricingMode: 'FIXED',
        fixedAmountSatang: 41900,
        lastAmountSatang: 41900,
        splitMode: 'EQUAL',
      },
    ],
    channelId: 'ch-1',
    active: true,
  },
  {
    id: 'rec-elec-home',
    ownerUserId: 'user-nut',
    title: 'ค่าไฟบ้าน',
    serviceId: 'electricity',
    bankCode: 'SCB',
    ruleType: 'VARIABLE',
    amountSatang: 0,
    dayOfMonth: 25,
    nextRunDate: '2026-12-25',
    participants: ['นัท', 'เจมส์'],
    items: [
      {
        id: 'item-home-elec',
        name: 'ค่าไฟฟ้าประจำเดือน',
        pricingMode: 'VARIABLE',
        lastAmountSatang: 165000,
        splitMode: 'EQUAL',
      },
    ],
    channelId: 'ch-1',
    active: true,
  },
];

function computeBillDirectionForUser(
  bill: BillRecord,
  user: UserProfile | null,
): BillRecord {
  if (!user) return bill;
  const isOwner = bill.ownerUserId === user.id;
  return {
    ...bill,
    direction: isOwner ? 'OWED' : 'OWING',
  };
}

function filterBillsForCurrentUser(list: BillRecord[]): BillRecord[] {
  const user = getCurrentUser();
  if (!user) return list;
  return list
    .filter(
      (b) =>
        b.ownerUserId === user.id ||
        b.shares.some(
          (s) =>
            s.userId === user.id ||
            s.name.includes(user.displayName),
        ),
    )
    .map((b) => computeBillDirectionForUser(b, user));
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 5000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function normalizeBillRecord(bill: BillRecord): BillRecord {
  return {
    ...bill,
    shares: Array.isArray(bill.shares)
      ? bill.shares.map((s) => ({
          ...s,
          paidAt: s.paidAt,
        }))
      : [],
  };
}

export async function getBills(): Promise<BillRecord[]> {
  if (API_BASE_URL) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/bills`);
      if (res.ok) {
        const data = (await res.json()) as { bills?: BillRecord[] };
        if (Array.isArray(data.bills) && data.bills.length > 0) {
          return data.bills.map(normalizeBillRecord);
        }
      }
    } catch {
      // Fallback to local demo store
    }
  }
  return filterBillsForCurrentUser(demoBills);
}

export async function getActiveBills(): Promise<BillRecord[]> {
  const all = await getBills();
  return all.filter((b) => b.status !== 'SETTLED');
}

export async function getSettledBills(): Promise<BillRecord[]> {
  const all = await getBills();
  return all.filter((b) => b.status === 'SETTLED');
}

export async function getBillById(id: string): Promise<BillRecord | null> {
  if (API_BASE_URL) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/bills/${encodeURIComponent(id)}`);
      if (res.ok) {
        const data = (await res.json()) as { bill?: BillRecord };
        if (data.bill) {
          return computeBillDirectionForUser(
            normalizeBillRecord(data.bill),
            getCurrentUser(),
          );
        }
      }
    } catch {
      // Fallback to local demo store
    }
  }
  const found = demoBills.find((b) => b.id === id) ?? null;
  return found ? computeBillDirectionForUser(found, getCurrentUser()) : null;
}

export async function createBill(payload: CreateBillPayload): Promise<BillRecord> {
  const user = getCurrentUser();
  const ownerId = user?.id ?? 'user-nut';

  if (API_BASE_URL) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/bills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json()) as { bill?: BillRecord };
        if (data.bill) {
          const normalized = normalizeBillRecord(data.bill);
          demoBills = [normalized, ...demoBills];
          pushToast({
            kind: 'created',
            messageKey: 'toast.billCreated',
            params: { title: normalized.title },
            shareUrl: `${getWebBaseUrl()}/p/${normalized.shares[0]?.payToken ?? normalized.id}`,
          });
          return normalized;
        }
      }
    } catch {
      // Fallback to local demo creation
    }
  }

  const split = calculateSplit({
    mode: payload.mode,
    participants: payload.participants,
    totalSatang: payload.totalSatang,
    items: payload.items,
    discountSatang: payload.discountSatang,
    serviceChargePercent: payload.serviceChargePercent,
    vatPercent: payload.vatPercent,
  });

  const billId = `bill-${Date.now()}`;
  const nowIso = new Date().toISOString();
  const shares: BillShareRecord[] = split.shares.map((s, idx) => {
    const matchedDemo = demoUsers.find((du) => s.name.includes(du.displayName));
    const shareUserId = idx === 0 ? ownerId : matchedDemo?.id;
    const isOwnerShare = shareUserId === ownerId;
    return {
      id: `${billId}-s-${idx + 1}`,
      participantId: s.participantId,
      userId: shareUserId,
      name: s.name,
      amountSatang: s.totalSatang,
      status: isOwnerShare ? 'PAID' : 'UNPAID',
      paidAt: isOwnerShare ? nowIso : undefined,
      payToken: `${billId}-${s.participantId}`,
    };
  });

  const allPaid = shares.every((s) => s.status === 'PAID');
  const created: BillRecord = {
    id: billId,
    ownerUserId: ownerId,
    title: payload.title,
    mode: payload.mode,
    status: allPaid ? 'SETTLED' : 'OPEN',
    totalSatang: split.grandTotalSatang,
    promptPayTarget: payload.promptPayTarget,
    payeeName: payload.payeeName,
    bankCode: payload.bankCode,
    createdAt: new Date().toISOString(),
    direction: 'OWED',
    items: payload.items,
    shares,
  };

  demoBills = [created, ...demoBills];
  pushToast({
    kind: 'created',
    messageKey: 'toast.billCreated',
    params: { title: created.title },
    shareUrl: `${getWebBaseUrl()}/p/${created.shares[1]?.payToken ?? created.shares[0]?.payToken ?? created.id}`,
  });
  return created;
}

export async function deleteBill(
  billId: string,
): Promise<{ ok: boolean; error?: string }> {
  const user = getCurrentUser();
  const target = demoBills.find((b) => b.id === billId);
  if (!target) {
    return { ok: false, error: 'ไม่พบบิลนี้' };
  }
  if (user && target.ownerUserId !== user.id) {
    return { ok: false, error: 'เฉพาะเจ้าของบิลเท่านั้นที่สามารถลบบิลได้' };
  }

  if (API_BASE_URL) {
    try {
      await fetchWithTimeout(`${API_BASE_URL}/api/bills/${encodeURIComponent(billId)}`, {
        method: 'DELETE',
      });
    } catch {
      // Proceed with local removal
    }
  }

  demoBills = demoBills.filter((b) => b.id !== billId);
  pushToast({
    kind: 'deleted',
    messageKey: 'toast.billDeleted',
  });
  return { ok: true };
}

export async function markSharePaid(
  billId: string,
  shareId: string,
): Promise<BillRecord | null> {
  if (API_BASE_URL) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/bills/${encodeURIComponent(billId)}/shares`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shareId, status: 'PAID' }),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as { bill?: BillRecord };
        if (data.bill) {
          const normalized = normalizeBillRecord(data.bill);
          demoBills = demoBills.map((b) => (b.id === billId ? normalized : b));
          return normalized;
        }
      }
    } catch {
      // Fallback to local update
    }
  }

  let becameSettledTitle: string | null = null;
  const nowIso = new Date().toISOString();
  demoBills = demoBills.map((bill) => {
    if (bill.id !== billId) return bill;
    const nextShares = bill.shares.map((s) =>
      s.id === shareId
        ? {
            ...s,
            status: 'PAID' as const,
            paidAt: s.paidAt ?? nowIso,
            slipTransRef:
              s.slipTransRef ?? `HB${Date.now().toString().slice(-8)}`,
          }
        : s,
    );
    const allPaid = nextShares.every((s) => s.status === 'PAID');
    if (allPaid && bill.status !== 'SETTLED') {
      becameSettledTitle = bill.title;
    }
    return {
      ...bill,
      status: allPaid ? 'SETTLED' : 'OPEN',
      shares: nextShares,
    };
  });

  if (becameSettledTitle) {
    pushToast({
      kind: 'settled',
      messageKey: 'toast.settledArchived',
      params: { title: becameSettledTitle },
    });
  }

  const found = demoBills.find((b) => b.id === billId) ?? null;
  return found ? computeBillDirectionForUser(found, getCurrentUser()) : null;
}

export async function ocrReceipt(
  imageUri: string,
  base64?: string | null,
): Promise<ReceiptOcrResponse> {
  if (API_BASE_URL && base64) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/ocr/receipt`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: base64,
            mimeType: 'image/jpeg',
            imageUri,
          }),
        },
        12000,
      );
      if (res.ok) {
        const data = (await res.json()) as ReceiptOcrResponse;
        if (Array.isArray(data.items) && data.items.length > 0) {
          return data;
        }
      }
    } catch {
      // Fallback to demo OCR response
    }
  }

  return {
    merchantName: 'Mo-Mo-Paradise (Demo OCR)',
    items: [
      { name: 'All-You-Can-Eat Shabu x3', quantity: 3, priceSatang: 59900 },
      { name: 'Wagyu Upgrade', quantity: 1, priceSatang: 25000 },
      { name: 'Green Tea Pitcher', quantity: 1, priceSatang: 12000 },
    ],
    discountSatang: 10000,
    serviceChargePercent: 10,
    vatPercent: 7,
    totalSatang: 243652,
    demoMode: true,
  };
}

// --- Payment Channels & Default Bank ---

export function getPaymentChannels(): PaymentChannel[] {
  return [...paymentChannels];
}

export function addPaymentChannel(input: {
  label: string;
  target: string;
  payeeName: string;
  bankCode: ChannelLogoCode;
}): PaymentChannel {
  const cleanDigits = input.target.replace(/\D/g, '');
  const targetType = detectPromptPayTargetType(cleanDigits);
  const next: PaymentChannel = {
    id: `ch-${Date.now()}`,
    ownerUserId: currentUserId ?? 'user-nut',
    label: input.label.trim() || 'PromptPay',
    target: cleanDigits,
    targetType,
    payeeName: input.payeeName.trim() || 'เจ้าของบัญชี',
    bankCode: input.bankCode,
    isDefault: paymentChannels.length === 0,
  };
  paymentChannels = [...paymentChannels, next];
  return next;
}

export function setDefaultPaymentChannel(id: string): PaymentChannel[] {
  paymentChannels = paymentChannels.map((ch) => ({
    ...ch,
    isDefault: ch.id === id,
  }));
  return [...paymentChannels];
}

export function removePaymentChannel(id: string): PaymentChannel[] {
  const remaining = paymentChannels.filter((ch) => ch.id !== id);
  if (remaining.length > 0 && !remaining.some((ch) => ch.isDefault)) {
    const first = remaining[0];
    if (first) {
      remaining[0] = { ...first, isDefault: true };
    }
  }
  paymentChannels = remaining;
  return [...paymentChannels];
}

export function getDefaultPayerBank(): ThaiBankCode {
  return getCurrentUser()?.defaultPayerBankCode ?? defaultPayerBank;
}

export function setDefaultPayerBank(code: ThaiBankCode): void {
  defaultPayerBank = code;
  updateProfile({ defaultPayerBankCode: code });
}

// --- Recurring Rules ---

export function getRecurringRules(): RecurringRuleRecord[] {
  return [...demoRecurringRules];
}

export function createRecurringRule(input: {
  title: string;
  serviceId?: RecurringServiceId;
  bankCode?: ChannelLogoCode;
  ruleType: 'FIXED' | 'VARIABLE';
  amountSatang: number;
  dayOfMonth: number;
  participants: string[];
  items?: RecurringRuleItemInput[];
  channelId: string;
}): RecurringRuleRecord {
  const clampedDay = Math.min(28, Math.max(1, input.dayOfMonth));
  const paddedDay = String(clampedDay).padStart(2, '0');
  const items: RecurringRuleItemInput[] =
    input.items && input.items.length > 0
      ? input.items
      : [
          {
            id: `item-${Date.now()}`,
            name: input.title.trim(),
            pricingMode: input.ruleType,
            fixedAmountSatang:
              input.ruleType === 'FIXED' ? input.amountSatang : undefined,
            lastAmountSatang:
              input.amountSatang > 0 ? input.amountSatang : undefined,
            splitMode: 'EQUAL',
          },
        ];
  const hasVariable = items.some((it) => it.pricingMode === 'VARIABLE');
  const fixedTotal = items.reduce(
    (sum, it) => sum + (it.pricingMode === 'FIXED' ? it.fixedAmountSatang ?? 0 : 0),
    0,
  );

  const rule: RecurringRuleRecord = {
    id: `rec-${Date.now()}`,
    ownerUserId: currentUserId ?? 'user-nut',
    title: input.title.trim(),
    serviceId: input.serviceId,
    bankCode: input.bankCode ?? defaultPayerBank,
    ruleType: hasVariable ? 'VARIABLE' : 'FIXED',
    amountSatang: fixedTotal,
    dayOfMonth: clampedDay,
    nextRunDate: `2027-01-${paddedDay}`,
    participants: input.participants,
    items,
    channelId: input.channelId,
    active: true,
  };
  demoRecurringRules = [rule, ...demoRecurringRules];
  return rule;
}

export function updateRecurringRule(
  id: string,
  patch: Partial<
    Pick<
      RecurringRuleRecord,
      'title' | 'serviceId' | 'bankCode' | 'dayOfMonth' | 'participants' | 'items' | 'channelId' | 'active'
    >
  >,
): RecurringRuleRecord | null {
  let updated: RecurringRuleRecord | null = null;
  demoRecurringRules = demoRecurringRules.map((r) => {
    if (r.id !== id) return r;
    const nextItems = patch.items ?? r.items;
    const hasVariable = nextItems.some((it) => it.pricingMode === 'VARIABLE');
    const fixedTotal = nextItems.reduce(
      (sum, it) =>
        sum + (it.pricingMode === 'FIXED' ? it.fixedAmountSatang ?? 0 : 0),
      0,
    );
    const nextDay = patch.dayOfMonth
      ? Math.min(28, Math.max(1, patch.dayOfMonth))
      : r.dayOfMonth;
    updated = {
      ...r,
      ...patch,
      dayOfMonth: nextDay,
      nextRunDate: `2027-01-${String(nextDay).padStart(2, '0')}`,
      items: nextItems,
      ruleType: hasVariable ? 'VARIABLE' : 'FIXED',
      amountSatang: fixedTotal,
    };
    return updated;
  });
  return updated;
}

export function deleteRecurringRule(id: string): RecurringRuleRecord[] {
  demoRecurringRules = demoRecurringRules.filter((r) => r.id !== id);
  return [...demoRecurringRules];
}

export function toggleRecurringRule(id: string): RecurringRuleRecord[] {
  demoRecurringRules = demoRecurringRules.map((r) =>
    r.id === id ? { ...r, active: !r.active } : r,
  );
  return [...demoRecurringRules];
}

export async function triggerRecurringNow(
  id: string,
  options?: {
    itemAmounts?: Record<string, number>;
    oneTimeItems?: RecurringOneTimeItemInput[];
  },
): Promise<BillRecord | null> {
  const rule = demoRecurringRules.find((r) => r.id === id);
  if (!rule) return null;
  const channel =
    paymentChannels.find((c) => c.id === rule.channelId) ?? paymentChannels[0];
  if (!channel) return null;

  const participants: BillParticipantInput[] = rule.participants.map((name, idx) => ({
    id: `rp-${idx + 1}`,
    name,
  }));

  const calc = calculateRecurringMonthlyBill({
    participants,
    items: rule.items,
    actualAmountsByItemId: options?.itemAmounts,
    oneTimeItems: options?.oneTimeItems,
  });

  demoRecurringRules = demoRecurringRules.map((r) => {
    if (r.id !== id) return r;
    return {
      ...r,
      items: r.items.map((it) => {
        const matched = calc.items.find((ci) => ci.id === it.id);
        return matched
          ? { ...it, lastAmountSatang: matched.actualAmountSatang }
          : it;
      }),
    };
  });

  const ownerId = getCurrentUser()?.id ?? 'user-nut';
  const billId = `bill-${Date.now()}`;
  const created: BillRecord = {
    id: billId,
    ownerUserId: ownerId,
    title: `${rule.title} (รอบบิลเดือนนี้)`,
    mode: 'CUSTOM',
    status: 'OPEN',
    totalSatang: calc.grandTotalSatang,
    promptPayTarget: channel.target,
    payeeName: channel.payeeName,
    bankCode: rule.bankCode ?? channel.bankCode,
    createdAt: new Date().toISOString(),
    direction: 'OWED',
    items: calc.items.map((ci) => ({
      id: ci.id,
      name: ci.name,
      priceSatang: ci.actualAmountSatang,
      quantity: 1,
      assigneeIds: participants.map((p) => p.id),
    })),
    shares: calc.shares.map((s, idx) => ({
      id: `${billId}-s-${idx + 1}`,
      participantId: s.participantId,
      userId: idx === 0 ? ownerId : undefined,
      name: s.name,
      amountSatang: s.totalSatang,
      status: idx === 0 ? 'PAID' : 'UNPAID',
      payToken: `${billId}-${s.participantId}`,
    })),
  };

  demoBills = [created, ...demoBills];
  pushToast({
    kind: 'created',
    messageKey: 'toast.billCreated',
    params: { title: created.title },
    shareUrl: `${getWebBaseUrl()}/p/${created.shares[0]?.payToken ?? created.id}`,
  });
  return created;
}
