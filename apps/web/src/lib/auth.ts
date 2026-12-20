import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { UserProfile } from "@harnbill/core";
import { findUserById, upsertExternalUser } from "./store";
import { fetchSupabaseUserProfile, isUuid } from "./supabase-profile";
import { isSupabaseConfigured } from "./supabase-server";

export const SESSION_COOKIE_NAME = "harnbill_session";
export const OAUTH_NEXT_COOKIE_NAME = "harnbill_oauth_next";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const OAUTH_NEXT_MAX_AGE_SECONDS = 60 * 10; // 10 minutes

export function sanitizeNextPath(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  return trimmed;
}

export async function setOAuthNextCookie(nextPath?: string | null): Promise<void> {
  const cookieStore = await cookies();
  const safe = sanitizeNextPath(nextPath);
  if (safe) {
    cookieStore.set(OAUTH_NEXT_COOKIE_NAME, safe, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: OAUTH_NEXT_MAX_AGE_SECONDS,
    });
  } else {
    cookieStore.delete(OAUTH_NEXT_COOKIE_NAME);
  }
}

export async function consumeOAuthNextCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(OAUTH_NEXT_COOKIE_NAME)?.value;
  cookieStore.delete(OAUTH_NEXT_COOKIE_NAME);
  return sanitizeNextPath(raw);
}

function getSessionSecret(): string {
  return (
    process.env.AUTH_SESSION_SECRET?.trim() ||
    "harnbill-dev-hmac-secret-2026-tino"
  );
}

function signValue(payload: string): string {
  const hmac = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${hmac}`;
}

function verifySignedValue(token: string): string | null {
  const dotIdx = token.lastIndexOf(".");
  if (dotIdx <= 0) return null;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expected = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return payload;
}

export async function setSessionCookie(userId: string): Promise<void> {
  const cookieStore = await cookies();
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, iat: Date.now() }),
    "utf8",
  ).toString("base64url");
  const signed = signValue(payload);

  cookieStore.set(SESSION_COOKIE_NAME, signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentUser(): Promise<UserProfile | null> {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!raw) return null;

    const payload = verifySignedValue(raw);
    if (!payload) return null;

    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { uid?: string };
    if (!parsed.uid) return null;

    if (isSupabaseConfigured() && isUuid(parsed.uid)) {
      const remote = await fetchSupabaseUserProfile(parsed.uid);
      if (remote) {
        return upsertExternalUser(remote.profile, remote.pinHash);
      }
    }

    const local = findUserById(parsed.uid);
    if (local) return local;

    return null;
  } catch {
    return null;
  }
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(12).toString("hex");
  const digest = crypto
    .createHash("sha256")
    .update(`${salt}:${pin}`)
    .digest("hex");
  return `${salt}:${digest}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  const [salt, digest] = storedHash.split(":");
  if (!salt || !digest) return false;
  const candidate = crypto
    .createHash("sha256")
    .update(`${salt}:${pin}`)
    .digest("hex");
  const a = Buffer.from(digest, "utf8");
  const b = Buffer.from(candidate, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
