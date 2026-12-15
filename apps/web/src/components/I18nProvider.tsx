"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  normalizeLocale,
  t as coreTranslate,
  type AppLocale,
} from "@harnbill/core";

const LOCALE_STORAGE_KEY = "harnbill_locale";

const WEB_UI_FALLBACK: Record<AppLocale, Record<string, string>> = {
  th: {
    "app.tagline": "หารเป๊ะ โอนไว ปลอดภัยทุกบิล",
    "login.heroDesc":
      "เข้าสู่ระบบเพื่อแยกโปรไฟล์ของใครของมัน พร้อมตั้งรหัส PIN 6 หลักหรือสแกนนิ้ว/สแกนหน้า",
    "login.socialTitle": "เข้าสู่ระบบ / สมัครสมาชิกด่วน",
    "login.google": "ดำเนินการต่อด้วย Google",
    "login.line": "ดำเนินการต่อด้วย LINE",
    "login.facebook": "ดำเนินการต่อด้วย Facebook",
    "login.orEmail": "หรือใช้อีเมล",
    "login.tabLogin": "เข้าสู่ระบบ",
    "login.tabRegister": "สมัครสมาชิก",
    "login.phName": "ชื่อแสดงผล (เช่น แพม)",
    "login.phEmail": "อีเมลของคุณ",
    "login.phPassword": "รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)",
    "login.submitLogin": "เข้าสู่ระบบด้วยอีเมล",
    "login.submitRegister": "สมัครสมาชิกและตั้ง PIN",
    "login.demoTitle": "สลับบัญชีทดสอบด่วน (1-Tap Demo)",
    "login.pinBadgeTitle": "รองรับรหัส PIN 6 หลัก & สแกนหน้า/นิ้ว",
    "login.pinBadgeSub": "ป้องกันคนอื่นเปิดดูบิลและบัญชีพร้อมเพย์ของคุณ",
    "login.loading": "กำลังดำเนินการ...",
    "login.failed": "เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบข้อมูล",

    "pin.setupHeading": "ตั้งรหัส PIN 6 หลักใหม่",
    "pin.setupSub": "เลือกตัวเลข 6 หลักสำหรับล็อกแอป HarnBill",
    "pin.unlockHeading": "ใส่รหัส PIN 6 หลัก",
    "pin.unlockSub": "กรอกรหัส PIN 6 หลัก หรือสแกนหน้า/ลายนิ้วมือด้านล่าง",
    "pin.bioUnlock": "ปลดล็อกด้วย Face ID / สแกนนิ้ว",
    "pin.enableBioOnSetup": "เปิดใช้ Face ID / ลายนิ้วมือ บนอุปกรณ์นี้ด้วย",
    "pin.skip": "ข้ามไปตั้งทีหลัง",
    "pin.wrong": "รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่",
    "pin.saved": "ตั้งรหัส PIN 6 หลักเรียบร้อยแล้ว!",
    "pin.unlocked": "ปลดล็อกแอปสำเร็จ!",
    "pin.bioVerified": "ยืนยัน Face ID / ลายนิ้วมือ สำเร็จ!",
    "pin.bioUnavailable":
      "เบราว์เซอร์/อุปกรณ์นี้ยังไม่พร้อมใช้งานสแกนนิ้ว กรุณาใส่รหัส PIN 6 หลัก",

    "paySuccess.title": "จ่ายเงินสำเร็จ!",
    "paySuccess.archivedSub": "{title} • ย้ายเข้าประวัติบิลที่ปิดแล้วอัตโนมัติ",
    "paySuccess.verifiedSub": "{title} • ยืนยันยอดชำระเรียบร้อยแล้ว",
    "paySuccess.done": "เรียบร้อย",

    "fqr.title": "QR โปรไฟล์เชิญเพื่อนหารบิล",
    "fqr.billBadge": "เชิญเข้าบิล: {title}",
    "fqr.hint": "ให้เพื่อนสแกนเพื่อแอดเป็นสมาชิกหารบิลทันที",
    "fqr.copyLink": "คัดลอกลิงก์เชิญ",
    "fqr.uploadScan": "อัปโหลด / สแกน QR เพื่อน",
    "fqr.codePh": "กรอกรหัส HB-XXXXXX หรือวางลิงก์เชิญ",
    "fqr.addBtn": "+ เพิ่มเพื่อน",
    "fqr.copied": "คัดลอกลิงก์เชิญเพื่อนแล้ว! พร้อมส่งเข้า LINE",
    "fqr.friendAdded": "เพิ่มเพื่อน \"{name}\" เข้าสมาชิกหารบิลแล้ว!",
    "fqr.qrDecodeFail": "ไม่พบรหัสเพื่อนในรูป กรุณากรอกรหัส HB-XXXXXX ด้านล่าง",

    "invite.headerSub": "คำเชิญเพื่อนหารบิล HarnBill",
    "invite.notFoundTitle": "ไม่พบคำเชิญหรือรหัสไม่ถูกต้อง",
    "invite.notFoundSub": "ตรวจสอบลิงก์เชิญกับเพื่อนอีกครั้ง หรือกลับไปหน้าหลัก",
    "invite.backHome": "กลับหน้าหลัก HarnBill",
    "invite.inviterLabel": "{name} เชิญคุณเป็นเพื่อนหารบิล",
    "invite.billInviteTitle": "พร้อมเข้าร่วมหารบิลนี้ทันที",
    "invite.selfNote": "นี่คือลิงก์เชิญโปรไฟล์ของคุณเอง สามารถคัดลอกส่งให้เพื่อนได้เลย",
    "invite.loginPrompt": "เข้าสู่ระบบด้วย Google / LINE / Facebook เพื่อยอมรับคำเชิญอัตโนมัติ",
    "invite.loginCta": "เข้าสู่ระบบเพื่อยอมรับคำเชิญ →",
    "invite.acceptBillCta": "ยอมรับคำเชิญ & เปิดหน้าจ่ายบิล →",
    "invite.acceptFriendCta": "ยอมรับคำเชิญ & เพิ่มเป็นเพื่อน",
    "invite.accepting": "กำลังเชื่อมต่อเพื่อน...",

    "nav.home": "หน้าหลัก",
    "nav.create": "สร้างบิล",
    "nav.recurring": "รายเดือน",
    "nav.profile": "โปรไฟล์",

    "home.hello": "สวัสดี, {name}",
    "home.tapProfile": "แตะรูปเพื่อเปิด Setting Profile",
    "home.kpiOwed": "รอเพื่อนโอน",
    "home.kpiOwing": "เราต้องโอนเพื่อน",
    "home.progressTitle": "ความคืบหน้าเก็บเงินเดือนนี้",
    "home.collected": "เก็บได้ {amount}",
    "home.outstanding": "คงค้าง {amount}",
    "home.dirAll": "ทั้งหมด",
    "home.dirOwed": "รอรับเงิน",
    "home.dirOwing": "ต้องโอน",
    "home.ownerBadge": "รอรับเงิน",
    "home.owingBadge": "ต้องโอนให้ {name}",
    "home.monthlyBadge": "รายเดือน",
    "home.paidRatio": "จ่ายแล้ว {paid}/{total} คน",
    "home.confirmDeleteQ": "ยืนยันลบบิลนี้ถาวร?",
    "home.cancel": "ยกเลิก",
    "home.confirmDelete": "ยืนยันลบ",
    "home.groupLink": "ลิงก์กลุ่ม",
    "home.inviteToBill": "เชิญเพื่อน",
    "home.openPay": "เปิดหน้าจ่ายเงิน →",
    "home.payMyShare": "จ่ายส่วนของฉัน {amount} →",
    "home.nudge": "ทวง",
    "home.emptyTitle": "ไม่มีบิลค้างชำระแล้ว!",
    "home.emptySub": "บิลที่จ่ายครบถูกย้ายเข้าประวัติในแท็บโปรไฟล์เรียบร้อย",
    "home.newBillCta": "+ สร้างบิลใหม่",
    "home.inviteCta": "+ เชิญเพื่อน",

    "toast.billCreated": "สร้างบิล \"{title}\" สำเร็จแล้ว!",
    "toast.billDeleted": "ลบบิลออกจากระบบเรียบร้อยแล้ว",
    "toast.copyLinkBtn": "คัดลอกลิงก์",
    "toast.groupCopied": "คัดลอกลิงก์กลุ่มแล้ว!",
    "toast.profileSaved": "บันทึกโปรไฟล์เรียบร้อยแล้ว",
    "toast.signedOut": "ออกจากระบบเรียบร้อยแล้ว",

    "create.headerSub": "สร้างบิลใหม่ (Split the Bill)",
    "create.titlePh": "ชื่อบิล เช่น หมูกระทะหน้ามอ",
    "create.equal": "หารเท่า",
    "create.itemized": "ตามเมนู",
    "create.channelShort": "บัญชีรับ",
    "create.pickFriends": "เลือกเพื่อนร่วมหาร ({count} คน)",
    "create.inviteQrBtn": "QR เชิญเพื่อน",
    "create.addFriendPh": "เพิ่มชื่อเพื่อน...",
    "create.addBtn": "+ เพิ่ม",
    "create.addItem": "+ เพิ่มรายการอาหาร",
    "create.receiveAccount": "รับเงินเข้าบัญชี",
    "create.submit": "สร้างบิลและรับลิงก์แชร์",
    "create.submitting": "กำลังสร้างบิล...",

    "rec.headerSub": "บิลรายเดือนอัตโนมัติ",
    "rec.headerCount": "{count} รายการประจำ",
    "rec.addCustom": "เพิ่มบิลเอง",
    "rec.popularTitle": "เลือกบริการยอดนิยม (แตะเพื่อสร้างบิลประจำ)",
    "rec.variableBadge": "มียอดไม่ Fix",
    "rec.fixedBadge": "Fix คงที่",
    "rec.everyDay": "ทุกวันที่ {day}",
    "rec.confirmDeleteRule": "ยืนยันลบบิลประจำนี้?",
    "rec.issueBtn": "ออกบิลเดือนนี้",

    "prof.title": "โปรไฟล์ & ตั้งค่า",
    "prof.logout": "ออกจากระบบ",
    "prof.switchAccount": "สลับบัญชีทดสอบ",
    "prof.friendTitle": "เชิญเพื่อนหารบิล (QR & ลิงก์)",
    "prof.friendSub": "สแกน QR โปรไฟล์หรือส่งลิงก์เพิ่มสมาชิก",
    "prof.friendsCount": "{count} เพื่อน",
    "prof.showMyQr": "QR โปรไฟล์ฉัน",
    "prof.copyInvite": "ส่งลิงก์เชิญ",
    "prof.secTitle": "ความปลอดภัย (Security)",
    "prof.pinLock": "รหัสผ่าน PIN 6 หลัก",
    "prof.pinEnabledStatus": "เปิดใช้งานอยู่ • พร้อมล็อกหน้าจอ",
    "prof.pinDisabledStatus": "ยังไม่ได้ตั้งรหัส PIN",
    "prof.setPin": "ตั้งรหัส PIN",
    "prof.changePin": "เปลี่ยน PIN",
    "prof.lockNow": "ล็อกแอป",
    "prof.bioLock": "สแกนลายนิ้วมือ / สแกนหน้า",
    "prof.bioSub": "Face ID / Touch ID / WebAuthn",
    "prof.bioOn": "เปิดอยู่",
    "prof.bioOff": "ปิดอยู่",
    "prof.editTitle": "ตั้งค่าโปรไฟล์ & ธนาคารประจำ",
    "prof.phonePh": "เบอร์โทรศัพท์ (ไม่บังคับ)",
    "prof.defaultBankLabel": "ธนาคารหลักที่ใช้จ่ายเงิน",
    "prof.save": "บันทึก",
    "prof.histTitle": "ประวัติบิลที่จ่ายครบแล้ว",
    "prof.histEmpty": "ยังไม่มีบิลที่ปิดยอดแล้ว",
    "prof.channelsTitle": "บัญชีรับเงิน PromptPay & My QR",
    "prof.importMyQr": "นำเข้าจากรูป My QR ธนาคาร (0-typing)",
    "prof.addChannelTitle": "เพิ่มบัญชีรับเงินใหม่",
    "prof.promptPayPh": "เบอร์พร้อมเพย์ 10 หลัก หรือ เลขบัตร 13 หลัก",
    "prof.payeePh": "ชื่อผู้รับเงิน",
    "prof.channelLabelPh": "ชื่อเรียก (เช่น กสิกรหลัก)",
    "prof.saveChannel": "+ บันทึกบัญชีรับเงิน",

    "guest.settledBadge": "ปิดบิลแล้ว (SETTLED)",
    "guest.paidBadge": "จ่ายแล้ว {paid}/{total}",
    "guest.billTotal": "รวมบิล {amount}",
    "guest.itemsOf": "รายการของ {name}",
    "guest.itemizedHint": "แตะเพื่อเลือกรายการที่ทาน (คำนวณสัดส่วนอัตโนมัติ)",
    "guest.bundleHint": "รายละเอียดรายการในบิล",
    "guest.splitAmong": "หาร {count} คน",
    "guest.allSettledTitle": "บิลนี้ปิดยอดครบทุกคนแล้ว!",
    "guest.memberPaidTitle": "{name} ชำระเรียบร้อยแล้ว",
    "guest.qrHiddenSub": "ยอด {amount} • ซ่อน QR อัตโนมัติแล้ว",
    "guest.saveQr": "บันทึก QR",
    "guest.copyAccount": "คัดลอกเลขบัญชี",
    "guest.copyLink": "คัดลอกลิงก์",
    "guest.pickBank": "เลือกแอปธนาคารของคุณ",
    "guest.savedOnDevice": "จำค่าไว้ในเครื่อง",
    "guest.payViaBank": "จ่าย {amount} ผ่าน {bank}",
    "guest.slipTitle": "แนบสลิปโอนเงิน (ตรวจ BOT Mini-QR)",
    "guest.slipSub": "สแกน QR บนสลิปในเครื่องทันที ป้องกันสลิปซ้ำอัตโนมัติ",
    "guest.verifyingSlip": "กำลังตรวจสลิป...",
    "guest.uploadSlip": "อัปโหลดสลิป",
    "guest.demoQr": "ทดสอบ QR",
    "guest.slipVerified": "✅ ยืนยันสลิปสำเร็จ",
    "guest.slipDuplicate": "🚫 ตรวจพบสลิปซ้ำ",
    "guest.slipPending": "⏳ รอโฮสต์ตรวจสอบสลิป",
  },
  en: {
    "app.tagline": "Split smart, pay via PromptPay in 1 tap",
    "login.heroDesc":
      "Sign in to your own personal profile with 6-digit PIN & Face ID / Fingerprint protection.",
    "login.socialTitle": "Sign in or Register instantly",
    "login.google": "Continue with Google",
    "login.line": "Continue with LINE",
    "login.facebook": "Continue with Facebook",
    "login.orEmail": "or continue with email",
    "login.tabLogin": "Sign In",
    "login.tabRegister": "Register",
    "login.phName": "Display name (e.g. Pam)",
    "login.phEmail": "Your email address",
    "login.phPassword": "Password (min 6 characters)",
    "login.submitLogin": "Sign In with Email",
    "login.submitRegister": "Create Account & Set PIN",
    "login.demoTitle": "Quick Demo Profile Switch (1-Tap)",
    "login.pinBadgeTitle": "6-Digit PIN & Face ID / Touch ID",
    "login.pinBadgeSub": "Protect your bills and PromptPay accounts",
    "login.loading": "Please wait...",
    "login.failed": "Authentication failed. Please check your details.",

    "pin.setupHeading": "Set New 6-Digit PIN",
    "pin.setupSub": "Choose 6 digits to lock your HarnBill app",
    "pin.unlockHeading": "Enter 6-Digit PIN",
    "pin.unlockSub": "Enter your 6-digit PIN or tap Face ID / Fingerprint below",
    "pin.bioUnlock": "Unlock with Face ID / Touch ID",
    "pin.enableBioOnSetup": "Also enable Face ID / Touch ID on this device",
    "pin.skip": "Skip for now",
    "pin.wrong": "Incorrect PIN. Please try again.",
    "pin.saved": "6-digit PIN saved!",
    "pin.unlocked": "App unlocked!",
    "pin.bioVerified": "Face ID / Touch ID verified!",
    "pin.bioUnavailable":
      "Biometrics unavailable on this browser — please enter your 6-digit PIN.",

    "paySuccess.title": "Payment Successful!",
    "paySuccess.archivedSub": "{title} • Archived into Settled History",
    "paySuccess.verifiedSub": "{title} • Payment verified",
    "paySuccess.done": "Done",

    "fqr.title": "My Friend Profile QR",
    "fqr.billBadge": "Bill Invite: {title}",
    "fqr.hint": "Friends can scan to join your bill-splitting circle",
    "fqr.copyLink": "Copy Invite Link",
    "fqr.uploadScan": "Upload / Scan Friend QR",
    "fqr.codePh": "Enter HB-XXXXXX or paste invite link",
    "fqr.addBtn": "+ Add Friend",
    "fqr.copied": "Invite link copied! Ready to paste in LINE",
    "fqr.friendAdded": "Added \"{name}\" to your split friends!",
    "fqr.qrDecodeFail": "Could not find a friend code in image. Enter HB-XXXXXX below.",

    "invite.headerSub": "HarnBill Friend & Bill Invitation",
    "invite.notFoundTitle": "Invite Not Found or Expired",
    "invite.notFoundSub": "Please check the invite link with your friend or return home.",
    "invite.backHome": "Back to HarnBill Home",
    "invite.inviterLabel": "{name} invited you to split bills",
    "invite.billInviteTitle": "Invited to join this bill immediately",
    "invite.selfNote": "This is your own invite link — copy and share it with friends!",
    "invite.loginPrompt": "Sign in with Google / LINE / Facebook to accept automatically",
    "invite.loginCta": "Sign In to Accept Invite →",
    "invite.acceptBillCta": "Accept & Open Bill Payment →",
    "invite.acceptFriendCta": "Accept & Add Friend",
    "invite.accepting": "Connecting friend...",

    "nav.home": "Home",
    "nav.create": "Split Bill",
    "nav.recurring": "Monthly",
    "nav.profile": "Profile",

    "home.hello": "Hi, {name}",
    "home.tapProfile": "Tap avatar for Profile Settings",
    "home.kpiOwed": "Owed to You",
    "home.kpiOwing": "You Owe",
    "home.progressTitle": "Monthly Collection Progress",
    "home.collected": "Collected {amount}",
    "home.outstanding": "Pending {amount}",
    "home.dirAll": "All",
    "home.dirOwed": "To Receive",
    "home.dirOwing": "To Pay",
    "home.ownerBadge": "To Receive",
    "home.owingBadge": "Pay to {name}",
    "home.monthlyBadge": "Monthly",
    "home.paidRatio": "Paid {paid}/{total} members",
    "home.confirmDeleteQ": "Delete this bill permanently?",
    "home.cancel": "Cancel",
    "home.confirmDelete": "Delete",
    "home.groupLink": "Group Link",
    "home.inviteToBill": "Invite",
    "home.openPay": "Open Payment →",
    "home.payMyShare": "Pay My Share {amount} →",
    "home.nudge": "Nudge",
    "home.emptyTitle": "All settled up!",
    "home.emptySub": "Paid bills are automatically archived in Profile History.",
    "home.newBillCta": "+ Create Bill",
    "home.inviteCta": "+ Invite Friend",

    "toast.billCreated": "Bill \"{title}\" created successfully!",
    "toast.billDeleted": "Bill deleted successfully",
    "toast.copyLinkBtn": "Copy Link",
    "toast.groupCopied": "Group payment link copied!",
    "toast.profileSaved": "Profile saved successfully",
    "toast.signedOut": "Signed out successfully",

    "create.headerSub": "Create New Bill (Split the Bill)",
    "create.titlePh": "Bill title e.g. Shabu Dinner",
    "create.equal": "Equal",
    "create.itemized": "By Item",
    "create.channelShort": "Payee",
    "create.pickFriends": "Select Split Members ({count})",
    "create.inviteQrBtn": "Invite QR",
    "create.addFriendPh": "Add friend name...",
    "create.addBtn": "+ Add",
    "create.addItem": "+ Add menu item",
    "create.receiveAccount": "Receive into PromptPay Account",
    "create.submit": "Create Bill & Get Share Link",
    "create.submitting": "Creating bill...",

    "rec.headerSub": "Automated Monthly Bills",
    "rec.headerCount": "{count} Recurring Rules",
    "rec.addCustom": "Add Custom",
    "rec.popularTitle": "Popular Services (Tap to create monthly split)",
    "rec.variableBadge": "Variable",
    "rec.fixedBadge": "Fixed",
    "rec.everyDay": "Day {day} monthly",
    "rec.confirmDeleteRule": "Delete this recurring bill?",
    "rec.issueBtn": "Issue This Month",

    "prof.title": "Profile & Settings",
    "prof.logout": "Sign Out",
    "prof.switchAccount": "Quick Switch Demo User",
    "prof.friendTitle": "Invite Friends (QR & Link)",
    "prof.friendSub": "Scan Profile QR or send invite link to split bills",
    "prof.friendsCount": "{count} friends",
    "prof.showMyQr": "My Profile QR",
    "prof.copyInvite": "Copy Invite Link",
    "prof.secTitle": "App Security",
    "prof.pinLock": "6-Digit App PIN",
    "prof.pinEnabledStatus": "Enabled • Ready to lock screen",
    "prof.pinDisabledStatus": "No PIN configured yet",
    "prof.setPin": "Set PIN",
    "prof.changePin": "Change PIN",
    "prof.lockNow": "Lock Now",
    "prof.bioLock": "Fingerprint / Face ID",
    "prof.bioSub": "Native Biometric & WebAuthn",
    "prof.bioOn": "Enabled",
    "prof.bioOff": "Disabled",
    "prof.editTitle": "Edit Profile & Default Bank",
    "prof.phonePh": "Phone number (optional)",
    "prof.defaultBankLabel": "Default Payer Bank App",
    "prof.save": "Save",
    "prof.histTitle": "Settled Bills History",
    "prof.histEmpty": "No settled bills yet",
    "prof.channelsTitle": "Receive Accounts & My QR",
    "prof.importMyQr": "Import from Bank My QR Image (0-typing)",
    "prof.addChannelTitle": "Add Receive Account",
    "prof.promptPayPh": "10-digit Mobile or 13-digit National ID",
    "prof.payeePh": "Payee display name",
    "prof.channelLabelPh": "Account label (e.g. Main KBank)",
    "prof.saveChannel": "+ Save Receive Account",

    "guest.settledBadge": "SETTLED",
    "guest.paidBadge": "Paid {paid}/{total}",
    "guest.billTotal": "Bill total {amount}",
    "guest.itemsOf": "{name}'s Items",
    "guest.itemizedHint": "Tap items you had (share recalculates live)",
    "guest.bundleHint": "Bill item breakdown",
    "guest.splitAmong": "Split by {count}",
    "guest.allSettledTitle": "Everyone has settled this bill!",
    "guest.memberPaidTitle": "{name} has paid",
    "guest.qrHiddenSub": "Amount {amount} • QR hidden automatically",
    "guest.saveQr": "Save QR",
    "guest.copyAccount": "Copy Account",
    "guest.copyLink": "Copy Link",
    "guest.pickBank": "Choose Your Banking App",
    "guest.savedOnDevice": "Saved on device",
    "guest.payViaBank": "Pay {amount} via {bank}",
    "guest.slipTitle": "Verify Transfer Slip (BOT Mini-QR)",
    "guest.slipSub": "Instant on-device slip QR check with anti-duplicate guard",
    "guest.verifyingSlip": "Verifying slip...",
    "guest.uploadSlip": "Upload Slip",
    "guest.demoQr": "Test QR",
    "guest.slipVerified": "✅ Slip Verified",
    "guest.slipDuplicate": "🚫 Duplicate Slip Rejected",
    "guest.slipPending": "⏳ Waiting for Host Review",
  },
};

