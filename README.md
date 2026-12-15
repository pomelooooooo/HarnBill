# HarnBill (หารบิล) 💸

**HarnBill (หารบิล)** — แอปหารค่าใช้จ่ายอัจฉริยะสำหรับคนไทย รองรับ **PromptPay QR ยอดเป๊ะ**, **1-Tap เปิดแอปธนาคารไทย 9 ธนาคาร**, **สแกนใบเสร็จด้วย AI**, **ตรวจสลิปอัตโนมัติผ่าน BOT Mini-QR**, **บิลรายเดือนแบบคงที่และผันแปร**, **Social Login (Google / LINE / Facebook)**, **PIN 6 หลัก + สแกนนิ้ว/หน้า**, **QR โปรไฟล์เพิ่มเพื่อน** และ **สลับภาษา TH / EN**

A Thai-first bill splitting and payment tracking monorepo built with TypeScript, Next.js 16, Expo (React Native), and Supabase.

> 📖 **คู่มือการใช้งานฉบับละเอียด (ภาษาไทย):** อ่านได้ที่ [USER_GUIDE.md](./USER_GUIDE.md)

---

## ตัวอย่างหน้าจอแอป (App Screenshots)

| เข้าสู่ระบบ (Google / LINE / Facebook & TH/EN) | หน้าหลัก Dashboard & ตัวกรองบิล | สร้างบิล (Equal / Itemized / AI OCR) |
| :---: | :---: | :---: |
| <img src="./docs/screenshots/login.png" width="240" alt="Login Screen" /> | <img src="./docs/screenshots/home.png" width="240" alt="Home Dashboard" /> | <img src="./docs/screenshots/create.png" width="240" alt="Create Bill" /> |

| QR โปรไฟล์เชิญเพื่อน (`/invite/[code]`) | ตั้งค่าโปรไฟล์ PIN/Biometric & ประวัติบิล | แอนิเมชันจ่ายเงินสำเร็จ (`/p/[token]`) |
| :---: | :---: | :---: |
| <img src="./docs/screenshots/friend-qr.png" width="240" alt="Friend Profile QR" /> | <img src="./docs/screenshots/profile-history.png" width="240" alt="Profile Settings & Settled History" /> | <img src="./docs/screenshots/payment-success.png" width="240" alt="Payment Success Animation" /> |

---

## ความสามารถหลัก (Features)

- **Social Login & Multi-User Profile (`Google`, `LINE`, `Facebook`, Email)**:
  - รองรับ Dual-Mode OAuth (ใช้ Supabase OAuth + LINE Login OIDC จริงเมื่อตั้งค่า Environment Variables และมีโหมด Demo ทดสอบแยกโปรไฟล์ `นัท`, `มิ้นท์`, `บอส` ได้ทันที)
- **ความปลอดภัย 6-Digit PIN & Biometrics**:
  - ล็อกแอปด้วย PIN 6 หลัก (Salted SHA-256 / `expo-secure-store`) และรองรับ **Face ID / Touch ID / ลายนิ้วมือ** (`WebAuthn` บน Web และ `expo-local-authentication` บน Mobile)
- **Friend Profile QR & Invite Links (`/invite/[code]` & `?bill=[id]`)**:
  - สร้าง QR โปรไฟล์ประจำตัว (`HB-XXXXXX`) ให้เพื่อนสแกน/อัปโหลดรูป QR เพื่อเพิ่มเพื่อนเข้า Avatar Picker หรือส่งลิงก์เชิญเข้าร่วมหารบิลเฉพาะเจาะจง
- **Smart Bill Splitting (`@harnbill/core`)**:
  - คำนวณเป็น **สตางค์ (Integer Satang)** แม่นยำ 100% รองรับ **หารเท่า (EQUAL)**, **ตามเมนู (ITEMIZED)** พร้อมส่วนลด, Service Charge %, VAT 7% และ **กำหนดเอง (CUSTOM)**
  - **AI Receipt OCR** แปลงรูปใบเสร็จเป็นรายการอาหารอัตโนมัติ (Gemini Flash + Demo Fallback)
  - เจ้าของบิล **ลบบิลที่ไม่ต้องการ** ได้พร้อมแถบยืนยัน + **Alert Toast** แจ้งเตือนตอนสร้าง/ลบบิล และ **ซ่อนบิลที่จ่ายครบ (`SETTLED`) อัตโนมัติ** ย้ายไปเก็บในประวัติ Tab 4
- **บิลรายเดือนอัตโนมัติ (Fixed & Variable Bundles)**:
  - รองรับทั้งค่าใช้จ่ายคงที่ (เช่น Netflix, Spotify, ค่าเน็ต) และบิลผันแปรรายเดือน (ค่าน้ำ/ค่าไฟ) พร้อมสัดส่วนการหาร 50/50, 60/40, 70/30 หรือกำหนดเอง
