import { describe, expect, it } from "vitest";
import { resolveDevBypass } from "./dev-bypass";

describe("resolveDevBypass", () => {
  it("nunca libera em produção na Vercel", () => {
    expect(
      resolveDevBypass({ vercelEnv: "production", nodeEnv: "production", email: "a@b.com" }),
    ).toBeNull();
  });

  it("nunca libera em build de produção fora da Vercel", () => {
    expect(
      resolveDevBypass({ vercelEnv: undefined, nodeEnv: "production", email: "a@b.com" }),
    ).toBeNull();
  });

  it("libera em preview e desenvolvimento quando configurado", () => {
    expect(
      resolveDevBypass({ vercelEnv: "preview", nodeEnv: "production", email: "A@b.com" }),
    ).toBe("a@b.com");
    expect(
      resolveDevBypass({ vercelEnv: undefined, nodeEnv: "development", email: "a@b.com" }),
    ).toBe("a@b.com");
  });

  it("não libera sem e-mail configurado", () => {
    expect(
      resolveDevBypass({ vercelEnv: undefined, nodeEnv: "development", email: undefined }),
    ).toBeNull();
  });
});