function interpolate(
  template: string,
  params?: Record<string, string | number>,
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`,
  );
}

export interface I18nContextValue {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  syncLocale: (preferred?: AppLocale | string | null) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  initialLocale = "th",
  children,
}: {
  initialLocale?: AppLocale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<AppLocale>(() =>
    normalizeLocale(initialLocale),
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === "th" || saved === "en") {
      setLocaleState(saved);
      document.documentElement.lang = saved;
    } else {
      document.documentElement.lang = normalizeLocale(initialLocale);
    }
  }, [initialLocale]);

  const setLocale = useCallback((next: AppLocale) => {
    const normalized = normalizeLocale(next);
    setLocaleState(normalized);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, normalized);
      } catch {
        // ignore storage restrictions
      }
      document.documentElement.lang = normalized;
    }
    void fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferredLocale: normalized }),
    }).catch(() => {
      // ignore unauthenticated pages
    });
  }, []);

  const syncLocale = useCallback((preferred?: AppLocale | string | null) => {
    if (!preferred) return;
    if (typeof window !== "undefined") {
      const existing = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (existing === "th" || existing === "en") {
        return;
      }
    }
    const normalized = normalizeLocale(preferred);
    setLocaleState(normalized);
    if (typeof document !== "undefined") {
      document.documentElement.lang = normalized;
    }
  }, []);

  const translate = useCallback(
    (key: string, params?: Record<string, string | number>): string => {
      const fromCore = coreTranslate(locale, key, params);
      if (fromCore !== key) {
        return fromCore;
      }
      const localTemplate =
        WEB_UI_FALLBACK[locale]?.[key] ?? WEB_UI_FALLBACK.th[key];
      if (localTemplate) {
        return interpolate(localTemplate, params);
      }
      return fromCore;
    },
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      syncLocale,
      t: translate,
    }),
    [locale, setLocale, syncLocale, translate],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      locale: "th",
      setLocale: () => {},
      syncLocale: () => {},
      t: (key: string, params?: Record<string, string | number>) => {
        const fromCore = coreTranslate("th", key, params);
        if (fromCore !== key) return fromCore;
        const fallback = WEB_UI_FALLBACK.th[key];
        return fallback ? interpolate(fallback, params) : key;
      },
    };
  }
  return ctx;
}

export function LocalePill({
  className = "",
  variant = "dark",
}: {
  className?: string;
  variant?: "dark" | "light";
}) {
  const { locale, setLocale } = useI18n();
  const containerBg =
    variant === "light" ? "bg-[#EAECE9]" : "bg-white/10";
  const inactiveText =
    variant === "light"
      ? "text-[#5A625B] hover:text-[#141615]"
      : "text-white/75 hover:text-white";

  return (
    <div
      role="group"
      aria-label="Language switcher"
      className={`inline-flex items-center rounded-full p-0.5 text-[11px] font-extrabold ${containerBg} ${className}`}
    >
      <button
        type="button"
        onClick={() => setLocale("th")}
        aria-pressed={locale === "th"}
        className={`rounded-full px-2.5 py-0.5 transition ${
          locale === "th"
            ? "bg-[#6CE052] text-[#141615] shadow-2xs"
            : inactiveText
        }`}
      >
        TH
      </button>
      <button
        type="button"
        onClick={() => setLocale("en")}
        aria-pressed={locale === "en"}
        className={`rounded-full px-2.5 py-0.5 transition ${
          locale === "en"
            ? "bg-[#6CE052] text-[#141615] shadow-2xs"
            : inactiveText
        }`}
      >
        EN
      </button>
    </div>
  );
}

export default I18nProvider;
