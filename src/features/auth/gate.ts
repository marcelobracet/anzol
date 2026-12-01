import { STUDIO_LOGIN_PATH } from "@/features/routing/resolve-route";

export type GateDecision = { action: "allow" } | { action: "redirect"; to: string } | { action: "unauthorized" };

type Input = { pathname: string; search: string; signedIn: boolean; login: boolean };

/** O que o proxy faz com uma requisição ao host do Studio, dado se há sessão válida. */
export function gateStudio({ pathname, search, signedIn, login }: Input): GateDecision {
  if (login) return signedIn ? { action: "redirect", to: "/" } : { action: "allow" };
  if (signedIn) return { action: "allow" };
  if (pathname === "/api" || pathname.startsWith("/api/")) return { action: "unauthorized" };
  const target = `${pathname}${search}`;
  return { action: "redirect", to: target === "/" ? STUDIO_LOGIN_PATH : `${STUDIO_LOGIN_PATH}?next=${encodeURIComponent(target)}` };
}

/** Destino depois do login: só caminho relativo deste site (evita open redirect). */
export function safeNext(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  if (value === STUDIO_LOGIN_PATH || value.startsWith(`${STUDIO_LOGIN_PATH}?`)) return "/";
  return value;
}
