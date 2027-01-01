import { type NextRequest, NextResponse } from "next/server";
import { verifySignedSessionToken } from "@/lib/auth/session-token";

export async function proxy(request: NextRequest) {
  const protectedRoute = request.nextUrl.pathname === "/" || [
    "/crm",
    "/deals",
    "/finance",
    "/clients",
    "/onboarding-projects",
    "/proposals",
    "/conversations",
    "/discovery",
    "/follow-ups",
    "/knowledge",
    "/meetings",
    "/outreach",
    "/research",
    "/business-units",
    "/automation",
    "/analytics",
    "/ai-assistant",
    "/integrations",
    "/services",
    "/team",
    "/settings",
  ].some((path) => request.nextUrl.pathname === path || request.nextUrl.pathname.startsWith(`${path}/`));

  if (protectedRoute) {
    const token = request.cookies.get("emrald-session")?.value;
    if (!token || !verifySignedSessionToken(token)) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", request.nextUrl.pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next({
    request: {
      headers: request.headers,
    },
  });
}

export const config = {
  matcher: [
    "/",
    "/crm",
    "/crm/:path*",
    "/deals",
    "/deals/:path*",
    "/finance",
    "/finance/:path*",
    "/clients",
    "/clients/:path*",
    "/onboarding-projects",
    "/onboarding-projects/:path*",
    "/proposals",
    "/proposals/:path*",
    "/conversations",
    "/conversations/:path*",
    "/discovery",
    "/follow-ups",
    "/follow-ups/:path*",
    "/knowledge",
    "/meetings",
    "/meetings/:path*",
    "/outreach",
    "/outreach/:path*",
    "/research",
    "/business-units",
    "/automation",
    "/automation/:path*",
    "/analytics",
    "/analytics/:path*",
    "/ai-assistant",
    "/ai-assistant/:path*",
    "/integrations",
    "/integrations/:path*",
    "/services",
    "/team",
    "/settings/:path*",
    "/onboarding",
    "/login",
    "/signup",
    "/verify-email",
    "/forgot-password",
    "/reset-password",
    "/auth/callback",
  ],
};
