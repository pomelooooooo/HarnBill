import { describe, expect, it } from 'vitest';
import { calculateSplit } from '../split-engine';

describe('split-engine', () => {
  const participants = [
    { id: 'p1', name: 'Aom' },
    { id: 'p2', name: 'Bank' },
    { id: 'p3', name: 'Chompoo' },
  ];

  it('splits EQUAL with deterministic satang remainder allocation', () => {
    // 100.00 THB = 10000 satang / 3 = 3334, 3333, 3333
    const result = calculateSplit({
      mode: 'EQUAL',
      participants,
      totalSatang: 10000,
    });

    expect(result.grandTotalSatang).toBe(10000);
    expect(result.shares.map((s) => s.totalSatang)).toEqual([3334, 3333, 3333]);
    const sum = result.shares.reduce((acc, s) => acc + s.totalSatang, 0);
    expect(sum).toBe(result.grandTotalSatang);
  });

  it('handles CUSTOM split amounts', () => {
    const result = calculateSplit({
      mode: 'CUSTOM',
      participants: [
        { id: 'p1', name: 'Aom', customAmountSatang: 15000 },
        { id: 'p2', name: 'Bank', customAmountSatang: 25050 },
        { id: 'p3', name: 'Chompoo', customAmountSatang: 9950 },
      ],
    });

    expect(result.grandTotalSatang).toBe(50000);
    expect(result.shares.map((s) => s.totalSatang)).toEqual([15000, 25050, 9950]);
  });

  it('calculates ITEMIZED with shared items, proportional discount, 10% SC, and 7% VAT on subtotal+SC', () => {
    const result = calculateSplit({
      mode: 'ITEMIZED',
      participants,
      items: [
        {
          id: 'i1',
          name: 'Somtum',
          priceSatang: 12000, // 120.00 THB
          quantity: 1,
          assigneeIds: ['p1', 'p2', 'p3'], // 40.00 each
        },
        {
          id: 'i2',
          name: 'Wagyu Steak',
          priceSatang: 45000, // 450.00 THB
          quantity: 1,
          assigneeIds: ['p1'],
        },
        {
          id: 'i3',
          name: 'Craft Beer',
          priceSatang: 18000, // 180.00 THB
          quantity: 2, // 360.00 THB
          assigneeIds: ['p2', 'p3'], // 180.00 each
        },
      ],
      discountSatang: 3000, // 30.00 THB
      serviceChargePercent: 10,
      vatPercent: 7,
    });

    // Raw subtotal: 12000 + 45000 + 36000 = 93000
    // Net subtotal: 93000 - 3000 = 90000
    // Service charge (10%): 9000
    // Taxable base: 99000
    // VAT (7%): 6930
    // Grand total: 105930
    expect(result.subtotalSatang).toBe(93000);
    expect(result.discountSatang).toBe(3000);
    expect(result.serviceChargeSatang).toBe(9000);
    expect(result.vatSatang).toBe(6930);
    expect(result.grandTotalSatang).toBe(105930);

    const shareSum = result.shares.reduce((acc, s) => acc + s.totalSatang, 0);
    expect(shareSum).toBe(result.grandTotalSatang);
  });

  it('guarantees sum(shares) === grandTotalSatang on awkward prime satang remainders', () => {
    const result = calculateSplit({
      mode: 'ITEMIZED',
      participants,
      items: [
        {
          id: 'i1',
          name: 'Shared Dish',
          priceSatang: 10001, // prime-like remainder
          quantity: 1,
          assigneeIds: ['p1', 'p2', 'p3'],
        },
      ],
      discountSatang: 777,
      serviceChargePercent: 10,
      vatPercent: 7,
    });

    const shareSum = result.shares.reduce((acc, s) => acc + s.totalSatang, 0);
    expect(shareSum).toBe(result.grandTotalSatang);
  });
});
