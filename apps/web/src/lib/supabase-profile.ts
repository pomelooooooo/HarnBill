import crypto from "node:crypto";
import {
  ThaiBankCodeSchema,
  normalizeLocale,
  type AuthProvider,
  type UserProfile,
} from "@harnbill/core";
import type { User } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "./supabase-server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

function normalizeProvider(raw?: string | null): AuthProvider {
  if (raw === "google" || raw === "line" || raw === "facebook") {
    return raw;
  }
  return "email";
}

function generateFriendCode(): string {
  return `HB-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

interface SupabaseProfileRow {
  id: string;
  display_name?: string | null;
  phone?: string | null;
  avatar_color?: string | null;
  avatar_url?: string | null;
  auth_provider?: string | null;
  friend_code?: string | null;
  preferred_locale?: string | null;
  default_payer_bank_code?: string | null;
  pin_hash?: string | null;
  biometric_enabled?: boolean | null;
  created_at?: string | null;
}

export function mapSupabaseRowToProfile(
  row: SupabaseProfileRow,
  email: string,
): { profile: UserProfile; pinHash: string | null } {
  const bankParsed = ThaiBankCodeSchema.safeParse(
    row.default_payer_bank_code ?? "KBANK",
  );
  const pinHash = row.pin_hash ?? null;

  return {
    pinHash,
    profile: {
      id: row.id,
      email,
      displayName:
        row.display_name?.trim() || email.split("@")[0] || "HarnBill User",
      phone: row.phone ?? undefined,
      avatarColor: row.avatar_color?.trim() || "#2EA63A",
      avatarUrl: row.avatar_url ?? undefined,
      authProvider: normalizeProvider(row.auth_provider),
      friendCode: row.friend_code?.trim() || generateFriendCode(),
      preferredLocale: normalizeLocale(row.preferred_locale),
      defaultPayerBankCode: bankParsed.success ? bankParsed.data : "KBANK",
      pinEnabled: Boolean(pinHash),
      biometricEnabled: Boolean(row.biometric_enabled),
      createdAt: row.created_at ?? new Date().toISOString(),
    },
  };
}

export async function fetchSupabaseUserProfile(
  userId: string,
): Promise<{ profile: UserProfile; pinHash: string | null } | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !isUuid(userId)) return null;

  const { data: row, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error || !row) return null;

  let email = `${userId.slice(0, 8)}@harnbill.app`;
  try {
    const { data: authRes } = await supabase.auth.admin.getUserById(userId);
    if (authRes?.user?.email) {
      email = authRes.user.email;
    }
  } catch {
    // ignore if admin getUserById is unavailable (e.g. anon key fallback)
  }

  return mapSupabaseRowToProfile(row as SupabaseProfileRow, email);
}

export async function upsertSupabaseProfileFromAuthUser(
  authUser: User,
): Promise<{ profile: UserProfile; pinHash: string | null } | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const email =
    authUser.email?.trim() || `${authUser.id.slice(0, 8)}@harnbill.app`;
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (authUser.app_metadata ?? {}) as Record<string, unknown>;

  const provider = normalizeProvider(
    typeof appMeta.provider === "string" ? appMeta.provider : "google",
  );
  const fullName =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    email.split("@")[0] ||
    "HarnBill User";
  const avatarUrl =
    typeof meta.avatar_url === "string"
      ? meta.avatar_url
      : typeof meta.picture === "string"
        ? meta.picture
        : null;

  const { data: existing } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", authUser.id)
    .maybeSingle();

  const existingRow = (existing ?? null) as SupabaseProfileRow | null;
  const friendCode = existingRow?.friend_code?.trim() || generateFriendCode();

  const upsertPayload = {
    id: authUser.id,
    display_name: existingRow?.display_name?.trim() || fullName,
    avatar_url: existingRow?.avatar_url?.trim()
      ? existingRow.avatar_url
      : avatarUrl,
    avatar_color: existingRow?.avatar_color?.trim() || "#2EA63A",
    auth_provider: existingRow?.auth_provider || provider,
    friend_code: friendCode,
    preferred_locale: existingRow?.preferred_locale || "th",
    default_payer_bank_code:
      existingRow?.default_payer_bank_code || "KBANK",
    biometric_enabled: existingRow?.biometric_enabled ?? false,
  };

  const { data: saved, error } = await supabase
    .from("profiles")
    .upsert(upsertPayload, { onConflict: "id" })
    .select("*")
    .single();

  if (error || !saved) {
    return mapSupabaseRowToProfile(
      { ...upsertPayload, pin_hash: existingRow?.pin_hash ?? null },
      email,
    );
  }

  return mapSupabaseRowToProfile(saved as SupabaseProfileRow, email);
}

export async function updateSupabaseProfile(
  userId: string,
  patch: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !isUuid(userId)) {
    return { ok: true };
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { ok: false, error: error.message };
  }
  if (!data) {
    return { ok: false, error: "Profile record not found in Supabase" };
  }
  return { ok: true };
}
