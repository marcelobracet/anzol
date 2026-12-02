import { describe, expect, it } from "vitest";
import { hashPassword, passwordProblem, verifyPassword } from "./password";

// Custo baixo só no teste; produção usa o padrão (N = 2^17).
const FAST = { cost: 2 ** 10 };

describe("hash de senha (scrypt)", () => {
  it("confere a senha certa e recusa a errada", async () => {
    const stored = await hashPassword("cavalo-bateria-grampo", FAST);
    expect(await verifyPassword("cavalo-bateria-grampo", stored)).toBe(true);
    expect(await verifyPassword("cavalo-bateria-grampa", stored)).toBe(false);
  });

  it("nunca guarda a senha e usa sal diferente a cada hash", async () => {
    const a = await hashPassword("mesma-senha-123", FAST);
    const b = await hashPassword("mesma-senha-123", FAST);
    expect(a).not.toContain("mesma-senha-123");
    expect(a).not.toBe(b);
    expect(a.startsWith("scrypt$")).toBe(true);
  });

  it("guarda os parâmetros junto: hash antigo continua valendo se o custo mudar", async () => {
    const stored = await hashPassword("outra-senha-boa", FAST);
    expect(stored.split("$")[1]).toBe(String(2 ** 10));
    expect(await verifyPassword("outra-senha-boa", stored)).toBe(true);
  });

  it("formato inválido não quebra, só recusa", async () => {
    expect(await verifyPassword("x", "lixo")).toBe(false);
    expect(await verifyPassword("x", "scrypt$abc$8$1$$")).toBe(false);
  });

  it("custo padrão é o recomendado pela OWASP", async () => {
    const stored = await hashPassword("senha-de-producao-1");
    expect(stored.split("$").slice(1, 4)).toEqual([String(2 ** 17), "8", "1"]);
  }, 20_000);
});

describe("regra de senha", () => {
  it("exige ao menos 10 caracteres e no máximo 128", () => {
    expect(passwordProblem("curta")).toMatch(/10 caracteres/);
    expect(passwordProblem("a".repeat(129))).toMatch(/128/);
    expect(passwordProblem("dez-chars!")).toBeNull();
  });
});
