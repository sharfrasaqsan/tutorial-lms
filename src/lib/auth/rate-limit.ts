import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

const IPV4_OR_IPV6_RE = /^[0-9a-fA-F:.]{3,45}$/;

export function isTurnstileConfigured(): boolean {
  return Boolean(
    process.env.TURNSTILE_SECRET_KEY?.trim() &&
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
  );
}

export async function getClientIp(): Promise<string | null> {
  try {
    const hdrs = await headers();
    const forwarded = hdrs.get("x-forwarded-for");
    const firstForwarded = forwarded?.split(",")[0]?.trim() ?? "";
    const candidate = firstForwarded || hdrs.get("x-real-ip")?.trim() || "";
    if (candidate && IPV4_OR_IPV6_RE.test(candidate)) {
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

export async function checkLoginRateLimit(normalizedEmail: string): Promise<{
  allowed: boolean;
  retryAfterMinutes: number;
  requiresChallenge: boolean;
}> {
  try {
    const ip = await getClientIp();
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("check_login_allowed", {
      p_identifier: normalizedEmail,
      p_ip: ip,
    });

    if (error || !Array.isArray(data) || data.length === 0) {
      // Fail open on transient rate-limit RPC error so Auth stays usable
      return { allowed: true, retryAfterMinutes: 0, requiresChallenge: false };
    }

    const row = data[0] as {
      allowed?: boolean;
      retry_after_seconds?: number;
      requires_challenge?: boolean;
    };

    if (!row.allowed) {
      const retrySeconds = Math.max(1, Number(row.retry_after_seconds ?? 60));
      return {
        allowed: false,
        retryAfterMinutes: Math.max(1, Math.ceil(retrySeconds / 60)),
        requiresChallenge: false,
      };
    }

    if (row.requires_challenge) {
      if (!isTurnstileConfigured()) {
        return {
          allowed: false,
          retryAfterMinutes: 15,
          requiresChallenge: false,
        };
      }
      return { allowed: true, retryAfterMinutes: 0, requiresChallenge: true };
    }

    return { allowed: true, retryAfterMinutes: 0, requiresChallenge: false };
  } catch {
    return { allowed: true, retryAfterMinutes: 0, requiresChallenge: false };
  }
}

export async function recordLoginResult(
  normalizedEmail: string,
  succeeded: boolean
): Promise<void> {
  try {
    const ip = await getClientIp();
    const admin = createAdminClient();
    await admin.rpc("record_login_result", {
      p_identifier: normalizedEmail,
      p_ip: ip,
      p_succeeded: succeeded,
    });
  } catch {
    // Non-blocking audit/rate-limit write
  }
}

export async function verifyTurnstileToken(token: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret || !token.trim()) return false;

  try {
    const ip = await getClientIp();
    const body = new URLSearchParams({
      secret,
      response: token.trim(),
    });
    if (ip) {
      body.set("remoteip", ip);
    }

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }
    );

    if (!res.ok) return false;
    const json = (await res.json()) as { success?: boolean };
    return Boolean(json.success);
  } catch {
    return false;
  }
}
