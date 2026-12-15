import { describe, expect, it } from 'vitest';
import { buildBotSlipQrPayload, parseBotSlipQr } from '../slip-qr';

describe('slip-qr', () => {
  it('parses a valid BOT Mini-QR e-Slip TLV payload', () => {
    const payload = buildBotSlipQrPayload({
      sendingBankCode: '004',
      transRef: '20261214000012345678',
    });

    const parsed = parseBotSlipQr(payload);
    expect(parsed.valid).toBe(true);
    expect(parsed.sendingBankCode).toBe('004');
    expect(parsed.sendingBankName).toContain('KBANK');
    expect(parsed.transRef).toBe('20261214000012345678');
    expect(parsed.rawPayload).toBe(payload);
  });

  it('rejects payload with tampered CRC16', () => {
    const payload = buildBotSlipQrPayload({
      sendingBankCode: '014',
      transRef: 'REF999888777',
    });
    const tampered = `${payload.slice(0, -1)}0`;
    const parsed = parseBotSlipQr(tampered);
    expect(parsed.valid).toBe(false);
    expect(parsed.error).toContain('CRC16 mismatch');
  });

  it('rejects non-BOT or malformed payloads', () => {
    const parsed = parseBotSlipQr('NOT_A_TLV_QR');
    expect(parsed.valid).toBe(false);
    expect(parsed.transRef).toBeNull();
  });
});
