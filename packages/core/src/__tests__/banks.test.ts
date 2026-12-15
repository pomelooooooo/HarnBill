import { describe, expect, it } from 'vitest';
import {
  BANK_REGISTRY,
  THAI_BANKS,
  buildBankLaunchTarget,
  getBankConfig,
} from '../banks';

describe('banks', () => {
  it('registers all 9 Thai banks with required fields', () => {
    expect(THAI_BANKS).toHaveLength(9);
    const expectedCodes = [
      'KBANK',
      'SCB',
      'MAKE',
      'KTB',
      'BAY',
      'BBL',
      'TTB',
      'GSB',
      'TRUEMONEY',
    ];
    for (const code of expectedCodes) {
      const bank = BANK_REGISTRY[code as keyof typeof BANK_REGISTRY];
      expect(bank).toBeDefined();
      expect(bank.brandColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(bank.iosUrlScheme).toContain('://');
      expect(bank.androidPackage.length).toBeGreaterThan(3);
      expect(bank.androidIntentUri).toContain('intent://');
      expect(bank.scanGuideTh.length).toBeGreaterThan(5);
    }
  });

  it('builds platform-specific launch targets', () => {
    const iosTarget = buildBankLaunchTarget('KBANK', 'ios');
    expect(iosTarget.primaryUrl).toBe('kplus://');
    expect(iosTarget.bank.code).toBe('KBANK');

    const androidTarget = buildBankLaunchTarget('SCB', 'android');
    expect(androidTarget.primaryUrl).toBe(getBankConfig('SCB').androidIntentUri);
    expect(androidTarget.fallbackUrl).toContain('play.google.com');
  });
});
