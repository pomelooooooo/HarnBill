import { z } from 'zod';
import { isValidPromptPayTarget, normalizePromptPayTarget } from './promptpay';

export const SplitModeSchema = z.enum(['EQUAL', 'ITEMIZED', 'CUSTOM']);

export const PromptPayTargetTypeSchema = z.enum(['MOBILE', 'NATIONAL_ID', 'EWALLET']);

export const ThaiBankCodeSchema = z.enum([
  'KBANK',
  'SCB',
  'MAKE',
  'KTB',
  'BAY',
  'BBL',
  'TTB',
  'GSB',
  'TRUEMONEY',
]);

export const ChannelLogoCodeSchema = z.union([
  ThaiBankCodeSchema,
  z.literal('PROMPTPAY'),
]);

export const NudgeToneSchema = z.enum(['polite', 'friendly', 'bot']);

export const ShareStatusSchema = z.enum(['UNPAID', 'PENDING_VERIFY', 'PAID']);

export const PromptPayTargetSchema = z
  .string()
  .transform((val) => normalizePromptPayTarget(val))
  .refine((digits) => isValidPromptPayTarget(digits), {
    message:
      'PromptPay target must be a 10-digit mobile number starting with 0, 13-digit National ID, or 15-digit e-Wallet ID',
  });

export const PaymentTargetSchema = z
  .string()
  .transform((val) => normalizePromptPayTarget(val))
  .refine(
    (digits) =>
      isValidPromptPayTarget(digits) ||
      (digits.length >= 10 && digits.length <= 15),
    {
      message:
        'Payment target must be a valid PromptPay target or 10-15 digit bank account number',
    },
  );

export const BillParticipantInputSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  userId: z.string().min(1).optional(),
  customAmountSatang: z.number().int().nonnegative().optional(),
});

export const BillItemInputSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  priceSatang: z.number().int().nonnegative(),
  quantity: z.number().int().positive(),
  assigneeIds: z.array(z.string().min(1)).min(1),
});

export const SplitEngineInputSchema = z.object({
  mode: SplitModeSchema,
  participants: z.array(BillParticipantInputSchema).min(1),
  totalSatang: z.number().int().nonnegative().optional(),
  items: z.array(BillItemInputSchema).optional(),
  discountSatang: z.number().int().nonnegative().optional(),
  serviceChargePercent: z.number().min(0).max(100).optional(),
  vatPercent: z.number().min(0).max(100).optional(),
});

export const ReceiptOcrItemSchema = z.object({
  name: z.string().min(1),
  quantity: z.number().int().positive().default(1),
  priceSatang: z.number().int().nonnegative(),
});

export const ReceiptOcrResultSchema = z.object({
  merchantName: z.string().optional(),
  items: z.array(ReceiptOcrItemSchema),
  discountSatang: z.number().int().nonnegative().default(0),
  serviceChargePercent: z.number().min(0).max(100).default(0),
  vatPercent: z.number().min(0).max(100).default(0),
  totalSatang: z.number().int().nonnegative().optional(),
});

export const SlipVerifyRequestSchema = z.object({
  billShareId: z.string().min(1),
  qrPayload: z.string().min(10),
  amountSatang: z.number().int().positive().optional(),
});

export const CreateBillRequestSchema = z.object({
  title: z.string().min(1).max(120),
  mode: SplitModeSchema,
  promptPayTarget: PaymentTargetSchema,
  payeeName: z.string().min(1).max(80).optional(),
  participants: z.array(BillParticipantInputSchema).min(1),
  totalSatang: z.number().int().nonnegative().optional(),
  items: z.array(BillItemInputSchema).optional(),
  discountSatang: z.number().int().nonnegative().optional(),
  serviceChargePercent: z.number().min(0).max(100).optional(),
  vatPercent: z.number().min(0).max(100).optional(),
});

/**
 * Convert integer satang to a 2-decimal THB string (e.g. 12350 -> "123.50").
 */
export function satangToBahtString(satang: number): string {
  const safe = Math.round(satang);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const baht = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}${baht}.${rem.toString().padStart(2, '0')}`;
}

/**
 * Format integer satang for Thai Baht display (e.g. 12350 -> "฿123.50").
 */
export function formatThb(satang: number): string {
  const safe = Math.round(satang);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const baht = Math.floor(abs / 100).toLocaleString('en-US');
  const rem = (abs % 100).toString().padStart(2, '0');
  return `${sign}฿${baht}.${rem}`;
}

/**
 * Convert a THB number or numeric string to integer satang.
 */
export function bahtToSatang(baht: number | string): number {
  const numeric = typeof baht === 'string' ? Number(baht.replace(/,/g, '').trim()) : baht;
  if (!Number.isFinite(numeric) || numeric < 0) {
    throw new Error(`Invalid THB amount: ${baht}`);
  }
  return Math.round(numeric * 100);
}
