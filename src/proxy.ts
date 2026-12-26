import { NextResponse, type NextRequest } from "next/server";

import { loginHref } from "@/lib/auth/return-to";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/token";

/**
 * Sends visitors without a valid admin session from the admins' pages to /login
 * and back. This is only a convenience redirect: each page and every admin Server Action
 * check the session themselves, including that the member is still a
 * current officer.
 */
export async function proxy(request: NextRequest) {
  const memberId = await verifySessionToken(
    request.cookies.get(SESSION_COOKIE)?.value,
    process.env.SESSION_SECRET,
  );

  if (!memberId) {
    return NextResponse.redirect(
      new URL(loginHref(`${request.nextUrl.pathname}${request.nextUrl.search}`), request.url),
    );
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/attendance", "/points"],
};
