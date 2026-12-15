import { describe, expect, it } from 'vitest';
import { buildNudgeMessage } from '../nudge';

describe('nudge', () => {
  const base = {
    recipientName: 'นิว',
    billTitle: 'หมูกระทะเสาร์นี้',
    amountSatang: 35050,
    payUrl: 'https://harnbill.app/p/demo-123',
    payeeName: 'โอม',
    promptPayMasked: '081-xxx-5678',
  };

  it('builds polite nudge message', () => {
    const msg = buildNudgeMessage({ ...base, tone: 'polite' });
    expect(msg).toContain('คุณนิว');
    expect(msg).toContain('฿350.50');
    expect(msg).toContain('หมูกระทะเสาร์นี้');
    expect(msg).toContain(base.payUrl);
  });

  it('builds friendly nudge message', () => {
    const msg = buildNudgeMessage({ ...base, tone: 'friendly' });
    expect(msg).toContain('เฮ้ นิว');
    expect(msg).toContain('฿350.50');
    expect(msg).toContain(base.payUrl);
  });

  it('builds bot nudge message', () => {
    const msg = buildNudgeMessage({ ...base, tone: 'bot' });
    expect(msg).toContain('[HarnBill Bot');
    expect(msg).toContain('฿350.50');
    expect(msg).toContain(base.payUrl);
  });
});
