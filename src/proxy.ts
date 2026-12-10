import { NextResponse, type NextRequest } from "next/server";
import { gateStudio } from "@/features/auth/gate";
import { SESSION_COOKIE } from "@/features/auth/session";
import { authenticateStudio } from "@/features/auth/studio-auth";
import { FORCED_COOKIE, VISITOR_COOKIE, bucketOf, formatToken, isVisitorId, parseVariantKey, withToken } from "@/features/experiments/assign";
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
    case "mcp":
    case "runtime-api":
      return NextResponse.next();
    case "runtime":
      return runtimeRewrite(request, decision.rewrite, search);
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

const YEAR = 60 * 60 * 24 * 365;

// Teste A/B: o visitante ganha um id fixo (cookie) e o caminho interno leva o token do sorteio.
// ?ab=B força a variante B e fica lembrado (para testar cada versão ou uma campanha por variante).
function runtimeRewrite(request: NextRequest, rewrite: string, search: string) {
  const existing = request.cookies.get(VISITOR_COOKIE)?.value;
  const visitorId = isVisitorId(existing) ? existing : crypto.randomUUID().replace(/-/g, "");
  const forcedParam = parseVariantKey(request.nextUrl.searchParams.get("ab"));
  const forced = forcedParam ?? parseVariantKey(request.cookies.get(FORCED_COOKIE)?.value);
  const token = formatToken(forced ? { kind: "forced", key: forced } : { kind: "bucket", bucket: bucketOf(visitorId) });

  const response = NextResponse.rewrite(new URL(`${withToken(rewrite, token)}${search}`, request.url));
  const cookie = { httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "lax" as const, path: "/" };
  if (visitorId !== existing) response.cookies.set(VISITOR_COOKIE, visitorId, { ...cookie, maxAge: YEAR });
  if (forcedParam) response.cookies.set(FORCED_COOKIE, forcedParam, { ...cookie, maxAge: 60 * 60 * 24 * 30 });
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
