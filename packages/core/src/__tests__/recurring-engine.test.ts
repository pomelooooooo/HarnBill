import { describe, expect, it } from 'vitest';
import { calculateRecurringMonthlyBill } from '../recurring-engine';

describe('recurring-engine', () => {
  const participants = [
    { id: 'nut', name: 'นัท' },
    { id: 'mint', name: 'มิ้นท์' },
  ];

  it('calculates mixed FIXED + VARIABLE bundle with 60/40 rent, 50/50 utilities, and one-time AC cleaning', () => {
    const result = calculateRecurringMonthlyBill({
      participants,
      items: [
        {
          id: 'rent',
          name: 'ค่าเช่าห้อง Ideo Q',
          pricingMode: 'FIXED',
          fixedAmountSatang: 1200000, // ฿12,000.00
          splitMode: 'PERCENTAGE',
          splitWeights: { nut: 60, mint: 40 },
        },
        {
          id: 'electric',
          name: 'ค่าไฟฟ้า',
          pricingMode: 'VARIABLE',
          lastAmountSatang: 128000, // last month ฿1,280.00
          splitMode: 'EQUAL',
        },
        {
          id: 'water',
          name: 'ค่าน้ำประปา',
          pricingMode: 'VARIABLE',
          lastAmountSatang: 21000, // last month ฿210.00
          splitMode: 'EQUAL',
        },
      ],
      actualAmountsByItemId: {
        electric: 145000, // this month ฿1,450.00
        water: 22000, // this month ฿220.00
      },
      oneTimeItems: [
        {
          id: 'ac-clean',
          name: 'ล้างแอร์ (ครั้งเดียว)',
          amountSatang: 60000, // ฿600.00
          splitMode: 'EQUAL',
        },
      ],
    });

    // Grand total: 12,000 + 1,450 + 220 + 600 = 14,270 THB = 1,427,000 satang
    expect(result.grandTotalSatang).toBe(1427000);

    // Nut: 7,200 (60% rent) + 725 (electric) + 110 (water) + 300 (AC) = 8,335 THB = 833,500 satang
    // Mint: 4,800 (40% rent) + 725 (electric) + 110 (water) + 300 (AC) = 5,935 THB = 593,500 satang
    const nutShare = result.shares.find((s) => s.participantId === 'nut');
    const mintShare = result.shares.find((s) => s.participantId === 'mint');
    expect(nutShare?.totalSatang).toBe(833500);
    expect(mintShare?.totalSatang).toBe(593500);
    expect(nutShare?.breakdown).toHaveLength(4);
    expect(mintShare?.breakdown).toHaveLength(4);

    const sumShares = result.shares.reduce((acc, s) => acc + s.totalSatang, 0);
    expect(sumShares).toBe(result.grandTotalSatang);
  });

  it('allocates odd satang remainders deterministically for 70/30 and EQUAL splits', () => {
    const threeParticipants = [
      { id: 'p1', name: 'A' },
      { id: 'p2', name: 'B' },
      { id: 'p3', name: 'C' },
    ];

    const result = calculateRecurringMonthlyBill({
      participants: threeParticipants,
      items: [
        {
          id: 'odd-equal',
          name: 'Odd Equal',
          pricingMode: 'VARIABLE',
          splitMode: 'EQUAL',
        },
        {
          id: 'odd-pct',
          name: 'Odd Percentage 70/20/10',
          pricingMode: 'FIXED',
          fixedAmountSatang: 10001,
          splitMode: 'PERCENTAGE',
          splitWeights: { p1: 70, p2: 20, p3: 10 },
        },
      ],
      actualAmountsByItemId: {
        'odd-equal': 10000, // 3334 + 3333 + 3333
      },
    });

    expect(result.grandTotalSatang).toBe(20001);

    for (const item of result.items) {
      const itemSum = Object.values(item.sharesByParticipantId).reduce((a, b) => a + b, 0);
      expect(itemSum).toBe(item.actualAmountSatang);
    }

    const totalSum = result.shares.reduce((acc, s) => acc + s.totalSatang, 0);
    expect(totalSum).toBe(result.grandTotalSatang);
  });

  it('supports FIXED_SHARE split mode', () => {
    const result = calculateRecurringMonthlyBill({
      participants,
      items: [
        {
          id: 'parking',
          name: 'ค่าจอดรถ',
          pricingMode: 'FIXED',
          fixedAmountSatang: 150000,
          splitMode: 'FIXED_SHARE',
          splitWeights: { nut: 100000, mint: 50000 },
        },
      ],
    });

    expect(result.grandTotalSatang).toBe(150000);
    expect(result.shares[0]?.totalSatang).toBe(100000);
    expect(result.shares[1]?.totalSatang).toBe(50000);
  });
});
