import "server-only";

/**
 * In-memory per-identifier sliding-window rate limiter for login attempts.
 *
 * NOTE: On serverless platforms (e.g. Vercel), each warm instance maintains its
 * own Map. For strict cross-instance lockout, back this with a Postgres table
 * or Upstash Redis. Because `signInAction` calls Supabase Auth from the server,
 * Supabase's own IP-based rate limits see the Next.js server IP rather than the
 * student's browser IP—making per-identifier throttling essential.
 */

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_FAILURES = 5;

interface AttemptRecord {
  failures: number[];
  lockedUntilMs: number;
}

const attemptsByKey = new Map<string, AttemptRecord>();

export function checkLoginRateLimit(normalizedEmail: string): {
  allowed: boolean;
  retryAfterMinutes: number;
} {
  const now = Date.now();
  const record = attemptsByKey.get(normalizedEmail);
  if (!record) {
    return { allowed: true, retryAfterMinutes: 0 };
  }

  if (record.lockedUntilMs > now) {
    const remainingMin = Math.max(
      1,
      Math.ceil((record.lockedUntilMs - now) / 60_000)
    );
    return { allowed: false, retryAfterMinutes: remainingMin };
  }

  return { allowed: true, retryAfterMinutes: 0 };
}

export function recordLoginFailure(normalizedEmail: string): void {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const existing = attemptsByKey.get(normalizedEmail);
  const recentFailures = (existing?.failures ?? []).filter((ts) => ts > cutoff);
  recentFailures.push(now);

  const lockedUntilMs =
    recentFailures.length >= MAX_FAILURES ? now + WINDOW_MS : 0;

  attemptsByKey.set(normalizedEmail, {
    failures: recentFailures,
    lockedUntilMs,
  });
}

export function clearLoginFailures(normalizedEmail: string): void {
  attemptsByKey.delete(normalizedEmail);
}
