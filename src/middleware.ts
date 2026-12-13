import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// "/hub/" pages carry their own screen secret; "/pi/" is the Raspberry Pi setup script (no secrets in it).
const publicPaths = ["/login", "/demo", "/manifest.webmanifest", "/icons", "/reveal", "/hub/", "/pi/"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Tell the API guard which route is being called (it enforces what a child account may do).
  // Set on every request, replacing anything a client sent, so it cannot be spoofed.
  const headers = new Headers(req.headers);
  headers.set("x-slipnote-path", pathname);
  headers.set("x-slipnote-method", req.method);
  const forward = () => NextResponse.next({ request: { headers } });

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/auth/login") ||
    pathname.startsWith("/api/reveal/") ||
    publicPaths.some((p) => pathname.startsWith(p)) ||
    // Short addresses typed on a TV or a Raspberry Pi (exact, so /tv-hub still needs sign-in).
    pathname === "/tv" ||
    pathname === "/pi"
  ) {
    return forward();
  }

  const session = req.cookies.get("slipnote_session");
  if (!session?.value && !pathname.startsWith("/api/")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  return forward();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};