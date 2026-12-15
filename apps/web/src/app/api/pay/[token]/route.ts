import { NextRequest, NextResponse } from "next/server";
import { maskAccountDisplay } from "@harnbill/core";
import { getBillByToken } from "@/lib/store";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const result = await getBillByToken(token);
  if (!result) {
    return NextResponse.json(
      { error: "ไม่พบบิลหรือลิงก์นี้หมดอายุแล้ว" },
      { status: 404 },
    );
  }

  let maskedTarget = result.bill.promptPayTarget;
  try {
    maskedTarget = maskAccountDisplay(result.bill.promptPayTarget);
  } catch {
    // keep raw if non-standard
  }

  return NextResponse.json({
    bill: result.bill,
    focusedShareId: result.focusedShareId,
    maskedTarget,
  });
}
