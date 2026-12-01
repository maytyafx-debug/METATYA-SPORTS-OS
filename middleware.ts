import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const response = NextResponse.next({ request });

  // Public website, public honors, athlete portal, and public intake/feed endpoints do not require an admin session.
  if (path === "/" || path === "/public" || path.startsWith("/hall-of-fame") || path === "/portal" || path.startsWith("/portal/") || path === "/api/public/sports-inquiries" || path === "/api/public/sports-feed") {
    return response;
  }

  // Environment values can contain trailing whitespace or CRLF characters in Termux.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();

  let parsedUrl: URL | null = null;
  if (url) {
    try {
      parsedUrl = new URL(url);
    } catch {
      parsedUrl = null;
    }
  }

  const validUrl =
    parsedUrl !== null &&
    (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") &&
    parsedUrl.hostname.length > 0;

  // Do not let a missing or malformed public configuration crash middleware.
  // Public portal routes remain accessible; the admin login remains reachable.
  if (!validUrl || !key) {
    if (path !== "/login") {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    return response;
  }

  let supabaseResponse = response;
  const supabase = createServerClient(url!, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(items) {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        items.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isAdminRoute = path === "/admin" || path.startsWith("/admin/");
  if (isAdminRoute && !user) {
    return NextResponse.redirect(new URL("/login?next=%2Fadmin", request.url));
  }

  // Authentication alone is not sufficient for the management console.
  // Only active owners and administrators of an active tenant may enter /admin.
  if (isAdminRoute && user) {
    const { data: adminMemberships, error: membershipError } = await supabase
      .from("sports_tenant_memberships")
      .select("tenant_id,role,sports_tenants!inner(status)")
      .eq("user_id", user.id)
      .eq("status", "active")
      .eq("sports_tenants.status", "active")
      .in("role", ["owner", "admin"]);

    if (membershipError || !adminMemberships?.length) {
      return NextResponse.redirect(new URL("/public?notice=admin-access-required", request.url));
    }
  }

  if (path === "/login" && user) {
    const requestedNext = request.nextUrl.searchParams.get("next");
    const destination = requestedNext === "/portal/athlete" || requestedNext === "/portal/account" ? requestedNext : requestedNext === "/admin" ? "/admin" : "/admin";
    return NextResponse.redirect(new URL(destination, request.url));
  }

  supabaseResponse.headers.set("Cache-Control", "private, no-store");
  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
