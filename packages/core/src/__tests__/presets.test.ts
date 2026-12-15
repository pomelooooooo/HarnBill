import { describe, expect, it } from 'vitest';
import { THAI_BANKS } from '../banks';
import {
  AVATAR_COLOR_PRESETS,
  BILL_CATEGORIES,
  DEFAULT_FRIEND_ROSTER,
  QUICK_BILLING_DAYS,
  QUICK_HEADCOUNTS,
  RECURRING_SERVICES,
  SPLIT_RATIO_PRESETS,
  TAX_SC_PRESETS,
} from '../presets';

describe('presets and bank metadata', () => {
  it('provides 9 Thai banks with shortLabel, textOnBrand, and logoFile', () => {
    expect(THAI_BANKS).toHaveLength(9);
    for (const bank of THAI_BANKS) {
      expect(bank.shortLabel.length).toBeGreaterThan(0);
      expect(bank.logoFile).toMatch(/\.png$/);
      expect(['#FFFFFF', '#0F172A']).toContain(bank.textOnBrand);
    }
  });

  it('provides bill categories, recurring services, and quick presets', () => {
    expect(BILL_CATEGORIES.length).toBeGreaterThanOrEqual(8);
    expect(RECURRING_SERVICES.length).toBeGreaterThanOrEqual(8);
    expect(TAX_SC_PRESETS).toHaveLength(4);
    expect(SPLIT_RATIO_PRESETS).toHaveLength(3);
    expect(QUICK_BILLING_DAYS.length).toBeGreaterThan(0);
    expect(QUICK_HEADCOUNTS.length).toBeGreaterThan(0);
    expect(DEFAULT_FRIEND_ROSTER.length).toBeGreaterThanOrEqual(4);
    expect(AVATAR_COLOR_PRESETS).toHaveLength(8);
  });
});
