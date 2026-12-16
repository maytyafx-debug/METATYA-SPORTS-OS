import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const response = NextResponse.next({ request });
  const isLoginRoute = path === "/login" || path.startsWith("/login/");
  const isPublicRoute =
    path === "/" ||
    path === "/public" ||
    path === "/hall-of-fame" ||
    path.startsWith("/hall-of-fame/") ||
    path === "/portal" ||
    path.startsWith("/portal/") ||
    path === "/api/public/sports-inquiries" ||
    path === "/api/public/sports-feed" ||
    path === "/sw.js" ||
    path === "/manifest.webmanifest" ||
    path.startsWith("/icons/");

  if (isPublicRoute) return response;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();

  let parsedUrl: URL | null = null;
  if (url) {
    try { parsedUrl = new URL(url); } catch { parsedUrl = null; }
  }

  const validUrl = parsedUrl !== null &&
    (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") &&
    parsedUrl.hostname.length > 0;

  if (!validUrl || !key) {
    return isLoginRoute ? response : NextResponse.redirect(new URL("/login", request.url));
  }

  let supabaseResponse = response;
  const supabase = createServerClient(url!, key, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(items) {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        items.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();

  if (isLoginRoute) {
    if (!user) return supabaseResponse;
    const requestedNext = request.nextUrl.searchParams.get("next");
    const destination = requestedNext === "/portal/athlete" || requestedNext === "/portal/account" || requestedNext === "/portal/competitions" ? requestedNext : "/admin";
    return NextResponse.redirect(new URL(destination, request.url));
  }

  // Management pages require an active owner/admin membership. API routes keep their own capability checks.
  const isManagementPage = !path.startsWith("/api/");
  if (isManagementPage && !user) {
    const next = path + request.nextUrl.search;
    return NextResponse.redirect(new URL("/login?next=" + encodeURIComponent(next), request.url));
  }

  if (isManagementPage && user) {
    const staffAccessiblePage = path === "/staff" || path.startsWith("/staff/") ||
      path === "/facilities" || path.startsWith("/facilities/") ||
      path === "/reports" || path.startsWith("/reports/");
    const allowedPageRoles = staffAccessiblePage ? ["owner", "admin", "staff"] : ["owner", "admin"];
    const { data: memberships, error } = await supabase
      .from("sports_tenant_memberships")
      .select("tenant_id,role,sports_tenants!inner(status)")
      .eq("user_id", user.id)
      .eq("status", "active")
      .eq("sports_tenants.status", "active")
      .in("role", allowedPageRoles);
    if (error || !memberships?.length) {
      return NextResponse.redirect(new URL("/portal", request.url));
    }
  }

  supabaseResponse.headers.set("Cache-Control", "private, no-store");
  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};