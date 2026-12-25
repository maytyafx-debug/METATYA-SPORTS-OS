import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PAGE_PATHS = new Set([
  "/",
  "/portal",
  "/public",
  "/hall-of-fame",
  "/platform",\n  "/auth/reset-password",
]);

function isPublicPath(path: string): boolean {
  if (PUBLIC_PAGE_PATHS.has(path)) return true;
  if (path.startsWith("/api/public/")) return true;
  if (path.startsWith("/portal/")) {
    const privatePortalPaths = ["/portal/account", "/portal/athlete"];
    return !privatePortalPaths.some((privatePath) =>
      path === privatePath || path.startsWith(`${privatePath}/`),
    );
  }
  return false;
}

function isApiPath(path: string): boolean {
  return path === "/api" || path.startsWith("/api/");
}

function safeDestination(value: string | null): string {
  if (value === "/portal/account" || value === "/portal/athlete" || value === "/coach-workspace") return value;
  return "/admin";
}

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const response = NextResponse.next({ request });

  // The public Hall of Fame page reads this endpoint without an admin session.
  // Its GET handler returns approved records only; POST still passes through auth
  // and performs its own tenant/role authorization in the route handler.
  if (path === "/api/sports/hall-of-fame" && request.method === "GET") return response;

  // Public information and deliberately public intake/feed endpoints stay available
  // without an administrative session. Athlete self-service is excluded above.
  if (isPublicPath(path)) return response;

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

  // Public routes remain usable if the auth provider is not configured; protected
  // routes fail closed instead of rendering an apparently operational panel.
  if (!validUrl || !key) {
    if (path === "/login") return response;
    if (isApiPath(path)) {
      return NextResponse.json(
        { error: "پیکربندی احراز هویت سامانه کامل نیست." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", path === "/coach-workspace" ? "/coach-workspace" : "/admin");
    return NextResponse.redirect(loginUrl);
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

  if (path === "/login") {
    if (!user) return supabaseResponse;
    const requestedNext = request.nextUrl.searchParams.get("next");
    return NextResponse.redirect(new URL(safeDestination(requestedNext), request.url));
  }

  if (!user) {
    if (isApiPath(path)) {
      return NextResponse.json(
        { error: "برای انجام این کار ابتدا وارد حساب شوید." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", "/admin");
    return NextResponse.redirect(loginUrl);
  }

  supabaseResponse.headers.set("Cache-Control", "private, no-store");
  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
