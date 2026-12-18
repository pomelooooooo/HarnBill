import { NextRequest, NextResponse } from "next/server";
import { normalizeLocale } from "@harnbill/core";
import { setSessionCookie } from "@/lib/auth";
import { registerDemoUser, upsertExternalUser } from "@/lib/store";
import {
  updateSupabaseProfile,
  upsertSupabaseProfileFromAuthUser,
} from "@/lib/supabase-profile";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase-server";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      email?: unknown;
      password?: unknown;
      displayName?: unknown;
      preferredLocale?: unknown;
    };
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
    if (password.length < 6) {
      return NextResponse.json(
        { error: "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร" },
        { status: 400 },
      );
    }

    const finalDisplayName = displayName || email.split("@")[0] || "สมาชิกใหม่";

    if (isSupabaseConfigured()) {
      const supabaseAdmin = getSupabaseAdmin();
      if (!supabaseAdmin) {
        return NextResponse.json(
          { error: "Supabase admin client unavailable" },
          { status: 500 },
        );
      }

      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: finalDisplayName },
      });

      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message ?? "สมัครสมาชิกไม่สำเร็จ" },
          { status: 400 },
        );
      }

      const synced = await upsertSupabaseProfileFromAuthUser(data.user);
      if (!synced) {
        return NextResponse.json(
          { error: "ไม่สามารถสร้างโปรไฟล์ผู้ใช้ได้" },
          { status: 500 },
        );
      }

      await updateSupabaseProfile(data.user.id, {
        display_name: finalDisplayName,
        preferred_locale: preferredLocale,
      });

      const user = upsertExternalUser(
        {
          ...synced.profile,
          displayName: finalDisplayName,
          preferredLocale,
        },
        synced.pinHash,
      );

      await setSessionCookie(user.id);
      return NextResponse.json(
        {
          user,
          needsPinSetup: true,
        },
        { status: 201 },
      );
    }

    const user = registerDemoUser({
      email,
      password,
      displayName: finalDisplayName,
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
