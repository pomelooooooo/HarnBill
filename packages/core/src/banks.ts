import type {
  BankConfig,
  BankLaunchTarget,
  ChannelLogoCode,
  ThaiBankCode,
} from './types';

export const THAI_BANKS: readonly BankConfig[] = [
  {
    code: 'KBANK',
    nameEn: 'Kasikornbank (K PLUS)',
    nameTh: 'กสิกรไทย (K PLUS)',
    shortLabel: 'K PLUS',
    brandColor: '#138F2D',
    textOnBrand: '#FFFFFF',
    logoFile: 'kbank.png',
    iosUrlScheme: 'kplus://',
    iosAppStoreUrl: 'https://apps.apple.com/th/app/k-plus/id361170631',
    androidPackage: 'com.kasikorn.retail.mbanking.wap',
    androidIntentUri:
      'intent://#Intent;scheme=kplus;package=com.kasikorn.retail.mbanking.wap;end',
    scanGuideTh: 'เปิด K PLUS > กดปุ่ม "สแกน" > เลือกรูป QR จากอัลบั้ม',
  },
  {
    code: 'SCB',
    nameEn: 'SCB EASY',
    nameTh: 'ไทยพาณิชย์ (SCB EASY)',
    shortLabel: 'SCB',
    brandColor: '#4E2A84',
    textOnBrand: '#FFFFFF',
    logoFile: 'scb.png',
    iosUrlScheme: 'scbeasy://',
    iosAppStoreUrl: 'https://apps.apple.com/th/app/scb-easy/id568388474',
    androidPackage: 'com.scb.phone',
    androidIntentUri: 'intent://#Intent;scheme=scbeasy;package=com.scb.phone;end',
    scanGuideTh: 'เปิด SCB EASY > กด "สแกนจ่าย" > เลือกรูป QR จากคลังภาพ',
  },
  {
    code: 'MAKE',
    nameEn: 'MAKE by KBank',
    nameTh: 'MAKE by KBank',
    shortLabel: 'MAKE',
    brandColor: '#00C853',
    textOnBrand: '#FFFFFF',
    logoFile: 'make.png',
    iosUrlScheme: 'makebykbank://',
    iosAppStoreUrl: 'https://apps.apple.com/th/app/make-by-kbank/id1496532821',
    androidPackage: 'com.kasikornbank.make',
    androidIntentUri:
      'intent://#Intent;scheme=makebykbank;package=com.kasikornbank.make;end',
    scanGuideTh: 'เปิด MAKE by KBank > กด "สแกน" > เลือกรูป QR จากอัลบั้ม',
  },
  {
    code: 'KTB',
    nameEn: 'Krungthai NEXT',
    nameTh: 'กรุงไทย (Krungthai NEXT)',
    shortLabel: 'NEXT',
    brandColor: '#00A3E0',
    textOnBrand: '#FFFFFF',
    logoFile: 'ktb.png',
    iosUrlScheme: 'ktbnext://',
    iosAppStoreUrl: 'https://apps.apple.com/th/app/krungthai-next/id436753378',
    androidPackage: 'ktbcs.netbank',
    androidIntentUri:
      'intent://#Intent;scheme=ktbnext;package=ktbcs.netbank;end',
    scanGuideTh: 'เปิด Krungthai NEXT > กด "สแกน" > เลือกรูป QR จากอัลบั้ม',
  },
  {
    code: 'BAY',
    nameEn: 'Krungsri (KMA)',
    nameTh: 'กรุงศรี (KMA)',
    shortLabel: 'KMA',
    brandColor: '#FEC43B',
    textOnBrand: '#0F172A',
    logoFile: 'bay.png',
    iosUrlScheme: 'krungsri-kma://',
    iosAppStoreUrl: 'https://apps.apple.com/th/app/krungsri/id571873195',
    androidPackage: 'com.krungsri.kma',
    androidIntentUri: 'intent://#Intent;scheme=krungsri-kma;package=com.krungsri.kma;end',
    scanGuideTh: 'เปิด KMA > กด "สแกน QR" > เลือกรูป QR จากคลังภาพ',
  },
  {
    code: 'BBL',
    nameEn: 'Bangkok Bank Mobile Banking',
    nameTh: 'กรุงเทพ (Bualuang mBanking)',
    shortLabel: 'BBL',
    brandColor: '#1E4598',
    textOnBrand: '#FFFFFF',
    logoFile: 'bbl.png',
    iosUrlScheme: 'bualuangmbanking://',
    iosAppStoreUrl: 'https://apps.apple.com/th/app/bangkok-bank-mobile-banking/id660238716',
    androidPackage: 'com.bbl.mobilebanking',
    androidIntentUri:
      'intent://#Intent;scheme=bualuangmbanking;package=com.bbl.mobilebanking;end',
    scanGuideTh: 'เปิด Bangkok Bank > กด "สแกน" > เลือกรูป QR จากอัลบั้ม',
  },
  {
    code: 'TTB',
    nameEn: 'ttb touch',
    nameTh: 'ทีทีบี (ttb touch)',
    shortLabel: 'ttb',
    brandColor: '#0050F0',
    textOnBrand: '#FFFFFF',
    logoFile: 'ttb.png',
    iosUrlScheme: 'ttbtouch://',
    iosAppStoreUrl: 'https://apps.apple.com/th/app/ttb-touch/id884079963',
    androidPackage: 'com.ttbbank.oneapp',
    androidIntentUri:
      'intent://#Intent;scheme=ttbtouch;package=com.ttbbank.oneapp;end',
    scanGuideTh: 'เปิด ttb touch > กด "สแกน QR" > เลือกรูป QR จากอัลบั้ม',
  },
  {
    code: 'GSB',
    nameEn: 'GSB MyMo',
    nameTh: 'ออมสิน (MyMo)',
    shortLabel: 'MyMo',
    brandColor: '#EB198D',
    textOnBrand: '#FFFFFF',
    logoFile: 'gsb.png',
    iosUrlScheme: 'mymo://',
    iosAppStoreUrl: 'https://apps.apple.com/th/app/mymo-by-gsb-mobile-banking/id987047466',
    androidPackage: 'com.mobilife.gsb.mymo',
    androidIntentUri: 'intent://#Intent;scheme=mymo;package=com.mobilife.gsb.mymo;end',
    scanGuideTh: 'เปิด MyMo > กด "สแกนจ่าย" > เลือกรูป QR จากอัลบั้ม',
  },
  {
    code: 'TRUEMONEY',
    nameEn: 'TrueMoney Wallet',
    nameTh: 'ทรูมันนี่ (TrueMoney)',
    shortLabel: 'TrueMoney',
    brandColor: '#FF6B00',
    textOnBrand: '#FFFFFF',
    logoFile: 'truemoney.png',
    iosUrlScheme: 'ascendmoney://',
    iosAppStoreUrl: 'https://apps.apple.com/th/app/truemoney/id663885752',
    androidPackage: 'th.co.truemoney.wallet',
    androidIntentUri:
      'intent://#Intent;scheme=ascendmoney;package=th.co.truemoney.wallet;end',
    scanGuideTh: 'เปิด TrueMoney > กด "สแกน" > เลือกรูป PromptPay QR จากอัลบั้ม',
  },
] as const;

