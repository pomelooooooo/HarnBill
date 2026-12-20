import type { HarnBillQrTarget } from './types';

/**
 * Parse a HarnBill QR payload, invite URL, payment URL, or bare friend code.
 * Rejects EMVCo PromptPay payloads (starting with "000201") and empty strings.
 */
export function parseHarnBillQrTarget(raw: string): HarnBillQrTarget | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('000201')) {
    return null;
  }

  if (
    trimmed.includes('/') ||
    /^https?:\/\//i.test(trimmed)
  ) {
    try {
      const url = new URL(trimmed, 'https://harnbill.local');
      const payMatch = url.pathname.match(/\/p\/([^/?#]+)/i);
      if (payMatch?.[1]) {
        const token = decodeURIComponent(payMatch[1]).trim();
        if (token) {
          return { kind: 'pay', token };
        }
      }

      const inviteMatch = url.pathname.match(/\/invite\/([^/?#]+)/i);
      if (inviteMatch?.[1]) {
        const code = decodeURIComponent(inviteMatch[1]).trim().toUpperCase();
        if (code) {
          const billId = url.searchParams.get('bill')?.trim() || null;
          return { kind: 'invite', code, billId };
        }
      }
    } catch {
      // Fall through to code matching below
    }
  }

  const codeMatch = trimmed.toUpperCase().match(/HB-[A-Z0-9]{4,12}/);
  if (codeMatch?.[0]) {
    return { kind: 'code', code: codeMatch[0] };
  }

  if (/^[A-Za-z0-9-]{4,16}$/.test(trimmed)) {
    return { kind: 'code', code: trimmed.toUpperCase() };
  }

  return null;
}
