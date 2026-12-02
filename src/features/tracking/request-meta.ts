import { normalizeHost } from "@/features/routing/resolve-route";

export type Device = "mobile" | "tablet" | "desktop";

// Classificação simples pelo user agent; basta para cortar o funil por dispositivo.
export function deviceOf(userAgent: string | undefined): Device | null {
  if (!userAgent) return null;
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(userAgent)) return "tablet";
  if (/Mobi|iPhone|iPod|Android|BlackBerry|Opera Mini|IEMobile/i.test(userAgent)) return "mobile";
  return "desktop";
}

// Dados do visitante vindos da borda da Vercel.
export function requestMeta(headers: Headers) {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    host: normalizeHost(headers.get("host")),
    ip: forwarded || headers.get("x-real-ip") || undefined,
    userAgent: headers.get("user-agent")?.slice(0, 500) || undefined,
    country: headers.get("x-vercel-ip-country")?.toUpperCase() || null,
  };
}
