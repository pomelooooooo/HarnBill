import { describe, expect, it } from 'vitest';
import {
  BANK_REGISTRY,
  THAI_BANKS,
  buildBankLaunchTarget,
  getBankConfig,
  getChannelBankName,
  isThaiBankCode,
} from '../banks';
import { ChannelLogoCodeSchema } from '../schemas';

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
      expect(bank.iosAppStoreUrl).toMatch(/^https:\/\/apps\.apple\.com\//);
      expect(bank.androidPackage.length).toBeGreaterThan(3);
      expect(bank.androidIntentUri).toContain('intent://');
      expect(bank.scanGuideTh.length).toBeGreaterThan(5);
    }

    expect(BANK_REGISTRY.TTB.androidPackage).toBe('com.ttbbank.oneapp');
    expect(BANK_REGISTRY.GSB.androidPackage).toBe('com.mobilife.gsb.mymo');
    expect(BANK_REGISTRY.KTB.iosUrlScheme).toBe('ktbnext://');
    expect(BANK_REGISTRY.BAY.iosUrlScheme).toBe('krungsri-kma://');
    expect(BANK_REGISTRY.TRUEMONEY.iosUrlScheme).toBe('ascendmoney://');
  });

  it('builds platform-specific launch targets', () => {
    const iosTarget = buildBankLaunchTarget('KBANK', 'ios');
    expect(iosTarget.primaryUrl).toBe('kplus://');
    expect(iosTarget.fallbackUrl).toContain('apps.apple.com');
    expect(iosTarget.bank.code).toBe('KBANK');

    const androidTarget = buildBankLaunchTarget('SCB', 'android');
    expect(androidTarget.primaryUrl).toBe(getBankConfig('SCB').androidIntentUri);
    expect(androidTarget.fallbackUrl).toContain('play.google.com');

    const webTarget = buildBankLaunchTarget('KBANK', 'web');
    expect(webTarget.primaryUrl).toBe('');
    expect(webTarget.fallbackUrl).toContain('apps.apple.com');
  });

  it('validates ChannelLogoCodeSchema and resolves channel bank names', () => {
    expect(ChannelLogoCodeSchema.safeParse('PROMPTPAY').success).toBe(true);
    expect(ChannelLogoCodeSchema.safeParse('KBANK').success).toBe(true);
    expect(ChannelLogoCodeSchema.safeParse('INVALID').success).toBe(false);

    expect(isThaiBankCode('PROMPTPAY')).toBe(false);
    expect(isThaiBankCode('KBANK')).toBe(true);

    expect(getChannelBankName('PROMPTPAY', 'th')).toBe('พร้อมเพย์ (PromptPay)');
    expect(getChannelBankName('PROMPTPAY', 'en')).toBe('PromptPay');
    expect(getChannelBankName('KBANK', 'th')).toBe('กสิกรไทย (K PLUS)');
    expect(getChannelBankName('KBANK', 'en')).toBe('Kasikornbank (K PLUS)');
  });
});
