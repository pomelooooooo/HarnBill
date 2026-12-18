import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { acceptInvite, getInviteInfo } from "@/lib/store";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const billId = req.nextUrl.searchParams.get("bill");
  const invite = await getInviteInfo(code, billId);

  if (!invite) {
    return NextResponse.json(
      { error: "ไม่พบคำเชิญหรือรหัสเพื่อนไม่ถูกต้อง" },
      { status: 404 },
    );
  }

  return NextResponse.json({ invite });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { code } = await context.params;
    let billId: string | null = null;
    try {
      const body = await req.json();
      if (typeof body?.billId === "string" && body.billId.trim()) {
        billId = body.billId.trim();
      }
    } catch {
      // empty body is fine
    }

    const result = await acceptInvite(currentUser.id, code, billId);
    return NextResponse.json({
      ok: true,
      friend: result.friend,
      billToken: result.billToken,
      redirectTo: result.redirectTo,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ตอบรับคำเชิญไม่สำเร็จ" },
      { status: 400 },
    );
  }
}
