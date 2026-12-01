import { describe, expect, it } from "vitest";
import { authErrorMessage, publicErrorCode } from "./messages";

describe("mensagens da tela de entrar", () => {
  it("cadastro fora da lista e conta já existente dizem a mesma coisa (não revela a lista)", () => {
    expect(authErrorMessage("not_allowed")).toBe(authErrorMessage("already_exists"));
  });

  it("o código que vai na URL também não diferencia fora da lista de conta existente", () => {
    expect(publicErrorCode("not_allowed")).toBe(publicErrorCode("already_exists"));
    expect(publicErrorCode("not_allowed")).not.toMatch(/allowed|exists/);
    expect(authErrorMessage(publicErrorCode("not_allowed"))).toMatch(/não foi possível criar/i);
    expect(publicErrorCode("weak_password")).toBe("weak_password");
  });

  it("e-mail errado e senha errada também são indistinguíveis", () => {
    expect(authErrorMessage("invalid_credentials")).toMatch(/e-mail ou senha/i);
  });

  it("código desconhecido vindo da URL não vira texto arbitrário", () => {
    expect(authErrorMessage("<script>")).toBeNull();
    expect(authErrorMessage(undefined)).toBeNull();
  });
});
