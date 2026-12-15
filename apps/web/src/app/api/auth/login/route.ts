import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth";
import { authenticateEmailPassword, findUserById } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const demoUserId =
      typeof body.demoUserId === "string" ? body.demoUserId.trim() : "";

    if (demoUserId) {
      const user = findUserById(demoUserId);
      if (!user) {
        return NextResponse.json(
          { error: "ไม่พบบัญชีตัวอย่างนี้" },
          { status: 404 },
        );
      }
      await setSessionCookie(user.id);
      return NextResponse.json({
        user,
        needsPinSetup: !user.pinEnabled,
      });
    }

    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "กรุณากรอกอีเมลและรหัสผ่าน" },
        { status: 400 },
      );
    }

    const user = authenticateEmailPassword(email, password);
    if (!user) {
      return NextResponse.json(
        { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" },
        { status: 401 },
      );
    }

    await setSessionCookie(user.id);
    return NextResponse.json({
      user,
      needsPinSetup: !user.pinEnabled,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ" },
      { status: 500 },
    );
  }
}
