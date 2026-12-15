import type { Metadata } from "next";
import Link from "next/link";
import { formatThb, maskAccountDisplay } from "@harnbill/core";
import { getCurrentUser } from "@/lib/auth";
import { getBillByToken } from "@/lib/store";
import GuestPayClient from "@/components/GuestPayClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const result = await getBillByToken(token);

  if (!result) {
    return {
      title: "ไม่พบบิล — HarnBill",
    };
  }

  const { bill, focusedShareId } = result;
  const focusedShare = focusedShareId
    ? bill.shares.find((s) => s.id === focusedShareId)
    : null;

  const amountText = focusedShare
    ? formatThb(focusedShare.amountSatang)
    : formatThb(bill.grandTotalSatang);

  const title = focusedShare
    ? `${focusedShare.participantName} ยอด ${amountText} — ${bill.title}`
    : `${bill.title} (${amountText}) — HarnBill`;

  return {
    title,
    description: `จ่ายบิล PromptPay ให้ ${bill.payeeName} ยอด ${amountText}`,
    openGraph: {
      title,
      description: `สแกน PromptPay QR หรือเปิดแอปธนาคารจ่าย 1-Tap ผ่าน HarnBill`,
      images: [`/api/og/${encodeURIComponent(token)}`],
    },
  };
}

export default async function GuestPayPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await getBillByToken(token);

  if (!result) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
        <div className="w-full rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl">
            🧾
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            ไม่พบบิลหรือลิงก์หมดอายุ
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            ตรวจสอบลิงก์กับเพื่อนที่สร้างบิลอีกครั้ง หรือกลับไปที่หน้าหลักเพื่อดูบิลตัวอย่าง
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex w-full items-center justify-center rounded-2xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-700"
          >
            กลับหน้าหลัก HarnBill
          </Link>
        </div>
      </main>
    );
  }

  let maskedTarget = result.bill.promptPayTarget;
  try {
    maskedTarget = maskAccountDisplay(result.bill.promptPayTarget);
  } catch {
    // fallback to raw
  }

  const currentUser = await getCurrentUser();

  return (
    <GuestPayClient
      initialBill={result.bill}
      initialFocusedShareId={result.focusedShareId}
      maskedTarget={maskedTarget}
      token={token}
      currentUser={currentUser}
    />
  );
}
