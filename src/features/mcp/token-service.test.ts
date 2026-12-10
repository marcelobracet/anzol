import { beforeEach, describe, expect, it } from "vitest";
import { createInMemoryMcpStore } from "./in-memory-repository";
import { createTokenService, hashToken, LIMITS, type TokenService } from "./token-service";

const OWNER = "vitral@example.com";
let store: ReturnType<typeof createInMemoryMcpStore>;
let service: TokenService;

beforeEach(() => {
  store = createInMemoryMcpStore();
  service = createTokenService(store.tokens, store.audit);
});

async function createOk(extra: Partial<Parameters<TokenService["create"]>[0]> = {}) {
  const result = await service.create({ ownerEmail: OWNER, name: "notebook", scope: "leitura", ...extra });
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe("create", () => {
  it("gera anz_ + 32 bytes base64url e guarda só hash e prefixo", async () => {
    const { token, record } = await createOk();
    expect(token).toMatch(/^anz_[A-Za-z0-9_-]{43}$/);
    expect(record.prefix).toBe(token.slice(0, 8));
    expect(record.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(store.tokens.rows)).not.toContain(token);
  });

  it("sem expiração por padrão; aceita data futura opcional", async () => {
    expect((await createOk()).record.expiresAt).toBeNull();
    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect((await createOk({ expiresAt: future })).record.expiresAt).toBe(future);
    expect(await service.create({ ownerEmail: OWNER, name: "x", scope: "leitura", expiresAt: "2000-01-01T00:00:00Z" })).toMatchObject({ ok: false });
  });

  it("no máximo 5 ativos por pessoa; revogado libera vaga", async () => {
    const created = [];
    for (let i = 0; i < 5; i++) created.push(await createOk());
    expect(await service.create({ ownerEmail: OWNER, name: "6", scope: "leitura" })).toMatchObject({ ok: false });
    await service.revoke(OWNER, created[0].record.id);
    await createOk();
  });

  it("recusa escopo desconhecido", async () => {
    expect(await service.create({ ownerEmail: OWNER, name: "x", scope: "admin" as never })).toMatchObject({ ok: false });
  });
});

describe("authenticate", () => {
  it("aceita Bearer válido e atualiza last_used_at", async () => {
    const { token, record } = await createOk({ scope: "leitura+leads" });
    expect(await service.authenticate(`Bearer ${token}`)).toEqual({ tokenId: record.id, ownerEmail: OWNER, scope: "leitura+leads" });
    expect(store.tokens.rows[0].lastUsedAt).not.toBeNull();
  });

  it("falha igual (null) para ausente, malformado, desconhecido, revogado e expirado, e registra a negação", async () => {
    const { token, record } = await createOk({ expiresAt: new Date(Date.now() + 60_000).toISOString() });
    const later = new Date(Date.now() + 120_000);
    expect(await service.authenticate(null)).toBeNull();
    expect(await service.authenticate("Basic abc")).toBeNull();
    expect(await service.authenticate(`Bearer anz_${"x".repeat(43)}`)).toBeNull();
    expect(await service.authenticate(`Bearer ${token}`, later)).toBeNull();
    await service.revoke(OWNER, record.id);
    expect(await service.authenticate(`Bearer ${token}`)).toBeNull();
    expect(store.audit.entries).toHaveLength(5);
    expect(store.audit.entries.every((e) => e.outcome === "negado" && e.errorCode === "nao_autorizado")).toBe(true);
  });

  it("revogação vale na hora e só pelo dono", async () => {
    const { token, record } = await createOk();
    expect(await service.revoke("outro@example.com", record.id)).toBe(false);
    expect(await service.authenticate(`Bearer ${token}`)).not.toBeNull();
    expect(await service.revoke(OWNER, record.id)).toBe(true);
    expect(await service.authenticate(`Bearer ${token}`)).toBeNull();
  });
});

describe("consume", () => {
  it("60 por minuto; a 61ª é limite com tentar_em_segundos e fica registrada", async () => {
    const { record } = await createOk();
    const p = { tokenId: record.id, ownerEmail: OWNER, scope: "leitura" as const };
    const now = new Date("2026-12-10T14:03:20Z");
    for (let i = 0; i < LIMITS.perMinute; i++) expect(await service.consume(p, "x", now)).toEqual({ ok: true });
    expect(await service.consume(p, "x", now)).toEqual({ ok: false, retryAfter: 40 });
    expect(store.audit.entries.at(-1)).toMatchObject({ outcome: "limite", errorCode: "limite" });
    expect(await service.consume(p, "x", new Date("2026-12-10T14:04:00Z"))).toEqual({ ok: true });
  });

  it("2000 por dia", async () => {
    const { record } = await createOk();
    const p = { tokenId: record.id, ownerEmail: OWNER, scope: "leitura" as const };
    for (let i = 0; i < LIMITS.perDay; i++) {
      const at = new Date(Date.UTC(2026, 11, 10, 0, Math.floor(i / 50)));
      expect((await service.consume(p, "x", at)).ok).toBe(true);
    }
    expect(await service.consume(p, "x", new Date("2026-12-10T23:59:00Z"))).toEqual({ ok: false, retryAfter: 60 });
  });
});
