import { NextResponse, type NextRequest } from "next/server";

// Redirection vers /login sans cookie de session. La vraie vérification se fait côté serveur dans chaque route API.
export function middleware(req: NextRequest) {
  if (!req.cookies.get("session")) return NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/((?!login|api|_next|favicon.ico).*)"] };
