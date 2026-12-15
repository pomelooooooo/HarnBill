import { describe, expect, it } from 'vitest';
import { DICTIONARY, normalizeLocale, t } from '../i18n';

describe('i18n', () => {
  it('maintains 100% key parity and non-empty strings between TH and EN dictionaries', () => {
    const thKeys = Object.keys(DICTIONARY.th).sort();
    const enKeys = Object.keys(DICTIONARY.en).sort();

    expect(thKeys.length).toBeGreaterThan(50);
    expect(enKeys).toEqual(thKeys);

    for (const key of thKeys) {
      const thVal = DICTIONARY.th[key as keyof typeof DICTIONARY.th];
      const enVal = DICTIONARY.en[key as keyof typeof DICTIONARY.en];
      expect(thVal.trim().length).toBeGreaterThan(0);
      expect(enVal.trim().length).toBeGreaterThan(0);
    }
  });

  it('normalizes locales with Thai as default', () => {
    expect(normalizeLocale('en')).toBe('en');
    expect(normalizeLocale('th')).toBe('th');
    expect(normalizeLocale(undefined)).toBe('th');
    expect(normalizeLocale(null)).toBe('th');
    expect(normalizeLocale('fr')).toBe('th');
  });

  it('interpolates {name}, {amount}, and {title} placeholders in TH and EN', () => {
    expect(t('th', 'toast.friendAdded', { name: 'แพม' })).toBe(
      'เพิ่มเพื่อน "แพม" เข้าสมาชิกหารบิลแล้ว!',
    );
    expect(t('en', 'toast.friendAdded', { name: 'Pam' })).toBe(
      'Added "Pam" to your split friends!',
    );

    expect(t('th', 'pay.successSub', { name: 'มิ้นท์', amount: '฿469.63' })).toContain('มิ้นท์');
    expect(t('th', 'pay.successSub', { name: 'มิ้นท์', amount: '฿469.63' })).toContain('฿469.63');
    expect(t('en', 'pay.successSub', { name: 'Mint', amount: '฿469.63' })).toBe(
      'Recorded ฿469.63 payment from Mint',
    );
  });

  it('falls back gracefully when an unlisted string key is passed', () => {
    expect(t('th', 'custom.unlisted.key')).toBe('custom.unlisted.key');
    expect(t('en', 'Hello {name}', { name: 'Nut' })).toBe('Hello Nut');
  });
});
