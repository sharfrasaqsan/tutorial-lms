import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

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

  let role: "admin" | "assistant" | "student" | null = null;
  let isActive: boolean | null = null;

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
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, is_active")
      .eq("id", userId)
      .maybeSingle<{
        role: "admin" | "assistant" | "student";
        is_active: boolean;
      }>();

    if (profileError) {
      // Transient DB error: do NOT sign the user out; pass through and let RLS/RPC guards decide.
      return supabaseResponse;
    }

    if (!profile) {
      await supabase.auth.signOut();
      return buildRedirect(request, supabaseResponse, "/login");
    }

    role = profile.role;
    isActive = profile.is_active;
  }

  if (!isActive) {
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
