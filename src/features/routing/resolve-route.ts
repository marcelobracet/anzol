export type RoutingConfig = {
  studioHost: string;
  // Hosts (e seus subdomínios) que nunca servem quiz. O Studio é a única exceção.
  blockedHosts: readonly string[];
};

export type RouteDecision =
  | { kind: "studio"; rewrite: string | null }
  | { kind: "studio-login"; rewrite: string } // única página do Studio aberta sem sessão
  | { kind: "webhook" }
  | { kind: "mcp" } // MCP: autentica pelo token pessoal, não pela sessão do Studio
  | { kind: "runtime"; rewrite: string }
  | { kind: "runtime-api" }
  | { kind: "not-found" };

const HOST_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;
const NOT_FOUND: RouteDecision = { kind: "not-found" };
// Allowlist exata: domínios de oferta só expõem estas rotas de API.
const RUNTIME_API_PATHS = ["/api/t", "/api/t/purchases", "/api/t/geo"];

export function normalizeHost(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const host = raw.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  return HOST_PATTERN.test(host) ? host : null;
}

const startsWithSegment = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

const isBlocked = (host: string, blocked: readonly string[]) =>
  blocked.some((b) => host === b || host.endsWith(`.${b}`));

export const STUDIO_LOGIN_PATH = "/entrar";

function resolveStudio(pathname: string): RouteDecision {
  if (pathname === STUDIO_LOGIN_PATH) return { kind: "studio-login", rewrite: "/auth/entrar" };
  if (startsWithSegment(pathname, "/api/webhooks")) return { kind: "webhook" };
  if (pathname === "/api/mcp") return { kind: "mcp" };
  if (startsWithSegment(pathname, "/api/studio")) return { kind: "studio", rewrite: null };
  if (["/api", "/r", "/auth"].some((p) => startsWithSegment(pathname, p))) return NOT_FOUND;
  if (startsWithSegment(pathname, "/studio")) return { kind: "studio", rewrite: null };
  return { kind: "studio", rewrite: pathname === "/" ? "/studio" : `/studio${pathname}` };
}

function resolveRuntime(host: string, pathname: string): RouteDecision {
  if (RUNTIME_API_PATHS.includes(pathname)) return { kind: "runtime-api" };
  const internal = ["/api", "/studio", "/r", "/auth"].some((p) => startsWithSegment(pathname, p));
  if (internal) return NOT_FOUND;
  return { kind: "runtime", rewrite: pathname === "/" ? `/r/${host}` : `/r/${host}${pathname}` };
}

export function resolveRoute(
  request: { host: string | null; pathname: string },
  config: RoutingConfig,
): RouteDecision {
  const host = normalizeHost(request.host);
  if (!host) return NOT_FOUND;
  if (host === normalizeHost(config.studioHost)) return resolveStudio(request.pathname);
  if (isBlocked(host, config.blockedHosts)) return NOT_FOUND;
  return resolveRuntime(host, request.pathname);
}
