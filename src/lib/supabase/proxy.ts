import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const NAV_HINT_COOKIE = "lms_nav_ctx";
const NAV_HINT_TTL_MS = 60_000;
type NavRole = "admin" | "assistant" | "student";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signNavHint(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return toBase64Url(new Uint8Array(sig));
}

async function readNavHintCookie(
  rawCookie: string | undefined,
  expectedUserId: string,
  secret: string
): Promise<{ role: NavRole; isActive: boolean } | null> {
  if (!rawCookie) return null;
  const dotIdx = rawCookie.lastIndexOf(".");
  if (dotIdx <= 0) return null;

  const payload = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  const expectedSig = await signNavHint(payload, secret);
  if (sig !== expectedSig) return null;

  const parts = payload.split("|");
  if (parts.length !== 4) return null;
  const [uid, role, activeFlag, expStr] = parts;
  if (uid !== expectedUserId) return null;
  if (role !== "admin" && role !== "assistant" && role !== "student") {
    return null;
  }
  const expMs = Number(expStr);
  if (!Number.isFinite(expMs) || Date.now() > expMs) return null;

  return { role, isActive: activeFlag === "1" };
}

async function createNavHintValue(
  userId: string,
  role: NavRole,
  isActive: boolean,
  secret: string
): Promise<string> {
  const expMs = Date.now() + NAV_HINT_TTL_MS;
  const payload = `${userId}|${role}|${isActive ? "1" : "0"}|${expMs}`;
  const sig = await signNavHint(payload, secret);
  return `${payload}.${sig}`;
}

function buildRedirect(
  request: NextRequest,
  supabaseResponse: NextResponse,
  pathname: string,
  query?: Record<string, string>
): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, value);
    }
  }

  const redirectResponse = NextResponse.redirect(url);

  // Preserve any refreshed or cleared auth cookies on redirect responses
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });

  return redirectResponse;
}

export async function updateSession(
  request: NextRequest
): Promise<NextResponse> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        if (headers) {
          Object.entries(headers).forEach(([key, value]) => {
            supabaseResponse.headers.set(key, value);
          });
        }
      },
    },
  });

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  const userId = claimsData?.claims?.sub;
  const { pathname } = request.nextUrl;
  const isLoginRoute = pathname === "/login";
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");

  if (claimsError || !userId) {
    if (request.cookies.has(NAV_HINT_COOKIE)) {
      supabaseResponse.cookies.delete(NAV_HINT_COOKIE);
    }
    if (isLoginRoute) {
      return supabaseResponse;
    }
    const intendedPath = `${pathname}${request.nextUrl.search}`;
    return buildRedirect(
      request,
      supabaseResponse,
      "/login",
      pathname !== "/" ? { next: intendedPath } : undefined
    );
  }

  let role: NavRole | null = null;
  let isActive: boolean | null = null;
  const hintSecret = process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseAnonKey;

  // Note: Custom Access Token Hook claims (user_role, is_active) can be stale
  // until token refresh; RPC-level is_active_student()/is_admin()/is_staff_for_class()
  // checks remain the real authorization boundary.
  const claims = claimsData?.claims as
    | { user_role?: unknown; is_active?: unknown }
    | undefined;
  if (
    claims &&
    (claims.user_role === "admin" ||
      claims.user_role === "assistant" ||
      claims.user_role === "student") &&
    typeof claims.is_active === "boolean"
  ) {
    role = claims.user_role;
    isActive = claims.is_active;
  } else {
    const cachedHint = await readNavHintCookie(
      request.cookies.get(NAV_HINT_COOKIE)?.value,
      userId,
      hintSecret
    );
    if (cachedHint) {
      role = cachedHint.role;
      isActive = cachedHint.isActive;
    } else {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, is_active")
        .eq("id", userId)
        .maybeSingle<{
          role: NavRole;
          is_active: boolean;
        }>();

      if (profileError) {
        // Transient DB error: do NOT sign the user out; pass through and let RLS/RPC guards decide.
        return supabaseResponse;
      }

      if (!profile) {
        supabaseResponse.cookies.delete(NAV_HINT_COOKIE);
        await supabase.auth.signOut();
        return buildRedirect(request, supabaseResponse, "/login");
      }

      role = profile.role;
      isActive = profile.is_active;

      const hintValue = await createNavHintValue(
        userId,
        role,
        isActive,
        hintSecret
      );
      supabaseResponse.cookies.set(NAV_HINT_COOKIE, hintValue, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: Math.floor(NAV_HINT_TTL_MS / 1000),
        secure: process.env.NODE_ENV === "production",
      });
    }
  }

  if (!isActive) {
    supabaseResponse.cookies.delete(NAV_HINT_COOKIE);
    await supabase.auth.signOut();
    return buildRedirect(request, supabaseResponse, "/login", {
      reason: "inactive",
    });
  }

  if (role === "admin") {
    if (isLoginRoute || pathname === "/" || !isAdminRoute) {
      return buildRedirect(request, supabaseResponse, "/admin");
    }
    return supabaseResponse;
  }

  if (role === "assistant") {
    const isAssistantAllowed =
      pathname.startsWith("/admin/notes") ||
      pathname.startsWith("/admin/exams") ||
      pathname.startsWith("/admin/marks");
    if (isLoginRoute || pathname === "/" || !isAssistantAllowed) {
      return buildRedirect(request, supabaseResponse, "/admin/notes");
    }
    return supabaseResponse;
  }

  // Active student: protect /admin/* and redirect /login or / to /home
  if (isLoginRoute || pathname === "/" || isAdminRoute) {
    return buildRedirect(request, supabaseResponse, "/home");
  }

  return supabaseResponse;
}
