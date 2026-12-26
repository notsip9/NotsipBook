import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const PUBLIC_PATHS = ["/login", "/register", "/welcome", "/manual", "/p", "/r", "/u", "/solvency"];

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/icon") ||
    pathname.startsWith("/apple-icon") ||
    pathname.startsWith("/storage") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const hasSession = Boolean(request.cookies.get("nb_access_token")?.value);
  const publicPath = isPublicPath(pathname);

  if (!hasSession && !publicPath) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Never bounce /login or /register based on cookie presence alone. A stale or
  // expired token would otherwise redirect the visitor straight back to the page
  // they came from, making the auth buttons appear broken.
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api).*)"],
};
