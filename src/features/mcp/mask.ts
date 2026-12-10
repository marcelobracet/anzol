import type { ResponseRow } from "@/features/dashboard/responses-types";

// Lead mascarado por padrão (docs/mcp-contrato.md): o completo só com o escopo `leads`.

export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "***";
  const dot = domain.lastIndexOf(".");
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : "";
  return `${user.slice(0, 1)}***@${host.slice(0, 1)}***${tld}`;
}

/** Mantém o código do país (com +) e os 2 últimos dígitos; o resto vira *. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length <= 4) return "*".repeat(digits.length);
  const country = phone.trim().startsWith("+") ? digits.slice(0, 2) : "";
  const rest = digits.slice(country.length);
  return `${country ? `+${country} ` : ""}${"*".repeat(rest.length - 2)}${rest.slice(-2)}`;
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export type McpLead = { nome: string | null; email: string | null; telefone: string | null };

export function presentLead(lead: ResponseRow["lead"], full: boolean): McpLead | null {
  if (!lead) return null;
  if (full) return { nome: lead.name, email: lead.email, telefone: lead.phone };
  return {
    nome: lead.name ? firstName(lead.name) : null,
    email: lead.email ? maskEmail(lead.email) : null,
    telefone: lead.phone ? maskPhone(lead.phone) : null,
  };
}