export const BANK_REGISTRY: Record<ThaiBankCode, BankConfig> = THAI_BANKS.reduce(
  (acc, bank) => {
    acc[bank.code] = bank;
    return acc;
  },
  {} as Record<ThaiBankCode, BankConfig>,
);

/**
 * Look up a Thai bank configuration by code.
 */
export function getBankConfig(code: ThaiBankCode): BankConfig {
  return BANK_REGISTRY[code];
}

/**
 * Type guard checking whether a code is one of the 9 Thai bank/wallet codes.
 */
export function isThaiBankCode(code: string): code is ThaiBankCode {
  return Object.prototype.hasOwnProperty.call(BANK_REGISTRY, code);
}

/**
 * Return a localized display name for a receive-channel logo code (including PROMPTPAY).
 */
export function getChannelBankName(
  code: ChannelLogoCode,
  locale: 'th' | 'en' = 'th',
): string {
  if (code === 'PROMPTPAY') {
    return locale === 'en' ? 'PromptPay' : 'พร้อมเพย์ (PromptPay)';
  }
  return locale === 'en' ? getBankConfig(code).nameEn : getBankConfig(code).nameTh;
}

/**
 * Build platform-specific launch URLs and Thai scan guidance for 1-Tap Bank Launch.
 */
export function buildBankLaunchTarget(
  code: ThaiBankCode,
  platform: 'ios' | 'android' | 'web' = 'ios',
): BankLaunchTarget {
  const bank = getBankConfig(code);

  if (platform === 'android') {
    return {
      bank,
      platform,
      primaryUrl: bank.androidIntentUri,
      fallbackUrl: `https://play.google.com/store/apps/details?id=${bank.androidPackage}`,
      scanGuideTh: bank.scanGuideTh,
    };
  }

  if (platform === 'web') {
    return {
      bank,
      platform,
      primaryUrl: '',
      fallbackUrl: bank.iosAppStoreUrl,
      scanGuideTh: bank.scanGuideTh,
    };
  }

  return {
    bank,
    platform,
    primaryUrl: bank.iosUrlScheme,
    fallbackUrl: bank.iosAppStoreUrl,
    scanGuideTh: bank.scanGuideTh,
  };
}
