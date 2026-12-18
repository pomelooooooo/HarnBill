import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hashPin, verifyPin } from "@/lib/auth";
import { getUserPinHash, setUserPinHash, updateUserProfile } from "@/lib/store";
import { isUuid, updateSupabaseProfile } from "@/lib/supabase-profile";

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบก่อน" },
        { status: 401 },
      );
    }

    const body = await req.json();
    const action = typeof body.action === "string" ? body.action : "";
    const pin = typeof body.pin === "string" ? body.pin.trim() : "";

    if (action === "set" || action === "setup") {
      if (!/^\d{6}$/.test(pin)) {
        return NextResponse.json(
          { ok: false, error: "รหัส PIN ต้องเป็นตัวเลข 6 หลัก" },
          { status: 400 },
        );
      }
      const hashed = hashPin(pin);
      const updated = setUserPinHash(currentUser.id, hashed);
      if (typeof body.biometricEnabled === "boolean") {
        const withBio = updateUserProfile(currentUser.id, {
          biometricEnabled: body.biometricEnabled,
        });
        if (isUuid(currentUser.id)) {
          await updateSupabaseProfile(currentUser.id, {
            pin_hash: hashed,
            biometric_enabled: body.biometricEnabled,
          });
        }
        return NextResponse.json({ ok: true, valid: true, user: withBio ?? updated });
      }
      if (isUuid(currentUser.id)) {
        await updateSupabaseProfile(currentUser.id, { pin_hash: hashed });
      }
      return NextResponse.json({ ok: true, valid: true, user: updated });
    }

    if (action === "verify") {
      const storedHash = getUserPinHash(currentUser.id);
      if (!storedHash) {
        return NextResponse.json({ ok: true, valid: true, user: currentUser });
      }
      if (!/^\d{6}$/.test(pin)) {
        return NextResponse.json(
          { ok: false, valid: false, error: "กรุณากรอก PIN 6 หลัก" },
          { status: 400 },
        );
      }
      const isValid = verifyPin(pin, storedHash);
      if (!isValid) {
        return NextResponse.json(
          { ok: false, valid: false, error: "รหัส PIN ไม่ถูกต้อง" },
          { status: 401 },
        );
      }
      return NextResponse.json({ ok: true, valid: true, user: currentUser });
    }

    if (action === "toggleBiometric" || action === "toggle_biometric") {
      const nextBio =
        typeof body.biometricEnabled === "boolean"
          ? body.biometricEnabled
          : !currentUser.biometricEnabled;
      const updated = updateUserProfile(currentUser.id, {
        biometricEnabled: nextBio,
      });
      if (isUuid(currentUser.id)) {
        await updateSupabaseProfile(currentUser.id, {
          biometric_enabled: nextBio,
        });
      }
      return NextResponse.json({ ok: true, valid: true, user: updated });
    }

    if (action === "clear") {
      setUserPinHash(currentUser.id, null);
      const updated = updateUserProfile(currentUser.id, {
        biometricEnabled: false,
      });
      if (isUuid(currentUser.id)) {
        await updateSupabaseProfile(currentUser.id, {
          pin_hash: null,
          biometric_enabled: false,
        });
      }
      return NextResponse.json({ ok: true, valid: true, user: updated });
    }

    return NextResponse.json(
      { ok: false, error: "Unsupported PIN action" },
      { status: 400 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "PIN operation failed",
      },
      { status: 500 },
    );
  }
}
