import { afterEach, describe, expect, it, vi } from "vitest";
import { authEnv } from "./env";

afterEach(() => vi.unstubAllEnvs());

describe("authEnv", () => {
  const base = () => {
    vi.stubEnv("STUDIO_ALLOWED_EMAILS", " A@Exemplo.com , b@exemplo.com ");
    vi.stubEnv("STUDIO_SESSION_SECRET", "x".repeat(32));
  };

  it("lê a lista normalizada e o segredo", () => {
    base();
    expect(authEnv()).toMatchObject({ STUDIO_ALLOWED_EMAILS: ["a@exemplo.com", "b@exemplo.com"] });
  });

  it("AUTH_DEV_BYPASS_EMAIL vazio (como no .env.example) conta como ausente", () => {
    base();
    vi.stubEnv("AUTH_DEV_BYPASS_EMAIL", "");
    expect(authEnv().AUTH_DEV_BYPASS_EMAIL).toBeUndefined();
  });

  it("segredo curto é recusado", () => {
    base();
    vi.stubEnv("STUDIO_SESSION_SECRET", "curto");
    expect(() => authEnv()).toThrow(/STUDIO_SESSION_SECRET/);
  });
});
