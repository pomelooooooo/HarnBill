import { describe, expect, it } from 'vitest';
import { parseHarnBillQrTarget } from '../invite';
import { CreateBillRequestSchema } from '../schemas';

describe('invite QR parser', () => {
  it('parses full invite URL with ?bill=<uuid>', () => {
    const result = parseHarnBillQrTarget(
      'https://harnbill.app/invite/hb-nut888?bill=123e4567-e89b-12d3-a456-426614174000',
    );
    expect(result).toEqual({
      kind: 'invite',
      code: 'HB-NUT888',
      billId: '123e4567-e89b-12d3-a456-426614174000',
    });
  });

  it('parses relative invite URL with ?bill= parameter', () => {
    const result = parseHarnBillQrTarget('/invite/HB-MNT246?bill=bill-shabu-demo');
    expect(result).toEqual({
      kind: 'invite',
      code: 'HB-MNT246',
      billId: 'bill-shabu-demo',
    });
  });

  it('parses invite URL without bill parameter', () => {
    const result = parseHarnBillQrTarget('https://harnbill.app/invite/HB-BOS777');
    expect(result).toEqual({
      kind: 'invite',
      code: 'HB-BOS777',
      billId: null,
    });
  });

  it('parses full and relative /p/<token> payment URLs', () => {
    expect(parseHarnBillQrTarget('https://harnbill.app/p/shabu-demo-2026')).toEqual({
      kind: 'pay',
      token: 'shabu-demo-2026',
    });
    expect(parseHarnBillQrTarget('/p/mint-shabu-demo')).toEqual({
      kind: 'pay',
      token: 'mint-shabu-demo',
    });
  });

  it('parses bare, lowercase, and embedded HB-* friend codes', () => {
    expect(parseHarnBillQrTarget('HB-NUT888')).toEqual({
      kind: 'code',
      code: 'HB-NUT888',
    });
    expect(parseHarnBillQrTarget('hb-nut888')).toEqual({
      kind: 'code',
      code: 'HB-NUT888',
    });
    expect(parseHarnBillQrTarget('Add me on HarnBill: hb-mnt246!')).toEqual({
      kind: 'code',
      code: 'HB-MNT246',
    });
  });

  it('rejects PromptPay EMVCo QR payloads and empty strings', () => {
    expect(
      parseHarnBillQrTarget(
        '00020101021129370016A000000677010111011300668123456785802TH53037646304ABCD',
      ),
    ).toBeNull();
    expect(parseHarnBillQrTarget('')).toBeNull();
    expect(parseHarnBillQrTarget('   ')).toBeNull();
  });

  it('preserves participant userId in CreateBillRequestSchema', () => {
    const parsed = CreateBillRequestSchema.parse({
      title: 'Shabu Dinner',
      mode: 'EQUAL',
      promptPayTarget: '0812345678',
      totalSatang: 60000,
      participants: [
        { id: 'p-1', name: 'นัท', userId: 'user-nut' },
        { id: 'p-2', name: 'บีม' },
      ],
    });
    expect(parsed.participants[0]?.userId).toBe('user-nut');
    expect(parsed.participants[1]?.userId).toBeUndefined();
  });
});
