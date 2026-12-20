import { NextRequest, NextResponse } from "next/server";
import {
  ChannelLogoCodeSchema,
  isValidPromptPayTarget,
  normalizePromptPayTarget,
} from "@harnbill/core";
import { getCurrentUser } from "@/lib/auth";
import { deleteChannel, listChannels, upsertChannel } from "@/lib/store";

export async function GET() {
  const currentUser = await getCurrentUser();
  const channels = await listChannels(currentUser?.id);
  return NextResponse.json({ channels });
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    const body = await req.json();
    const label = typeof body.label === "string" ? body.label.trim() : "";
    const target =
      typeof body.target === "string"
        ? normalizePromptPayTarget(body.target)
        : "";
    const payeeName =
      typeof body.payeeName === "string" ? body.payeeName.trim() : "";
    const bankParsed = ChannelLogoCodeSchema.safeParse(body.bankCode ?? "KBANK");

    if (!label || !target || !payeeName || !bankParsed.success) {
      return NextResponse.json(
        { error: "กรุณากรอกข้อมูลช่องทางรับเงินให้ครบถ้วน" },
        { status: 400 },
      );
    }

    if (target.length < 10 || target.length > 15) {
      return NextResponse.json(
        {
          error:
            "กรุณากรอกเบอร์พร้อมเพย์ (10 หลัก ขึ้นต้นด้วย 0), เลขบัตรประชาชน 13 หลัก หรือเลขบัญชีธนาคาร 10–15 หลัก",
        },
        { status: 400 },
      );
    }

    const channel = await upsertChannel({
      id: typeof body.id === "string" ? body.id : undefined,
      ownerUserId: currentUser?.id ?? "user-nut",
      label,
      target,
      payeeName,
      bankCode: bankParsed.data,
      bankAccountNo:
        typeof body.bankAccountNo === "string"
          ? body.bankAccountNo.trim()
          : undefined,
      isDefault: Boolean(body.isDefault),
    });

    return NextResponse.json(
      { channel, isPromptPayQrSupported: isValidPromptPayTarget(target) },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save channel" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const currentUser = await getCurrentUser();
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }
  const ok = await deleteChannel(id, currentUser?.id);
  if (!ok) {
    return NextResponse.json(
      { error: "Cannot delete channel (must keep at least 1)" },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true });
}