- **1-Tap Thai Bank Launcher + Zero-Login Guest Pay (`/p/[token]`)**:
  - เพื่อนเปิดลิงก์จ่ายได้ทันทีโดยไม่ต้อง Login พร้อมสร้าง **EMVCo PromptPay QR** ยอดเป๊ะ, ปุ่มเปิดแอปธนาคารไทย **9 ธนาคาร** (`K PLUS`, `SCB EASY`, `MAKE by KBank`, `Krungthai NEXT`, `KMA`, `BualuangM`, `ttb touch`, `MyMo`, `TrueMoney`), ตรวจสลิป **BOT Mini-QR** และแสดง **Payment Success Celebration Animation**
- **2 ภาษา (`TH | EN`)**: ค่าเริ่มต้นภาษาไทย (`th`) สลับเป็นอังกฤษ (`en`) ได้ทันทีจากหน้า Login และ Profile Settings

---

## เริ่มต้นใช้งานแบบเร็ว (Demo Mode — ไม่ต้องตั้งค่า API Keys)

```bash
# 1. ติดตั้ง Dependencies ทั้ง Monorepo
npm install

# 2. รัน Unit Tests (@harnbill/core)
npm test

# 3. ตรวจ Typecheck ทุก Workspace
npm run typecheck

# 4. เปิด Web App (Demo Mode)
npm run dev:web
```

เปิดเบราว์เซอร์ไปที่ **http://localhost:3000** ระบบจะพาไปหน้า `/login` สามารถกดเข้าสู่ระบบผ่านปุ่ม **Google (`นัท`)**, **LINE (`มิ้นท์`)**, **Facebook (`บอส`)** หรือสมัครบัญชีใหม่เพื่อทดลองใช้งานได้ทันที

สำหรับฝั่ง Mobile (Expo):
```bash
npm run dev:mobile
```

---

## โครงสร้างโปรเจกต์ (Monorepo Architecture)

```text
HarnBill/
├── packages/
│   └── core/          # @harnbill/core — PromptPay EMVCo QR, Integer Satang Split Engine,
│                      # BOT Mini-QR Parser, Bank Registry (9 ธนาคาร), Recurring Engine, i18n (TH/EN)
├── apps/
│   ├── web/           # @harnbill/web — Next.js 16 (App Router) + Tailwind CSS + API Routes + OG Cards
│   └── mobile/        # @harnbill/mobile — Expo 58 + Expo Router + Biometrics/SecureStore + Bank Launcher
├── supabase/
│   ├── migrations/    # PostgreSQL schema (0001-0004), RLS policies, Friendships, PIN/Auth Trigger
│   └── functions/     # Deno Edge Function สำหรับสร้างบิลรายเดือนอัตโนมัติ
├── USER_GUIDE.md      # คู่มือการใช้งานอย่างละเอียดทุกขั้นตอน
├── .env.example       # ตัวอย่างการตั้งค่า Environment Variables
└── package.json       # npm workspaces root
```

---

## การตั้งค่า Production (`.env.local`)

คัดลอกไฟล์ `.env.example` ไปเป็น `apps/web/.env.local` แล้วกรอกค่าเมื่อต้องการต่อระบบจริง:

| ตัวแปร | คำอธิบาย |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | เชื่อมต่อ Supabase Auth (รวม Google/Facebook OAuth) & PostgreSQL |
| `AUTH_SESSION_SECRET` | Secret Key สำหรับเซ็น HTTP-only Session Cookie (`HMAC-SHA256`) |
| `LINE_CHANNEL_ID` / `LINE_CHANNEL_SECRET` | สำหรับ LINE Login OAuth 2.0 / OIDC จริง |
| `GEMINI_API_KEY` | สำหรับ AI Receipt OCR สแกนใบเสร็จจริง |
| `SLIPOK_API_KEY` / `SLIPOK_BRANCH_ID` / `EASYSLIP_API_KEY` | (Optional) ตรวจสลิป Tier-2 เสริมจาก Tier-1 BOT Mini-QR |

---

## คำสั่งที่ใช้บ่อย (Scripts)

- `npm test` — รัน Unit Tests ใน `@harnbill/core`
- `npm run typecheck` — ตรวจสอบ TypeScript ทั้ง 3 Workspaces (`core`, `web`, `mobile`)
- `npm run dev:web` — รัน Next.js Dev Server (`http://localhost:3000`)
- `npm run build:web` — Build Web App สำหรับ Production
- `npm run dev:mobile` — รัน Expo Mobile Dev Server
