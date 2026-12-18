import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { setSessionCookie } from "@/lib/auth";
import { authenticateEmailPassword, upsertExternalUser } from "@/lib/store";
import { upsertSupabaseProfileFromAuthUser } from "@/lib/supabase-profile";
import { isSupabaseConfigured } from "@/lib/supabase-server";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      email?: unknown;
      password?: unknown;
      demoUserId?: unknown;
    };

    if (typeof body.demoUserId === "string" && body.demoUserId.trim()) {
      return NextResponse.json(
        { error: "Demo account switching is disabled" },
        { status: 400 },
      );
    }

    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "กรุณากรอกอีเมลและรหัสผ่าน" },
        { status: 400 },
      );
    }

    if (isSupabaseConfigured()) {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
      const anonKey =
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

      if (!url || !anonKey) {
        return NextResponse.json(
          { error: "Supabase auth configuration is incomplete" },
          { status: 500 },
        );
      }

      const authClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data, error } = await authClient.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data.user) {
        return NextResponse.json(
          { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" },
          { status: 401 },
        );
      }

      const synced = await upsertSupabaseProfileFromAuthUser(data.user);
      if (!synced) {
        return NextResponse.json(
          { error: "ไม่สามารถโหลดโปรไฟล์ผู้ใช้ได้" },
          { status: 500 },
        );
      }

      const user = upsertExternalUser(synced.profile, synced.pinHash);
      await setSessionCookie(user.id);
      return NextResponse.json({
        user,
        needsPinSetup: !user.pinEnabled,
      });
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
