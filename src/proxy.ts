import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/token";

// Anyone without a valid signed session goes to /login. (The server re-checks the session on every action.)
export function proxy(req: NextRequest) {
  if (verifySession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  const url = new URL("/login", req.url);
  const { pathname, search } = req.nextUrl;
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!login|api/auth/|_next/|brand/|favicon\\.ico|icon|apple-icon|opengraph-image|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$).*)"] };
