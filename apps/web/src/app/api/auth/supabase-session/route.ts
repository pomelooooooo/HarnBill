import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth";
import { upsertExternalUser } from "@/lib/store";
import { upsertSupabaseProfileFromAuthUser } from "@/lib/supabase-profile";
import { getSupabaseAdmin } from "@/lib/supabase-server";

function sanitizeNextPath(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  return trimmed;
}

export async function POST(req: NextRequest) {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase is not configured" },
        { status: 500 },
      );
    }

    const body = (await req.json()) as {
      accessToken?: string;
      next?: string;
    };
    const accessToken =
      typeof body.accessToken === "string" ? body.accessToken.trim() : "";

    if (!accessToken) {
      return NextResponse.json(
        { error: "accessToken is required" },
        { status: 400 },
      );
    }

    const { data: authData, error: authError } =
      await supabase.auth.getUser(accessToken);

    if (authError || !authData?.user) {
      return NextResponse.json(
        { error: authError?.message ?? "Invalid Supabase access token" },
        { status: 401 },
      );
    }

    const synced = await upsertSupabaseProfileFromAuthUser(authData.user);
    if (!synced) {
      return NextResponse.json(
        { error: "Failed to sync user profile" },
        { status: 500 },
      );
    }

    const profile = upsertExternalUser(synced.profile, synced.pinHash);
    await setSessionCookie(profile.id);

    const nextParam = sanitizeNextPath(body.next);
    const redirectTo =
      nextParam ?? (profile.pinEnabled ? "/" : "/?welcomePin=1");

    return NextResponse.json({
      user: profile,
      redirectTo,
      needsPinSetup: !profile.pinEnabled,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to verify OAuth session",
      },
      { status: 500 },
    );
  }
}
