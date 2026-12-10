import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { SCOPES, type McpAuditRepository, type McpToken, type McpTokenRepository, type Scope } from "./repository";

export const TOKEN_PREFIX = "anz_";
export const MAX_ACTIVE_TOKENS = 5;
export const LIMITS = { perMinute: 60, perDay: 2000, writesPerMinute: 20 } as const;

const TOKEN_RE = /^anz_[A-Za-z0-9_-]{43}$/;

export function generateToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export const isActive = (t: McpToken, now: Date) => !t.revokedAt && (!t.expiresAt || new Date(t.expiresAt) > now);
export const canWrite = (scope: Scope) => scope.includes("escrita");
export const canSeeLeads = (scope: Scope) => scope.endsWith("+leads");

export type Principal = { tokenId: string; ownerEmail: string; scope: Scope };

export type CreateResult = { ok: true; token: string; record: McpToken } | { ok: false; error: string };

export function createTokenService(tokens: McpTokenRepository, audit: McpAuditRepository) {
  return {
    /** Cria o token e devolve o valor uma única vez. Só o hash e o prefixo ficam guardados. */
    async create(input: { ownerEmail: string; name: string; scope: Scope; expiresAt?: string | null }, now = new Date()): Promise<CreateResult> {
      const name = input.name.trim();
      if (!name || name.length > 80) return { ok: false, error: "Nome do token: de 1 a 80 caracteres" };
      if (!SCOPES.includes(input.scope)) return { ok: false, error: "Escopo inválido" };
      if (input.expiresAt && !(new Date(input.expiresAt) > now)) return { ok: false, error: "A expiração precisa ser no futuro" };
      const active = (await tokens.listByOwner(input.ownerEmail)).filter((t) => isActive(t, now));
      if (active.length >= MAX_ACTIVE_TOKENS) return { ok: false, error: `Limite de ${MAX_ACTIVE_TOKENS} tokens ativos. Revogue um antes.` };
      const token = generateToken();
      const record = await tokens.create({
        ownerEmail: input.ownerEmail,
        name,
        prefix: token.slice(0, 8),
        tokenHash: hashToken(token),
        scope: input.scope,
        createdAt: now.toISOString(),
        expiresAt: input.expiresAt ?? null,
      });
      return { ok: true, token, record };
    },

    list: (ownerEmail: string) => tokens.listByOwner(ownerEmail),

    /** Só o dono revoga. Efeito imediato: a checagem é feita em toda chamada, sem cache. */
    async revoke(ownerEmail: string, id: string, now = new Date()): Promise<boolean> {
      const own = (await tokens.listByOwner(ownerEmail)).some((t) => t.id === id);
      return own ? tokens.revoke(id, now.toISOString()) : false;
    },

    /**
     * Valida o cabeçalho `Authorization`. Qualquer falha devolve null (sempre o mesmo 401 para o cliente)
     * e grava a negação no registro.
     */
    async authenticate(authorization: string | null, now = new Date()): Promise<Principal | null> {
      const raw = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";
      const hash = hashToken(raw);
      const found = TOKEN_RE.test(raw) ? await tokens.findByHash(hash) : null;
      const valid = !!found && timingSafeEqual(Buffer.from(found.tokenHash), Buffer.from(hash)) && isActive(found, now);
      if (!found || !valid) {
        await audit.record({ tokenId: found?.id ?? null, ownerEmail: found?.ownerEmail ?? null, tool: "*auth", outcome: "negado", errorCode: "nao_autorizado" });
        return null;
      }
      await tokens.touch(found.id, now.toISOString());
      return { tokenId: found.id, ownerEmail: found.ownerEmail, scope: found.scope };
    },

    /** Escritas: 20/min por token, além do limite geral. Contador à parte (buckets `wm:`/`wd:`). */
    async consumeWrite(p: Principal, tool: string, now = new Date()): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
      const iso = now.toISOString();
      const { minute } = await audit.hit(p.tokenId, `wm:${iso.slice(0, 16)}`, `wd:${iso.slice(0, 10)}`);
      if (minute <= LIMITS.writesPerMinute) return { ok: true };
      await audit.record({ tokenId: p.tokenId, ownerEmail: p.ownerEmail, tool, outcome: "limite", errorCode: "limite" });
      return { ok: false, retryAfter: 60 - now.getUTCSeconds() };
    },

    /** Conta a chamada no minuto e no dia. Estourou: grava `limite` e diz quanto esperar. */
    async consume(p: Principal, tool: string, now = new Date()): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
      const iso = now.toISOString();
      const { minute, day } = await audit.hit(p.tokenId, `m:${iso.slice(0, 16)}`, `d:${iso.slice(0, 10)}`);
      if (minute <= LIMITS.perMinute && day <= LIMITS.perDay) return { ok: true };
      const retryAfter = day > LIMITS.perDay ? secondsUntilNextDay(now) : 60 - now.getUTCSeconds();
      await audit.record({ tokenId: p.tokenId, ownerEmail: p.ownerEmail, tool, outcome: "limite", errorCode: "limite" });
      return { ok: false, retryAfter };
    },
  };
}

function secondsUntilNextDay(now: Date): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.ceil((next - now.getTime()) / 1000);
}

export type TokenService = ReturnType<typeof createTokenService>;
