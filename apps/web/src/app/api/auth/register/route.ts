import { NextRequest, NextResponse } from "next/server";
import { normalizeLocale } from "@harnbill/core";
import { setSessionCookie } from "@/lib/auth";
import { registerDemoUser } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const displayName =
      typeof body.displayName === "string" ? body.displayName.trim() : "";
    const preferredLocale = normalizeLocale(
      typeof body.preferredLocale === "string" ? body.preferredLocale : "th",
    );

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "กรุณากรอกอีเมลที่ถูกต้อง" },
        { status: 400 },
      );
    }
    if (password.length < 4) {
      return NextResponse.json(
        { error: "รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร" },
        { status: 400 },
      );
    }

    const user = registerDemoUser({
      email,
      password,
      displayName: displayName || email.split("@")[0] || "สมาชิกใหม่",
      preferredLocale,
      authProvider: "email",
    });

    await setSessionCookie(user.id);
    return NextResponse.json(
      {
        user,
        needsPinSetup: true,
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "สมัครสมาชิกไม่สำเร็จ" },
      { status: 400 },
    );
  }
}
