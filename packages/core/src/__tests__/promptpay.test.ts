import { describe, expect, it } from 'vitest';
import {
  crc16CcittFalse,
  generatePromptPayPayload,
  isNationalIdTarget,
  isValidPromptPayTarget,
  maskAccountDisplay,
  maskTargetSafe,
  normalizePromptPayTarget,
  parsePromptPayPayload,
} from '../promptpay';
import { PaymentTargetSchema, PromptPayTargetSchema } from '../schemas';

describe('promptpay', () => {
  it('generates static PromptPay QR for 10-digit mobile number (0066 format)', () => {
    const res = generatePromptPayPayload({ target: '081-234-5678' });
    expect(res.targetType).toBe('MOBILE');
    expect(res.normalizedTarget).toBe('0066812345678');
    expect(res.isDynamic).toBe(false);
    expect(res.amountSatang).toBeNull();
    expect(res.maskedTarget).toBe('081-xxx-5678');
    expect(res.payload.startsWith('000201010211')).toBe(true);
    expect(res.payload).toContain('29370016A00000067701011101130066812345678');
    expect(res.payload).toContain('5303764');
    expect(res.payload).toContain('5802TH');

    // Verify CRC16 Tag 63
    const withoutCrc = res.payload.slice(0, -4);
    const crc = res.payload.slice(-4);
    expect(crc).toBe(crc16CcittFalse(withoutCrc));
  });

  it('generates dynamic PromptPay QR (010212 + Tag 54) with exact amount', () => {
    const res = generatePromptPayPayload({
      target: '0891112222',
      amountSatang: 34550,
    });
    expect(res.isDynamic).toBe(true);
    expect(res.amountSatang).toBe(34550);
    expect(res.payload.startsWith('000201010212')).toBe(true);
    expect(res.payload).toContain('5406345.50');
    const withoutCrc = res.payload.slice(0, -4);
    expect(res.payload.slice(-4)).toBe(crc16CcittFalse(withoutCrc));
  });

  it('supports 13-digit National ID and detects it via isNationalIdTarget()', () => {
    const nid = '1-2345-67890-12-3';
    expect(isNationalIdTarget(nid)).toBe(true);
    expect(isNationalIdTarget('0812345678')).toBe(false);

    const res = generatePromptPayPayload({ target: nid, amountSatang: 10000 });
    expect(res.targetType).toBe('NATIONAL_ID');
    expect(res.normalizedTarget).toBe('1234567890123');
    expect(res.payload).toContain('02131234567890123');
    expect(maskAccountDisplay(nid)).toBe('x-xxxx-xxxxx-12-3');
  });

  it('supports 15-digit e-Wallet ID', () => {
    const ewallet = '140000123456789';
    const res = generatePromptPayPayload({ target: ewallet });
    expect(res.targetType).toBe('EWALLET');
    expect(res.normalizedTarget).toBe(ewallet);
    expect(res.payload).toContain('0315140000123456789');
    expect(maskAccountDisplay(ewallet)).toBe('xxx-xxx-xxx-6789');
  });

  it('throws on invalid PromptPay target', () => {
    expect(() => generatePromptPayPayload({ target: '12345' })).toThrow();
  });

  it('parses static & dynamic PromptPay QR payloads back to target & amount', () => {
    const mobileQr = generatePromptPayPayload({
      target: '0812345678',
      amountSatang: 25075,
    });
    const parsedMobile = parsePromptPayPayload(mobileQr.payload);
    expect(parsedMobile.valid).toBe(true);
    expect(parsedMobile.target).toBe('0812345678');
    expect(parsedMobile.targetType).toBe('MOBILE');
    expect(parsedMobile.maskedTarget).toBe('081-xxx-5678');
    expect(parsedMobile.amountSatang).toBe(25075);

    const nidQr = generatePromptPayPayload({ target: '1234567890123' });
    const parsedNid = parsePromptPayPayload(nidQr.payload);
    expect(parsedNid.valid).toBe(true);
    expect(parsedNid.target).toBe('1234567890123');
    expect(parsedNid.targetType).toBe('NATIONAL_ID');
    expect(parsedNid.amountSatang).toBeNull();
  });

  it('rejects tampered CRC or non-PromptPay QR payloads in parsePromptPayPayload', () => {
    const mobileQr = generatePromptPayPayload({ target: '0812345678' });
    const tampered = `${mobileQr.payload.slice(0, -1)}0`;
    expect(parsePromptPayPayload(tampered).valid).toBe(false);
    expect(parsePromptPayPayload('https://example.com').valid).toBe(false);
  });

  it('normalizes +66, 66, and 0066 mobile numbers to 0xxxxxxxxx and MOBILE type', () => {
    for (const raw of ['+66 81-234-5678', '66812345678', '0066812345678']) {
      expect(normalizePromptPayTarget(raw)).toBe('0812345678');
      expect(isNationalIdTarget(raw)).toBe(false);
      const res = generatePromptPayPayload({ target: raw });
      expect(res.targetType).toBe('MOBILE');
      expect(res.normalizedTarget).toBe('0066812345678');
      expect(res.payload).toContain('01130066812345678');
    }
  });

  it('validates PromptPay targets via isValidPromptPayTarget', () => {
    expect(isValidPromptPayTarget('0812345678')).toBe(true);
    expect(isValidPromptPayTarget('+66 81-234-5678')).toBe(true);
    expect(isValidPromptPayTarget('0066812345678')).toBe(true);
    expect(isValidPromptPayTarget('1234567890123')).toBe(true);
    expect(isValidPromptPayTarget('140000123456789')).toBe(true);

    expect(isValidPromptPayTarget('1234567890')).toBe(false);
    expect(isValidPromptPayTarget('')).toBe(false);
    expect(isValidPromptPayTarget('12345')).toBe(false);
  });

  it('validates PromptPayTargetSchema and PaymentTargetSchema', () => {
    expect(PromptPayTargetSchema.parse('+66812345678')).toBe('0812345678');
    expect(() => PromptPayTargetSchema.parse('1234567890')).toThrow();

    expect(PaymentTargetSchema.parse('0812345678')).toBe('0812345678');
    expect(PaymentTargetSchema.parse('1234567890')).toBe('1234567890');
    expect(() => PaymentTargetSchema.parse('12345')).toThrow();
  });

  it('masks targets safely without throwing via maskTargetSafe', () => {
    expect(maskTargetSafe('0812345678')).toBe('081-xxx-5678');
    expect(maskTargetSafe('1234567890')).toBe('xxx-x-xx7890');
    expect(maskTargetSafe('')).toBe('-');
  });
});
