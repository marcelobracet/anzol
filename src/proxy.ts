import { NextResponse, type NextRequest } from "next/server";
import { gateStudio } from "@/features/auth/gate";
import { SESSION_COOKIE } from "@/features/auth/session";
import { authenticateStudio } from "@/features/auth/studio-auth";
import { resolveRoute } from "@/features/routing/resolve-route";
import { routingEnv } from "@/lib/env";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const env = routingEnv();
  const decision = resolveRoute(
    { host: request.headers.get("host"), pathname },
    { studioHost: env.STUDIO_HOST, blockedHosts: env.BLOCKED_HOSTS },
  );

  switch (decision.kind) {
    case "not-found":
      return new NextResponse("Not found", { status: 404 });
    case "webhook":
    case "runtime-api":
      return NextResponse.next();
    case "runtime":
      return NextResponse.rewrite(new URL(`${decision.rewrite}${search}`, request.url));
    case "studio":
    case "studio-login": {
      const auth = await authenticateStudio(request.cookies.get(SESSION_COOKIE)?.value);
      const gate = gateStudio({ pathname, search, signedIn: auth.ok, login: decision.kind === "studio-login" });
      if (gate.action === "unauthorized") return NextResponse.json({ success: false, error: "Não autorizado" }, { status: 401 });
      if (gate.action === "redirect") return NextResponse.redirect(new URL(gate.to, request.url), 303);
      if (!decision.rewrite) return NextResponse.next();
      return NextResponse.rewrite(new URL(`${decision.rewrite}${search}`, request.url));
    }
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
