import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except Next.js internals, static assets,
     * robots.txt, and the public healthcheck endpoint.
     */
    "/((?!_next/static|_next/image|favicon.ico|robots\\.txt|manifest\\.webmanifest|sw\\.js|offline|api/health|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
