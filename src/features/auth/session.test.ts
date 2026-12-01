import { describe, expect, it } from "vitest";
import { SESSION_MAX_AGE_SECONDS, createSessionToken, sessionCookieOptions, verifySessionToken } from "./session";

const SECRET = "x".repeat(32);
const NOW = new Date("2026-12-01T12:00:00Z");

describe("sessão do Studio (cookie assinado)", () => {
  it("token criado é aceito e devolve o e-mail", async () => {
    const token = await createSessionToken("marcelo@exemplo.com", SECRET, NOW);
    expect(await verifySessionToken(token, SECRET, NOW)).toEqual({ email: "marcelo@exemplo.com" });
  });

  it("recusa token adulterado, de outro segredo ou vazio", async () => {
    const token = await createSessionToken("marcelo@exemplo.com", SECRET, NOW);
    expect(await verifySessionToken(token.slice(0, -2) + "xx", SECRET, NOW)).toBeNull();
    expect(await verifySessionToken(token, "y".repeat(32), NOW)).toBeNull();
    expect(await verifySessionToken(undefined, SECRET, NOW)).toBeNull();
  });

  it("expira depois de 30 dias", async () => {
    const token = await createSessionToken("marcelo@exemplo.com", SECRET, NOW);
    const later = new Date(NOW.getTime() + (SESSION_MAX_AGE_SECONDS + 60) * 1000);
    expect(await verifySessionToken(token, SECRET, later)).toBeNull();
  });

  it("cookie é httpOnly, sameSite lax e secure fora do dev", () => {
    expect(sessionCookieOptions(true)).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
    expect(sessionCookieOptions(false).secure).toBe(false);
  });
});
