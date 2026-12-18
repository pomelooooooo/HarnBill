import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai, Plus_Jakarta_Sans } from "next/font/google";
import { I18nProvider } from "@/components/I18nProvider";
import { LoadingScreen } from "@/components/LoadingScreen";
import "@/styles/loading-screen.css";
import "./globals.css";

const notoSansThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-thai",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "HarnBill (หารบิล) — แชร์บิล PromptPay อัจฉริยะ",
  description:
    "หารบิลค่าอาหาร ค่าห้อง รายเดือน พร้อมสร้าง PromptPay QR ยอดเป๊ะ เปิดแอปธนาคารจ่าย 1-Tap และตรวจสลิปอัตโนมัติ",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "HarnBill",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#141615",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="th"
      className={`${notoSansThai.variable} ${plusJakarta.variable} bg-[#141615]`}
    >
      <body
        className="min-h-[100dvh] w-full bg-[#141615] text-[#141615] antialiased overflow-x-hidden"
        style={{
          fontFamily:
            "var(--font-thai), var(--font-sans), system-ui, -apple-system, sans-serif",
        }}
      >
        <I18nProvider>
          <LoadingScreen />
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
