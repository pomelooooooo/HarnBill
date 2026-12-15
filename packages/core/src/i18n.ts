import type { AppLocale } from './types';

export const DICTIONARY = {
  th: {
    // Navigation
    'nav.home': 'หน้าหลัก',
    'nav.create': 'สร้างบิล',
    'nav.recurring': 'บิลประจำ',
    'nav.profile': 'โปรไฟล์ & บัญชี',

    // Auth & Social OAuth
    'auth.tagline': 'หารเป๊ะ โอนไว ปลอดภัยทุกบิล',
    'auth.heroDesc':
      'เข้าสู่ระบบเพื่อแยกโปรไฟล์ของใครของมัน พร้อมตั้งรหัส PIN 6 หลักหรือสแกนนิ้ว/สแกนหน้า',
    'auth.socialTitle': 'เข้าสู่ระบบ / สมัครสมาชิกด่วน',
    'auth.google': 'ดำเนินการต่อด้วย Google',
    'auth.line': 'ดำเนินการต่อด้วย LINE',
    'auth.facebook': 'ดำเนินการต่อด้วย Facebook',
    'auth.orEmail': 'หรือใช้อีเมล',
    'auth.login': 'เข้าสู่ระบบ',
    'auth.register': 'สมัครสมาชิก',
    'auth.displayName': 'ชื่อที่แสดง (เช่น แพม)',
    'auth.email': 'อีเมล',
    'auth.password': 'รหัสผ่าน',
    'auth.submitLogin': 'เข้าสู่ระบบด้วยอีเมล',
    'auth.submitRegister': 'สมัครสมาชิก & ตั้งรหัส PIN',
    'auth.demoSwitchTitle': 'สลับบัญชีทดสอบด่วน (Demo Accounts)',
    'auth.demoSwitchHint': 'แตะเพื่อเข้าใช้งานโปรไฟล์ตัวอย่างทันที',
    'auth.logout': 'ออกจากระบบ',
    'auth.signedOut': 'ออกจากระบบเรียบร้อยแล้ว',

    // PIN & Biometrics
    'pin.cardTitle': 'รหัส PIN 6 หลัก & Face ID / ลายนิ้วมือ',
    'pin.cardSub': 'ปกป้องรายการบิลและบัญชีรับเงิน PromptPay',
    'pin.unlockHeading': 'ใส่รหัส PIN 6 หลัก',
    'pin.unlockSub': 'กรอกรหัส PIN หรือกดสแกนหน้า/ลายนิ้วมือด้านล่าง',
    'pin.setupHeading': 'ตั้งรหัส PIN 6 หลักใหม่',
    'pin.setupSub': 'เลือกตัวเลข 6 หลักสำหรับล็อกแอป HarnBill',
    'pin.confirmHeading': 'ยืนยันรหัส PIN 6 หลักอีกครั้ง',
    'pin.skipForNow': 'ข้ามไปตั้งค่าภายหลัง',
    'pin.bioUnlock': 'ปลดล็อกด้วย Face ID / สแกนนิ้ว',
    'pin.wrongPin': 'รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่',
    'pin.mismatch': 'รหัส PIN ทั้ง 2 ครั้งไม่ตรงกัน',
    'pin.saved': 'ตั้งรหัส PIN 6 หลักเรียบร้อยแล้ว!',
    'pin.unlocked': 'ปลดล็อกแอปสำเร็จ!',
    'pin.bioVerified': 'ยืนยัน Face ID / ลายนิ้วมือ สำเร็จ!',
    'pin.lockApp': 'ล็อกแอปด้วย PIN',
    'pin.enabled': 'เปิดใช้งานแล้ว',
    'pin.notSet': 'ยังไม่ได้ตั้งรหัส PIN',
    'pin.setPin': 'ตั้งรหัส PIN',
    'pin.changePin': 'เปลี่ยน PIN',
    'pin.clearPin': 'ปิดรหัส PIN',
    'pin.biometricTitle': 'สแกนลายนิ้วมือ / Face ID',
    'pin.biometricSub': 'Face ID / Touch ID / Passkey',
    'pin.biometricOn': 'เปิดอยู่',
    'pin.biometricOff': 'ปิดอยู่',

    // Home Dashboard
    'home.hello': 'สวัสดี,',
    'home.tapProfile': 'แตะรูปโปรไฟล์เพื่อตั้งค่าบัญชี',
    'home.owedToYou': 'ยอดรอรับเงิน',
    'home.youOwe': 'ยอดที่คุณต้องโอน',
    'home.collectionDynamics': 'ความคืบหน้าการเก็บเงิน',
    'home.paidCount': 'จ่ายแล้ว {paid}/{total} คน',
    'home.unpaidCount': 'ค้างชำระ {count} คน',
    'home.myQrBannerTitle': 'บัญชีรับเงิน PromptPay ของคุณ',
    'home.myQrBannerSub': 'แตะเพื่อจัดการบัญชีหรือนำเข้า My QR',
    'home.filterAll': 'ทั้งหมด',
    'home.filterOwed': 'รอรับเงิน',
    'home.filterOwing': 'ต้องโอน',
    'home.badgeOwed': 'รอรับเงิน',
    'home.badgeOwing': 'โอนให้ {name}',
    'home.paidProgress': 'จ่ายแล้ว',
    'home.members': 'คน',
    'home.openPay': 'เปิดหน้าจ่ายเงิน →',
    'home.payMyShare': 'โอนส่วนของฉัน',
    'home.nudge': 'ทวงแบบสุภาพ',
    'home.approvePaid': 'อนุมัติรับเงินแล้ว',
    'home.deleteConfirm': 'ยืนยันลบบิลนี้ถาวร?',
    'home.deleteYes': 'ยืนยันลบ',
    'home.cancel': 'ยกเลิก',
    'home.emptyTitle': 'เคลียร์ครบทุกบิลแล้ว!',
    'home.emptySub': 'บิลที่จ่ายครบทุกคนจะถูกย้ายไปเก็บในประวัติอัตโนมัติ',

    // Rich Alert Toasts
    'toast.billCreated': 'สร้างบิล "{title}" สำเร็จแล้ว!',
    'toast.billDeleted': 'ลบบิลออกจากระบบเรียบร้อยแล้ว',
    'toast.copyLink': 'คัดลอกลิงก์',
    'toast.linkCopied': 'คัดลอกลิงก์แชร์บิลแล้ว!',
    'toast.friendAdded': 'เพิ่มเพื่อน "{name}" เข้าสมาชิกหารบิลแล้ว!',
    'toast.friendRemoved': 'ลบรายชื่อเพื่อนเรียบร้อยแล้ว',
    'toast.inviteCopied': 'คัดลอกลิงก์เชิญเพื่อนแล้ว! พร้อมส่งเข้า LINE',
    'toast.profileSaved': 'บันทึกโปรไฟล์เรียบร้อยแล้ว',
    'toast.channelSaved': 'บันทึกบัญชีรับเงินเรียบร้อยแล้ว',
    'toast.settledArchived': 'บิล "{title}" จ่ายครบทุกคนแล้ว ย้ายเข้าประวัติเรียบร้อย!',

    // Create Bill
    'create.title': 'สร้างบิลหารค่าใช้จ่าย',
    'create.amountLabel': 'ยอดรวมทั้งหมด (บาท)',
    'create.billTitlePlaceholder': 'ชื่อบิล เช่น ชาบูฉลองปิดโปรเจกต์',
    'create.modeEqual': 'หารเท่ากัน',
    'create.modeItemized': 'แยกรายเมนู',
    'create.scanReceipt': 'สแกนใบเสร็จด้วย AI',
    'create.receiveChannel': 'รับเงินเข้าบัญชี',
    'create.selectFriends': 'เลือกเพื่อนที่ร่วมหาร',
    'create.inviteFriendBtn': 'เชิญเพื่อนด้วย QR / ลิงก์',
    'create.addFriendPlaceholder': '+ เพิ่มชื่อเพื่อน...',
    'create.addItem': '+ เพิ่มรายการอาหาร',
    'create.submit': 'สร้างบิล & รับลิงก์ PromptPay',

    // Recurring Bills
    'recurring.title': 'บิลรายเดือน & หารตี้ประจำ',
    'recurring.subtitle': 'รองรับทั้งยอดคงที่ (Fix) และยอดผันแปร (ค่าน้ำ/ค่าไฟ)',
    'recurring.addCustom': '+ เพิ่มบิลเอง',
    'recurring.quickServices': 'เลือกบริการยอดฮิต',
    'recurring.issueThisMonth': 'ออกบิลเดือนนี้',
    'recurring.lastMonth': 'เดือนก่อน {amount}',
    'recurring.addOneTime': '+ เพิ่มรายการพิเศษเฉพาะเดือนนี้',
    'recurring.deleteConfirm': 'ยืนยันลบบิลประจำนี้?',
    'recurring.fixed': 'ยอดคงที่ (Fix)',
    'recurring.variable': 'ยอดไม่คงที่ (Variable)',
    'recurring.dayOfMonth': 'ทุกวันที่ {day} ของเดือน',

    // Friend QR & Friends List
    'friend.cardTitle': 'เชิญเพื่อนหารบิล (QR & ลิงก์)',
    'friend.cardSub': 'สแกน QR โปรไฟล์หรือส่งลิงก์เชิญเพื่อนเข้ากลุ่มหารบิล',
    'friend.count': '{count} คน',
    'friend.myQrTitle': 'QR โปรไฟล์เชิญเพื่อนหารบิล',
    'friend.myQrHint': 'ให้เพื่อนสแกนเพื่อแอดเป็นสมาชิกหารบิลทันที',
    'friend.friendCodeLabel': 'รหัสเพื่อนของคุณ',
    'friend.copyInviteLink': 'คัดลอกลิงก์เชิญ',
    'friend.scanFriendQr': 'สแกน / อัปโหลดรูป QR เพื่อน',
    'friend.enterCodePlaceholder': 'กรอกรหัสเพื่อน เช่น HB-NUT888',
    'friend.addBtn': 'เพิ่มเพื่อน',
    'friend.inviteBillLink': 'คัดลอกลิงก์เชิญเข้าบิลนี้',

    // Invite Accept Page
    'invite.heading': 'คำเชิญร่วมหารบิลบน HarnBill',
    'invite.invitedBy': '{name} เชิญคุณเป็นเพื่อนหารบิล',
    'invite.joinBill': 'พร้อมเข้าร่วมบิล "{title}"',
    'invite.acceptBtn': 'ยอมรับคำเชิญ & เพิ่มเพื่อน',
    'invite.loginFirstBtn': 'เข้าสู่ระบบเพื่อรับคำเชิญ',
    'invite.notFound': 'ไม่พบลิงก์คำเชิญหรือรหัสเพื่อนนี้',
    'invite.accepted': 'เพิ่ม {name} เป็นเพื่อนเรียบร้อยแล้ว!',

    // Profile, Settings, History & Channels
    'profile.title': 'โปรไฟล์ & การตั้งค่า',
    'profile.switchDemo': 'สลับบัญชีทดสอบ',
    'profile.securityTitle': 'ความปลอดภัยแอป',
    'profile.editTitle': 'ตั้งค่าโปรไฟล์ & ธนาคารประจำ',
    'profile.displayName': 'ชื่อที่แสดง',
    'profile.phone': 'เบอร์โทรศัพท์',
    'profile.avatarColor': 'สีโปรไฟล์ (Avatar)',
    'profile.defaultBank': 'แอปธนาคารหลักที่ใช้โอนเงิน',
    'profile.saveBtn': 'บันทึกโปรไฟล์',
    'profile.historyTitle': 'ประวัติบิลที่จ่ายครบแล้ว',
    'profile.historyEmpty': 'ยังไม่มีบิลที่ปิดยอดแล้ว',
    'profile.channelsTitle': 'บัญชีรับเงิน PromptPay & My QR',
    'profile.importMyQr': 'นำเข้ารูป PromptPay QR (ไม่ต้องพิมพ์เลขเอง)',

    // Guest Pay & Payment Success Celebration
    'pay.backHome': 'กลับหน้าหลัก',
    'pay.selectYourName': 'เลือกชื่อของคุณเพื่อดูยอดโอน',
    'pay.settledTitle': 'บิลนี้จ่ายครบเรียบร้อยแล้ว!',
    'pay.settledSub': 'ซ่อน PromptPay QR อัตโนมัติเพื่อป้องกันการโอนซ้ำ',
    'pay.breakdown': 'ดูรายละเอียดรายการหาร',
    'pay.saveQr': 'บันทึกรูป QR',
    'pay.copyPromptPay': 'คัดลอกเลขบัญชี',
    'pay.chooseBank': 'เลือกแอปธนาคารเพื่อสแกนจ่ายใน 1 แตะ',
    'pay.openBankCta': 'เปิดแอป {bank} เพื่อโอน {amount}',
    'pay.uploadSlip': 'แนบสลิปโอนเงิน (ตรวจ BOT Mini-QR อัตโนมัติ)',
    'pay.verifyingSlip': 'กำลังตรวจสอบสลิป...',
    'pay.successTitle': 'จ่ายเงินสำเร็จ!',
    'pay.successSub': 'ระบบบันทึกยอดชำระของ {name} จำนวน {amount} เรียบร้อยแล้ว',
    'pay.refLabel': 'เลขอ้างอิง: {ref}',
    'pay.doneBtn': 'เรียบร้อย',
  },
  en: {
    // Navigation
    'nav.home': 'Home',
    'nav.create': 'Split Bill',
    'nav.recurring': 'Recurring',
    'nav.profile': 'Profile & Wallet',

    // Auth & Social OAuth
    'auth.tagline': 'Split smart, pay via PromptPay in 1 tap',
    'auth.heroDesc':
      'Sign in to your personal profile with 6-digit PIN & Face ID / Fingerprint protection.',
    'auth.socialTitle': 'Sign in or Register instantly',
    'auth.google': 'Continue with Google',
    'auth.line': 'Continue with LINE',
    'auth.facebook': 'Continue with Facebook',
    'auth.orEmail': 'or continue with email',
    'auth.login': 'Sign In',
    'auth.register': 'Register',
    'auth.displayName': 'Display name (e.g. Pam)',
    'auth.email': 'Email address',
    'auth.password': 'Password',
    'auth.submitLogin': 'Sign In with Email',
    'auth.submitRegister': 'Create Account & Set PIN',
    'auth.demoSwitchTitle': 'Quick Demo Account Switcher',
    'auth.demoSwitchHint': 'Tap any demo user to preview isolated profiles',
    'auth.logout': 'Sign Out',
    'auth.signedOut': 'Signed out successfully',

    // PIN & Biometrics
    'pin.cardTitle': '6-Digit PIN & Face ID / Touch ID',
    'pin.cardSub': 'Protect your bills and PromptPay accounts',
    'pin.unlockHeading': 'Enter 6-Digit PIN',
    'pin.unlockSub': 'Enter your 6-digit PIN or use Face ID / Fingerprint below',
    'pin.setupHeading': 'Set New 6-Digit PIN',
    'pin.setupSub': 'Choose 6 digits to lock your HarnBill app',
    'pin.confirmHeading': 'Confirm Your 6-Digit PIN',
    'pin.skipForNow': 'Skip for now',
    'pin.bioUnlock': 'Unlock with Face ID / Touch ID',
    'pin.wrongPin': 'Incorrect PIN, please try again',
    'pin.mismatch': 'PIN codes did not match',
    'pin.saved': '6-digit PIN saved!',
    'pin.unlocked': 'App unlocked!',
    'pin.bioVerified': 'Face ID / Touch ID verified!',
    'pin.lockApp': 'Lock App with PIN',
    'pin.enabled': 'Enabled',
    'pin.notSet': 'Not configured',
    'pin.setPin': 'Set PIN',
    'pin.changePin': 'Change PIN',
    'pin.clearPin': 'Remove PIN',
    'pin.biometricTitle': 'Fingerprint / Face ID',
    'pin.biometricSub': 'Native Biometrics & WebAuthn Passkey',
    'pin.biometricOn': 'Enabled',
    'pin.biometricOff': 'Disabled',

    // Home Dashboard
    'home.hello': 'Hi,',
    'home.tapProfile': 'Tap avatar for Profile Settings',
    'home.owedToYou': 'Owed to You',
    'home.youOwe': 'You Owe',
    'home.collectionDynamics': 'Collection Dynamics',
    'home.paidCount': 'Paid {paid}/{total}',
    'home.unpaidCount': '{count} pending',
    'home.myQrBannerTitle': 'Your PromptPay Receive Channels',
    'home.myQrBannerSub': 'Tap to manage channels or import My QR',
    'home.filterAll': 'All',
    'home.filterOwed': 'To Receive',
    'home.filterOwing': 'To Pay',
    'home.badgeOwed': 'To Receive',
    'home.badgeOwing': 'Pay to {name}',
    'home.paidProgress': 'Paid',
    'home.members': 'members',
    'home.openPay': 'Open Pay Page →',
    'home.payMyShare': 'Pay My Share',
    'home.nudge': 'Polite Nudge',
    'home.approvePaid': 'Mark Paid',
    'home.deleteConfirm': 'Delete this bill permanently?',
    'home.deleteYes': 'Delete',
    'home.cancel': 'Cancel',
    'home.emptyTitle': 'All settled up!',
    'home.emptySub': 'Paid bills are automatically archived in History.',

    // Rich Alert Toasts
    'toast.billCreated': 'Bill "{title}" created successfully!',
    'toast.billDeleted': 'Bill deleted successfully',
    'toast.copyLink': 'Copy Link',
    'toast.linkCopied': 'Bill payment link copied!',
    'toast.friendAdded': 'Added "{name}" to your split friends!',
    'toast.friendRemoved': 'Friend removed',
    'toast.inviteCopied': 'Invite link copied! Ready to paste in LINE',
    'toast.profileSaved': 'Profile saved successfully',
    'toast.channelSaved': 'Payment channel saved',
    'toast.settledArchived': 'Bill "{title}" is fully paid and moved to History!',

    // Create Bill
    'create.title': 'Split the Bill',
    'create.amountLabel': 'Total Amount (THB)',
    'create.billTitlePlaceholder': 'Bill title e.g. Team Shabu Dinner',
    'create.modeEqual': 'Equal Split',
    'create.modeItemized': 'Itemized',
    'create.scanReceipt': 'AI Receipt Scan',
    'create.receiveChannel': 'Receive Channel',
    'create.selectFriends': 'Select Friends to Split',
    'create.inviteFriendBtn': 'Invite via QR / Link',
    'create.addFriendPlaceholder': '+ Add friend name...',
    'create.addItem': '+ Add menu item',
    'create.submit': 'Create Bill & PromptPay Link',

    // Recurring Bills
    'recurring.title': 'Monthly & Recurring Bills',
    'recurring.subtitle': 'Supports Fixed subscriptions & Variable utilities',
    'recurring.addCustom': '+ Custom Rule',
    'recurring.quickServices': 'Popular Services',
    'recurring.issueThisMonth': 'Issue This Month',
    'recurring.lastMonth': 'Last mo. {amount}',
    'recurring.addOneTime': '+ Add one-time extra item',
    'recurring.deleteConfirm': 'Delete this recurring rule?',
    'recurring.fixed': 'Fixed',
    'recurring.variable': 'Variable',
    'recurring.dayOfMonth': 'Every day {day} of month',

    // Friend QR & Friends List
    'friend.cardTitle': 'Invite Friends (QR & Link)',
    'friend.cardSub': 'Scan Profile QR or send an invite link to split bills',
    'friend.count': '{count} friends',
    'friend.myQrTitle': 'My Friend Profile QR',
    'friend.myQrHint': 'Friends can scan to join your bill-splitting circle',
    'friend.friendCodeLabel': 'Your Friend Code',
    'friend.copyInviteLink': 'Copy Invite Link',
    'friend.scanFriendQr': 'Scan / Upload Friend QR Image',
    'friend.enterCodePlaceholder': 'Enter code e.g. HB-NUT888',
    'friend.addBtn': 'Add Friend',
    'friend.inviteBillLink': 'Copy Invite Link for This Bill',

    // Invite Accept Page
    'invite.heading': 'HarnBill Friend Invitation',
    'invite.invitedBy': '{name} invited you to split bills together',
    'invite.joinBill': 'Includes bill "{title}"',
    'invite.acceptBtn': 'Accept Invite & Add Friend',
    'invite.loginFirstBtn': 'Sign In to Accept Invite',
    'invite.notFound': 'Invite link or friend code not found',
    'invite.accepted': 'You and {name} are now connected!',

    // Profile, Settings, History & Channels
    'profile.title': 'Profile & Settings',
    'profile.switchDemo': 'Switch Demo User',
    'profile.securityTitle': 'App Security',
    'profile.editTitle': 'Edit Profile & Default Bank',
    'profile.displayName': 'Display Name',
    'profile.phone': 'Phone Number',
    'profile.avatarColor': 'Avatar Color',
    'profile.defaultBank': 'Default Payer Bank App',
    'profile.saveBtn': 'Save Profile',
    'profile.historyTitle': 'Settled Bills History',
    'profile.historyEmpty': 'No settled bills yet',
    'profile.channelsTitle': 'PromptPay Receive Channels & My QR',
    'profile.importMyQr': 'Import PromptPay QR Image (Zero Typing)',

    // Guest Pay & Payment Success Celebration
    'pay.backHome': 'Back to Home',
    'pay.selectYourName': 'Select your name to view share',
    'pay.settledTitle': 'This bill is fully settled!',
    'pay.settledSub': 'PromptPay QR is hidden automatically to prevent duplicate transfers',
    'pay.breakdown': 'View split breakdown',
    'pay.saveQr': 'Save QR Image',
    'pay.copyPromptPay': 'Copy PromptPay ID',
    'pay.chooseBank': 'Choose your bank app for 1-Tap Pay',
    'pay.openBankCta': 'Open {bank} to pay {amount}',
    'pay.uploadSlip': 'Upload e-Slip (Instant BOT Mini-QR Verify)',
    'pay.verifyingSlip': 'Verifying e-Slip...',
    'pay.successTitle': 'Payment Successful!',
    'pay.successSub': 'Recorded {amount} payment from {name}',
    'pay.refLabel': 'Ref: {ref}',
    'pay.doneBtn': 'Done',
  },
} as const;

export type TranslationKey = keyof typeof DICTIONARY.th;

/**
 * Normalize an arbitrary locale string to a supported AppLocale ('th' | 'en').
 * Defaults to 'th'.
 */
export function normalizeLocale(value?: string | null): AppLocale {
  return value === 'en' ? 'en' : 'th';
}

/**
 * Translate a key for the given locale ('th' | 'en') with optional `{param}` interpolation.
 * Gracefully falls back to Thai or the raw key string if an unlisted key is passed.
 */
export function t(
  locale: AppLocale,
  key: TranslationKey | (string & {}),
  params?: Record<string, string | number>,
): string {
  const safeLocale = normalizeLocale(locale);
  const activeDict = DICTIONARY[safeLocale] as Record<string, string>;
  const fallbackDict = DICTIONARY.th as Record<string, string>;
  const template = activeDict[key] ?? fallbackDict[key] ?? key;

  if (!params) {
    return template;
  }

  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (fullMatch, token: string) => {
    const replacement = params[token];
    return replacement !== undefined ? String(replacement) : fullMatch;
  });
}
