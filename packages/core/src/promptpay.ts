import { bahtToSatang, satangToBahtString } from './schemas';
import type {
  PromptPayParseResult,
  PromptPayPayloadOptions,
  PromptPayPayloadResult,
  PromptPayTargetType,
} from './types';

const PROMPTPAY_AID = 'A000000677010111';

function formatTlv(tag: string, value: string): string {
  const length = value.length.toString().padStart(2, '0');
  return `${tag}${length}${value}`;
}

/**
 * Compute CRC16-CCITT (False): poly 0x1021, init 0xFFFF, no final XOR.
 * Returns a 4-character uppercase hexadecimal string.
 */
export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    crc ^= (code & 0xff) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function stripNonDigits(target: string): string {
  return target.replace(/\D/g, '');
}

/**
 * Normalize a PromptPay target string by stripping non-digits and converting
 * Thai international mobile prefixes (0066xxxxxxxxx / 66xxxxxxxxx) to 0xxxxxxxxx.
 */
export function normalizePromptPayTarget(target: string): string {
  const digits = stripNonDigits(target);
  if (digits.length === 13 && digits.startsWith('0066')) {
    return `0${digits.slice(4)}`;
  }
  if (digits.length === 11 && digits.startsWith('66')) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

/**
 * Detect PromptPay target type from a raw phone number, National ID, or e-Wallet ID.
 */
export function detectPromptPayTargetType(target: string): PromptPayTargetType {
  const digits = normalizePromptPayTarget(target);
  if (digits.length === 10 && digits.startsWith('0')) {
    return 'MOBILE';
  }
  if (digits.length === 13) {
    return 'NATIONAL_ID';
  }
  if (digits.length === 15) {
    return 'EWALLET';
  }
  throw new Error(
    `Invalid PromptPay target "${target}". Expected 10-digit mobile (0xxxxxxxxx), 13-digit National ID, or 15-digit e-Wallet ID.`,
  );
}

/**
 * Returns true if the given target is a 13-digit Thai National ID / Tax ID.
 */
export function isNationalIdTarget(target: string): boolean {
  return normalizePromptPayTarget(target).length === 13;
}

/**
 * Returns true if the given target is a valid PromptPay target (mobile, National ID, or e-Wallet).
 */
export function isValidPromptPayTarget(target: string): boolean {
  try {
    detectPromptPayTargetType(target);
    return true;
  } catch {
    return false;
  }
}

/**
 * Mask a PromptPay target for privacy-safe UI display.
 * - Mobile (10 digits): 081-xxx-5678
 * - National ID (13 digits): x-xxxx-xxxxx-12-3
 * - e-Wallet (15 digits): xxx-xxx-xxx-2345
 */
export function maskAccountDisplay(target: string): string {
  const digits = normalizePromptPayTarget(target);
  const type = detectPromptPayTargetType(digits);

  if (type === 'MOBILE') {
    return `${digits.slice(0, 3)}-xxx-${digits.slice(6)}`;
  }
  if (type === 'NATIONAL_ID') {
    return `x-xxxx-xxxxx-${digits.slice(10, 12)}-${digits.slice(12)}`;
  }
  return `xxx-xxx-xxx-${digits.slice(11)}`;
}

/**
 * Safely mask any payment target (PromptPay or bank account number) without throwing.
 */
export function maskTargetSafe(target: string): string {
  try {
    return maskAccountDisplay(target);
  } catch {
    const digits = stripNonDigits(target);
    if (digits.length >= 6) {
      return `xxx-x-xx${digits.slice(-4)}`;
    }
    return target.trim() || '-';
  }
}

/**
 * Generate an EMVCo PromptPay QR payload string.
 * - Static QR (010211) when amountSatang is omitted or <= 0.
 * - Dynamic QR (010212) with Tag 54 when amountSatang > 0.
 */
export function generatePromptPayPayload(
  options: PromptPayPayloadOptions,
): PromptPayPayloadResult {
  const digits = normalizePromptPayTarget(options.target);
  const targetType = detectPromptPayTargetType(digits);

  let subTag: string;
  let normalizedTarget: string;

  if (targetType === 'MOBILE') {
    subTag = '01';
    normalizedTarget = `0066${digits.slice(1)}`;
  } else if (targetType === 'NATIONAL_ID') {
    subTag = '02';
    normalizedTarget = digits;
  } else {
    subTag = '03';
    normalizedTarget = digits;
  }

  const amountSatang =
    options.amountSatang !== undefined && options.amountSatang > 0
      ? Math.round(options.amountSatang)
      : null;
  const isDynamic = amountSatang !== null;

  const merchantAccountInfo =
    formatTlv('00', PROMPTPAY_AID) + formatTlv(subTag, normalizedTarget);

  const segments: string[] = [
    formatTlv('00', '01'), // Payload Format Indicator
    formatTlv('01', isDynamic ? '12' : '11'), // Point of Initiation Method
    formatTlv('29', merchantAccountInfo), // PromptPay Merchant Account Info
    formatTlv('53', '764'), // THB Currency
  ];

  if (amountSatang !== null) {
    segments.push(formatTlv('54', satangToBahtString(amountSatang)));
  }

  segments.push(formatTlv('58', 'TH')); // Country Code

  const payloadWithoutCrc = `${segments.join('')}6304`;
  const crc = crc16CcittFalse(payloadWithoutCrc);
  const payload = `${payloadWithoutCrc}${crc}`;

  return {
    payload,
    targetType,
    normalizedTarget,
    maskedTarget: maskAccountDisplay(digits),
    isDynamic,
    amountSatang,
  };
}

function parseTlvMap(raw: string): Map<string, string> | null {
  const map = new Map<string, string>();
  let idx = 0;
  while (idx + 4 <= raw.length) {
    const tag = raw.slice(idx, idx + 2);
    const lenStr = raw.slice(idx + 2, idx + 4);
    if (!/^\d{2}$/.test(lenStr)) {
      return null;
    }
    const len = Number(lenStr);
    const valStart = idx + 4;
    const valEnd = valStart + len;
    if (valEnd > raw.length) {
      return null;
    }
    map.set(tag, raw.slice(valStart, valEnd));
    idx = valEnd;
  }
  return idx === raw.length ? map : null;
}

/**
 * Parse an EMVCo PromptPay QR string (e.g., from a user's "My QR" screenshot)
 * to extract the PromptPay target (mobile / national ID / e-Wallet), optional payee name, and amount.
 */
export function parsePromptPayPayload(raw: string): PromptPayParseResult {
  const trimmed = raw.trim();
  const fail = (error: string): PromptPayParseResult => ({
    valid: false,
    target: null,
    targetType: null,
    maskedTarget: null,
    payeeName: null,
    amountSatang: null,
    error,
  });

  if (trimmed.length < 24) {
    return fail('QR payload is too short to be a PromptPay QR');
  }

  const topTags = parseTlvMap(trimmed);
  if (!topTags) {
    return fail('Invalid EMVCo TLV structure');
  }

  const crcTag = topTags.get('63');
  if (!crcTag || crcTag.length !== 4) {
    return fail('Missing CRC16 tag (63)');
  }
  const withoutCrc = trimmed.slice(0, -4);
  if (crc16CcittFalse(withoutCrc) !== crcTag.toUpperCase()) {
    return fail('CRC16 checksum mismatch');
  }

  const tag29 = topTags.get('29');
  if (!tag29) {
    return fail('Not a PromptPay QR (missing tag 29)');
  }
  const ppSubTags = parseTlvMap(tag29);
  if (!ppSubTags || ppSubTags.get('00') !== PROMPTPAY_AID) {
    return fail('QR is not PromptPay AID (A000000677010111)');
  }

  let target: string | null = null;
  let targetType: PromptPayTargetType | null = null;

  const mobileRaw = ppSubTags.get('01');
  const nidRaw = ppSubTags.get('02');
  const ewalletRaw = ppSubTags.get('03');

  if (mobileRaw) {
    const digits = stripNonDigits(mobileRaw);
    if (digits.startsWith('0066') && digits.length === 13) {
      target = `0${digits.slice(4)}`;
      targetType = 'MOBILE';
    } else if (digits.length === 10 && digits.startsWith('0')) {
      target = digits;
      targetType = 'MOBILE';
    }
  } else if (nidRaw) {
    const digits = stripNonDigits(nidRaw);
    if (digits.length === 13) {
      target = digits;
      targetType = 'NATIONAL_ID';
    }
  } else if (ewalletRaw) {
    const digits = stripNonDigits(ewalletRaw);
    if (digits.length === 15) {
      target = digits;
      targetType = 'EWALLET';
    }
  }

  if (!target || !targetType) {
    return fail('Could not extract PromptPay target from QR');
  }

  const rawAmount = topTags.get('54');
  const amountSatang =
    rawAmount && /^\d+(\.\d{1,2})?$/.test(rawAmount)
      ? bahtToSatang(Number(rawAmount))
      : null;

  const payeeName = topTags.get('59')?.trim() || null;

  return {
    valid: true,
    target,
    targetType,
    maskedTarget: maskAccountDisplay(target),
    payeeName,
    amountSatang,
  };
}
