import { NextRequest, NextResponse } from "next/server";
import { ThaiBankCodeSchema, normalizeLocale } from "@harnbill/core";
import { getCurrentUser } from "@/lib/auth";
import { updateUserProfile } from "@/lib/store";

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

    return NextResponse.json({ user: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update profile" },
      { status: 500 },
    );
  }
}
