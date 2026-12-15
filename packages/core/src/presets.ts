import type {
  BillCategoryPreset,
  RecurringServicePreset,
} from './types';

export const BILL_CATEGORIES: readonly BillCategoryPreset[] = [
  {
    id: 'food',
    labelTh: 'อาหาร/ชาบู',
    defaultTitleTh: 'ค่าอาหาร / ชาบู',
    accentColor: '#EA580C',
  },
  {
    id: 'cafe',
    labelTh: 'คาเฟ่/กาแฟ',
    defaultTitleTh: 'ค่ากาแฟ / คาเฟ่',
    accentColor: '#92400E',
  },
  {
    id: 'party',
    labelTh: 'ปาร์ตี้/แฮงเอาท์',
    defaultTitleTh: 'ค่าปาร์ตี้',
    accentColor: '#7C3AED',
  },
  {
    id: 'transport',
    labelTh: 'เดินทาง/น้ำมัน',
    defaultTitleTh: 'ค่ารถ / ค่าน้ำมัน',
    accentColor: '#0284C7',
  },
  {
    id: 'home',
    labelTh: 'ค่าห้อง/น้ำไฟ',
    defaultTitleTh: 'ค่าห้อง / น้ำไฟ',
    accentColor: '#0D9488',
  },
  {
    id: 'subscription',
    labelTh: 'หารแอป',
    defaultTitleTh: 'ค่าสมาชิกแอป',
    accentColor: '#E11D48',
  },
  {
    id: 'trip',
    labelTh: 'ทริปเที่ยว',
    defaultTitleTh: 'ทริปเที่ยว',
    accentColor: '#059669',
  },
  {
    id: 'other',
    labelTh: 'อื่นๆ',
    defaultTitleTh: 'ค่าใช้จ่ายอื่นๆ',
    accentColor: '#475569',
  },
] as const;

export const RECURRING_SERVICES: readonly RecurringServicePreset[] = [
  {
    id: 'netflix',
    labelTh: 'Netflix',
    defaultTitleTh: 'Netflix Premium (หารตี้)',
    defaultRuleType: 'FIXED',
    suggestedAmountBaht: 419,
    defaultDayOfMonth: 1,
    brandColor: '#E50914',
    logoFile: 'netflix.png',
  },
  {
    id: 'spotify',
    labelTh: 'Spotify',
    defaultTitleTh: 'Spotify Family',
    defaultRuleType: 'FIXED',
    suggestedAmountBaht: 219,
    defaultDayOfMonth: 5,
    brandColor: '#1DB954',
    logoFile: 'spotify.png',
  },
  {
    id: 'youtube',
    labelTh: 'YouTube',
    defaultTitleTh: 'YouTube Premium Family',
    defaultRuleType: 'FIXED',
    suggestedAmountBaht: 299,
    defaultDayOfMonth: 10,
    brandColor: '#FF0000',
    logoFile: 'youtube.png',
  },
  {
    id: 'icloud',
    labelTh: 'iCloud+',
    defaultTitleTh: 'iCloud+ 2TB Family',
    defaultRuleType: 'FIXED',
    suggestedAmountBaht: 349,
    defaultDayOfMonth: 15,
    brandColor: '#007AFF',
    logoFile: 'icloud.svg',
  },
  {
    id: 'rent',
    labelTh: 'ค่าเช่าห้อง',
    defaultTitleTh: 'ค่าเช่าห้องประจำเดือน',
    defaultRuleType: 'FIXED',
    suggestedAmountBaht: 12000,
    defaultDayOfMonth: 25,
    brandColor: '#0D9488',
    logoFile: null,
  },
  {
    id: 'electricity',
    labelTh: 'ค่าไฟ',
    defaultTitleTh: 'ค่าไฟฟ้าประจำเดือน',
    defaultRuleType: 'VARIABLE',
    suggestedAmountBaht: 0,
    defaultDayOfMonth: 25,
    brandColor: '#F59E0B',
    logoFile: null,
  },
  {
    id: 'water',
    labelTh: 'ค่าน้ำ',
    defaultTitleTh: 'ค่าน้ำประปาประจำเดือน',
    defaultRuleType: 'VARIABLE',
    suggestedAmountBaht: 0,
    defaultDayOfMonth: 25,
    brandColor: '#0EA5E9',
    logoFile: null,
  },
  {
    id: 'internet',
    labelTh: 'ค่าเน็ตบ้าน',
    defaultTitleTh: 'ค่าอินเทอร์เน็ตบ้าน',
    defaultRuleType: 'FIXED',
    suggestedAmountBaht: 599,
    defaultDayOfMonth: 1,
    brandColor: '#6366F1',
    logoFile: null,
  },
] as const;

export const TAX_SC_PRESETS = [
  { id: 'net', label: 'Net 0%', sc: 0, vat: 0 },
  { id: 'vat7', label: '+VAT 7%', sc: 0, vat: 7 },
  { id: 'sc10', label: '+SC 10%', sc: 10, vat: 0 },
  { id: 'sc10_vat7', label: '+SC 10% VAT 7%', sc: 10, vat: 7 },
] as const;

export const SPLIT_RATIO_PRESETS = [
  {
    id: 'EQUAL',
    labelTh: 'หารเท่า (50/50)',
    splitMode: 'EQUAL' as const,
    weights: [50, 50] as const,
  },
  {
    id: '60_40',
    labelTh: '60 / 40',
    splitMode: 'PERCENTAGE' as const,
    weights: [60, 40] as const,
  },
  {
    id: '70_30',
    labelTh: '70 / 30',
    splitMode: 'PERCENTAGE' as const,
    weights: [70, 30] as const,
  },
] as const;

export const QUICK_BILLING_DAYS = [1, 5, 15, 25, 28] as const;
export const QUICK_HEADCOUNTS = [2, 3, 4, 5, 6] as const;
export const DEFAULT_FRIEND_ROSTER = [
  'นัท (Host)',
  'มิ้นท์',
  'บอส',
  'พลอย',
  'เจมส์',
  'ฟ้า',
] as const;

export const AVATAR_COLOR_PRESETS = [
  '#2EA63A',
  '#141615',
  '#0D9488',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
  '#CA8A04',
] as const;
