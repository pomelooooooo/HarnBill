import { NextRequest, NextResponse } from "next/server";
import { ThaiBankCodeSchema, normalizeLocale } from "@harnbill/core";
import { getCurrentUser } from "@/lib/auth";
import { updateUserProfile } from "@/lib/store";
import { isUuid, updateSupabaseProfile } from "@/lib/supabase-profile";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ user });
}

export async function PATCH(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    if (typeof body.avatarUrl === "string" && body.avatarUrl.length > 350_000) {
      return NextResponse.json(
        { error: "รูปโปรไฟล์มีขนาดใหญ่เกินไป (สูงสุด 350KB)" },
        { status: 400 },
      );
    }
    const bankParsed =
      typeof body.defaultPayerBankCode === "string"
        ? ThaiBankCodeSchema.safeParse(body.defaultPayerBankCode)
        : null;

    const updated = updateUserProfile(currentUser.id, {
      displayName:
        typeof body.displayName === "string" ? body.displayName : undefined,
      phone: typeof body.phone === "string" ? body.phone : undefined,
      avatarColor:
        typeof body.avatarColor === "string" ? body.avatarColor : undefined,
      avatarUrl:
        typeof body.avatarUrl === "string" ? body.avatarUrl : undefined,
      defaultPayerBankCode: bankParsed?.success ? bankParsed.data : undefined,
      preferredLocale:
        typeof body.preferredLocale === "string"
          ? normalizeLocale(body.preferredLocale)
          : undefined,
      biometricEnabled:
        typeof body.biometricEnabled === "boolean"
          ? body.biometricEnabled
          : undefined,
    });

    if (!updated) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (isUuid(currentUser.id)) {
      const supabasePatch: Record<string, unknown> = {};
      if (typeof body.displayName === "string" && body.displayName.trim()) {
        supabasePatch.display_name = body.displayName.trim();
      }
      if (typeof body.phone === "string") {
        supabasePatch.phone = body.phone.trim() || null;
      }
      if (typeof body.avatarColor === "string" && body.avatarColor.trim()) {
        supabasePatch.avatar_color = body.avatarColor.trim();
      }
      if (typeof body.avatarUrl === "string") {
        supabasePatch.avatar_url = body.avatarUrl.trim() || null;
      }
      if (bankParsed?.success) {
        supabasePatch.default_payer_bank_code = bankParsed.data;
      }
      if (typeof body.preferredLocale === "string") {
        supabasePatch.preferred_locale = normalizeLocale(body.preferredLocale);
      }
      if (typeof body.biometricEnabled === "boolean") {
        supabasePatch.biometric_enabled = body.biometricEnabled;
      }
      if (Object.keys(supabasePatch).length > 0) {
        const dbRes = await updateSupabaseProfile(currentUser.id, supabasePatch);
        if (!dbRes.ok) {
          return NextResponse.json(
            { error: dbRes.error || "Failed to save profile to database" },
            { status: 500 },
          );
        }
      }
    }

    return NextResponse.json({ user: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update profile" },
      { status: 500 },
    );
  }
}
