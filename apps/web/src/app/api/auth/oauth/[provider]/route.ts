import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth";
import { findOrCreateOAuthUser } from "@/lib/store";
import { isSupabaseConfigured } from "@/lib/supabase-server";

type SocialProvider = "google" | "line" | "facebook";

function isSocialProvider(value: string): value is SocialProvider {
  return value === "google" || value === "line" || value === "facebook";
}

function sanitizeNextPath(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  return trimmed;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  if (!isSocialProvider(provider)) {
    return NextResponse.redirect(
      new URL("/login?error=unsupported_provider", req.url),
    );
  }

  const nextParam = sanitizeNextPath(req.nextUrl.searchParams.get("next"));
  const origin = req.nextUrl.origin;

  // Real LINE Login OIDC if LINE_CHANNEL_ID & LINE_CHANNEL_SECRET are set
  const lineChannelId = process.env.LINE_CHANNEL_ID?.trim();
  const lineChannelSecret = process.env.LINE_CHANNEL_SECRET?.trim();
  const code = req.nextUrl.searchParams.get("code");

  if (provider === "line") {
    if (lineChannelId && lineChannelSecret) {
      const callbackUrl = `${origin}/api/auth/oauth/line${
        nextParam ? `?next=${encodeURIComponent(nextParam)}` : ""
      }`;

      if (!code) {
        const authUrl = new URL("https://access.line.me/oauth2/v2.1/authorize");
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set("client_id", lineChannelId);
        authUrl.searchParams.set("redirect_uri", callbackUrl);
        authUrl.searchParams.set("state", "harnbill_line_oauth");
        authUrl.searchParams.set("scope", "profile openid email");
        return NextResponse.redirect(authUrl);
      }

      try {
        const tokenRes = await fetch("https://api.line.me/oauth2/v2.1/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: callbackUrl,
            client_id: lineChannelId,
            client_secret: lineChannelSecret,
          }),
        });
        if (tokenRes.ok) {
          const tokenData = (await tokenRes.json()) as { access_token?: string };
          const profileRes = await fetch("https://api.line.me/v2/profile", {
            headers: { Authorization: `Bearer ${tokenData.access_token ?? ""}` },
          });
          if (profileRes.ok) {
            const lineProfile = (await profileRes.json()) as {
              userId?: string;
              displayName?: string;
              pictureUrl?: string;
            };
            const user = findOrCreateOAuthUser("line", {
              email: `${lineProfile.userId ?? "line"}@line.harnbill.app`,
              displayName: lineProfile.displayName ?? "LINE User",
              avatarUrl: lineProfile.pictureUrl,
            });
            await setSessionCookie(user.id);
            const dest = nextParam ?? (user.pinEnabled ? "/" : "/?welcomePin=1");
            return NextResponse.redirect(new URL(dest, req.url));
          }
        }
      } catch {
        return NextResponse.redirect(
          new URL("/login?error=line_oauth_failed", req.url),
        );
      }
    }

    if (isSupabaseConfigured()) {
      return NextResponse.redirect(
        new URL("/login?error=line_not_configured", req.url),
      );
    }
  }

  // Real Supabase OAuth for Google / Facebook when Supabase is configured
  if (isSupabaseConfigured()) {
    if (provider === "google" || provider === "facebook") {
      const supabaseUrl = process.env
        .NEXT_PUBLIC_SUPABASE_URL!.trim()
        .replace(/\/+$/, "");
      const callbackUrl = `${origin}/auth/callback${
        nextParam ? `?next=${encodeURIComponent(nextParam)}` : ""
      }`;
      const authorizeUrl = `${supabaseUrl}/auth/v1/authorize?provider=${provider}&redirect_to=${encodeURIComponent(
        callbackUrl,
      )}`;
      return NextResponse.redirect(authorizeUrl);
    }
    return NextResponse.redirect(
      new URL("/login?error=oauth_not_configured", req.url),
    );
  }

  // Local non-Supabase fallback only
  const user = findOrCreateOAuthUser(provider);
  await setSessionCookie(user.id);
  const destination = nextParam ?? (user.pinEnabled ? "/" : "/?welcomePin=1");
  return NextResponse.redirect(new URL(destination, req.url));
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider } = await context.params;
    if (!isSocialProvider(provider)) {
      return NextResponse.json(
        { error: "Unsupported OAuth provider" },
        { status: 400 },
      );
    }

    let nextParam: string | null = null;
    try {
      const body = await req.json();
      if (typeof body?.next === "string") {
        nextParam = sanitizeNextPath(body.next);
      }
    } catch {
      // empty body is fine
    }

    if (isSupabaseConfigured()) {
      if (provider === "line") {
        return NextResponse.json(
          { error: "LINE Login is not configured yet" },
          { status: 400 },
        );
      }
      const origin = req.nextUrl.origin;
      const supabaseUrl = process.env
        .NEXT_PUBLIC_SUPABASE_URL!.trim()
        .replace(/\/+$/, "");
      const callbackUrl = `${origin}/auth/callback${
        nextParam ? `?next=${encodeURIComponent(nextParam)}` : ""
      }`;
      const authorizeUrl = `${supabaseUrl}/auth/v1/authorize?provider=${provider}&redirect_to=${encodeURIComponent(
        callbackUrl,
      )}`;
      return NextResponse.json({ redirectTo: authorizeUrl });
    }

    const user = findOrCreateOAuthUser(provider);
    await setSessionCookie(user.id);
    const needsPinSetup = !user.pinEnabled;
    const redirectTo = nextParam ?? (needsPinSetup ? "/?welcomePin=1" : "/");

    return NextResponse.json({
      user,
      needsPinSetup,
      redirectTo,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "OAuth login failed" },
      { status: 500 },
    );
  }
}
