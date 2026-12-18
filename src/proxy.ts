import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { readToken } from "@/lib/auth-token";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const token = readToken<{ role: string; exp: number }>(request.cookies.get("faza_admin")?.value);
  if (isAdmin && pathname !== "/admin/login" && token?.role !== "admin") {
    const url = request.nextUrl.clone();
    url.pathname = "/admin/login";
    url.search = "";
    return withHeaders(NextResponse.redirect(url));
  }
  if (pathname === "/admin/login" && token?.role === "admin") {
    const url = request.nextUrl.clone();
    url.pathname = "/admin";
    return withHeaders(NextResponse.redirect(url));
  }
  return withHeaders(NextResponse.next());
}

function withHeaders(response: NextResponse) {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
