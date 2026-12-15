import { NextRequest, NextResponse } from "next/server";
import { CreateBillRequestSchema } from "@harnbill/core";
import { getCurrentUser } from "@/lib/auth";
import { createBill, getStoreMode, listBills, listChannels } from "@/lib/store";

export async function GET() {
  const currentUser = await getCurrentUser();
  const [bills, channels] = await Promise.all([
    listBills(currentUser),
    listChannels(currentUser?.id),
  ]);
  return NextResponse.json({
    mode: getStoreMode(),
    bills,
    channels,
  });
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    const body = await req.json();
    const parsed = CreateBillRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "ข้อมูลบิลไม่ถูกต้อง",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const bill = await createBill({
      ...parsed.data,
      ownerUserId: currentUser?.id ?? "user-nut",
      paymentChannelId:
        typeof body.paymentChannelId === "string"
          ? body.paymentChannelId
          : undefined,
      bankCode:
        typeof body.bankCode === "string" ? body.bankCode : undefined,
      bankAccountNo:
        typeof body.bankAccountNo === "string" ? body.bankAccountNo : undefined,
      isRecurring: Boolean(body.isRecurring),
    });

    return NextResponse.json({ bill }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create bill" },
      { status: 500 },
    );
  }
}
