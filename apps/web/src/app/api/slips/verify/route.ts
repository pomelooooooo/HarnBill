import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { verifySlipForShare } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    const body = await req.json();
    const billShareId =
      typeof body.billShareId === "string" ? body.billShareId.trim() : "";

    if (!billShareId) {
      return NextResponse.json(
        { error: "billShareId is required" },
        { status: 400 },
      );
    }

    const qrPayload =
      typeof body.qrPayload === "string" ? body.qrPayload : undefined;
    const amountSatang =
      typeof body.amountSatang === "number" ? body.amountSatang : undefined;
    const slipImagePreview =
      typeof body.slipImagePreview === "string"
        ? body.slipImagePreview
        : undefined;

    const result = await verifySlipForShare({
      billShareId,
      qrPayload,
      amountSatang,
      slipImagePreview,
      actorUserId: currentUser?.id,
    });

    if (result.status === 403) {
      return NextResponse.json(
        {
          error:
            result.error ?? "เจ้าของบิลไม่สามารถโอนเงินเข้าบิลของตัวเองได้",
        },
        { status: 403 },
      );
    }

    if (!result.verification) {
      return NextResponse.json(
        { error: result.error ?? "Slip verification failed" },
        { status: result.status ?? 400 },
      );
    }

    const statusCode =
      result.verification.status === "DUPLICATE_REJECTED" ? 409 : 200;

    return NextResponse.json(
      {
        status: result.verification.status,
        verification: result.verification,
        bill: result.bill,
        share: result.share,
      },
      { status: statusCode },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Slip verification failed" },
      { status: 500 },
    );
  }
}
