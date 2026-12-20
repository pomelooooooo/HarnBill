export type SplitMode = 'EQUAL' | 'ITEMIZED' | 'CUSTOM';

export type PromptPayTargetType = 'MOBILE' | 'NATIONAL_ID' | 'EWALLET';

export type ThaiBankCode =
  | 'KBANK'
  | 'SCB'
  | 'MAKE'
  | 'KTB'
  | 'BAY'
  | 'BBL'
  | 'TTB'
  | 'GSB'
  | 'TRUEMONEY';

export type BankCode = ThaiBankCode;

export type ChannelLogoCode = ThaiBankCode | 'PROMPTPAY';

export type AuthProvider = 'email' | 'google' | 'line' | 'facebook';

export type AppLocale = 'th' | 'en';

export type NudgeTone = 'polite' | 'friendly' | 'bot';

export type ShareStatus = 'UNPAID' | 'PENDING_VERIFY' | 'PAID';

export interface BillParticipantInput {
  id: string;
  name: string;
  userId?: string;
  customAmountSatang?: number;
}

export interface BillItemInput {
  id: string;
  name: string;
  priceSatang: number;
  quantity: number;
  assigneeIds: string[];
}

export interface SplitEngineInput {
  mode: SplitMode;
  participants: BillParticipantInput[];
  totalSatang?: number;
  items?: BillItemInput[];
  discountSatang?: number;
  serviceChargePercent?: number;
  vatPercent?: number;
}

export interface ParticipantShareResult {
  participantId: string;
  name: string;
  subtotalSatang: number;
  discountSatang: number;
  serviceChargeSatang: number;
  vatSatang: number;
  totalSatang: number;
}

export interface SplitEngineResult {
  mode: SplitMode;
  subtotalSatang: number;
  discountSatang: number;
  serviceChargeSatang: number;
  vatSatang: number;
  grandTotalSatang: number;
  shares: ParticipantShareResult[];
}

export interface PromptPayPayloadOptions {
  target: string;
  amountSatang?: number;
}

export interface PromptPayPayloadResult {
  payload: string;
  targetType: PromptPayTargetType;
  normalizedTarget: string;
  maskedTarget: string;
  isDynamic: boolean;
  amountSatang: number | null;
}

export interface SlipQrParseResult {
  valid: boolean;
  sendingBankCode: string | null;
  sendingBankName: string | null;
  transRef: string | null;
  rawPayload: string;
  error?: string;
}

export interface BankConfig {
  code: ThaiBankCode;
  nameEn: string;
  nameTh: string;
  shortLabel: string;
  brandColor: string;
  textOnBrand: '#FFFFFF' | '#0F172A';
  logoFile: string;
  iosUrlScheme: string;
  iosAppStoreUrl: string;
  androidPackage: string;
  androidIntentUri: string;
  scanGuideTh: string;
}

export interface PromptPayParseResult {
  valid: boolean;
  target: string | null;
  targetType: PromptPayTargetType | null;
  maskedTarget: string | null;
  payeeName: string | null;
  amountSatang: number | null;
  error?: string;
}

export type BillCategoryId =
  | 'food'
  | 'cafe'
  | 'party'
  | 'transport'
  | 'home'
  | 'subscription'
  | 'trip'
  | 'other';

export interface BillCategoryPreset {
  id: BillCategoryId;
  labelTh: string;
  defaultTitleTh: string;
  accentColor: string;
}

export type RecurringServiceId =
  | 'netflix'
  | 'spotify'
  | 'youtube'
  | 'icloud'
  | 'rent'
  | 'electricity'
  | 'water'
  | 'internet';

export interface RecurringServicePreset {
  id: RecurringServiceId;
  labelTh: string;
  defaultTitleTh: string;
  defaultRuleType: 'FIXED' | 'VARIABLE';
  suggestedAmountBaht: number;
  defaultDayOfMonth: number;
  brandColor: string;
  logoFile: string | null;
}

export interface BankLaunchTarget {
  bank: BankConfig;
  platform: 'ios' | 'android' | 'web';
  primaryUrl: string;
  fallbackUrl: string;
  scanGuideTh: string;
}

export interface NudgeMessageInput {
  recipientName: string;
  billTitle: string;
  amountSatang: number;
  payUrl: string;
  tone: NudgeTone;
  payeeName?: string;
  promptPayMasked?: string;
}

export type RecurringItemPricingMode = 'FIXED' | 'VARIABLE';

export type RecurringItemSplitMode = 'EQUAL' | 'PERCENTAGE' | 'FIXED_SHARE';

export interface RecurringRuleItemInput {
  id: string;
  name: string;
  pricingMode: RecurringItemPricingMode;
  fixedAmountSatang?: number;
  lastAmountSatang?: number;
  splitMode: RecurringItemSplitMode;
  /** Map of participantId -> weight (for PERCENTAGE) or fixed satang (for FIXED_SHARE) */
  splitWeights?: Record<string, number>;
  assigneeIds?: string[];
}

export interface RecurringOneTimeItemInput {
  id?: string;
  name: string;
  amountSatang: number;
  splitMode?: RecurringItemSplitMode;
  splitWeights?: Record<string, number>;
  assigneeIds?: string[];
}

export interface RecurringBundleCalcInput {
  participants: BillParticipantInput[];
  items: RecurringRuleItemInput[];
  /** Actual amounts in satang keyed by item.id (used for VARIABLE items or overrides) */
  actualAmountsByItemId?: Record<string, number>;
  /** Optional one-time extra items for this month (e.g., AC cleaning) */
  oneTimeItems?: RecurringOneTimeItemInput[];
}

export interface RecurringItemCalcResult {
  id: string;
  name: string;
  pricingMode: RecurringItemPricingMode | 'ONE_TIME';
  splitMode: RecurringItemSplitMode;
  actualAmountSatang: number;
  lastAmountSatang: number | null;
  sharesByParticipantId: Record<string, number>;
}

export interface RecurringParticipantBreakdown {
  itemId: string;
  itemName: string;
  amountSatang: number;
}

export interface RecurringParticipantShareResult {
  participantId: string;
  name: string;
  totalSatang: number;
  breakdown: RecurringParticipantBreakdown[];
}

export interface RecurringBundleCalcResult {
  grandTotalSatang: number;
  items: RecurringItemCalcResult[];
  shares: RecurringParticipantShareResult[];
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  phone?: string;
  avatarColor: string;
  avatarUrl?: string;
  authProvider: AuthProvider;
  friendCode: string;
  preferredLocale: AppLocale;
  defaultPayerBankCode: BankCode;
  pinEnabled: boolean;
  biometricEnabled: boolean;
  createdAt: string;
}

export interface FriendRecord {
  id: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  authProvider: AuthProvider;
  friendCode: string;
  addedAt: string;
}

export interface InviteBillShareOption {
  id: string;
  participantName: string;
  amountSatang: number;
  status: ShareStatus;
  claimed: boolean;
  isClaimedByMe?: boolean;
}

export interface InviteInfo {
  code: string;
  inviter: Pick<
    UserProfile,
    'id' | 'displayName' | 'avatarColor' | 'authProvider' | 'friendCode'
  >;
  billId?: string;
  billTitle?: string;
  billShareToken?: string;
  billMode?: SplitMode;
  billTotalSatang?: number;
  billShares?: InviteBillShareOption[];
}

export type HarnBillQrTarget =
  | { kind: 'invite'; code: string; billId: string | null }
  | { kind: 'pay'; token: string }
  | { kind: 'code'; code: string };
