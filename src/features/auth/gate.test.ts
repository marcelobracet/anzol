import { describe, expect, it } from "vitest";
import { gateStudio, safeNext } from "./gate";

describe("gateStudio (proxy do host do Studio)", () => {
  it("com sessão, segue normalmente", () => {
    expect(gateStudio({ pathname: "/quizzes/1", search: "?a=1", signedIn: true, login: false })).toEqual({ action: "allow" });
  });

  it("página sem sessão vai para /entrar guardando o destino", () => {
    expect(gateStudio({ pathname: "/quizzes/1", search: "?tab=2", signedIn: false, login: false })).toEqual({
      action: "redirect",
      to: "/entrar?next=%2Fquizzes%2F1%3Ftab%3D2",
    });
    expect(gateStudio({ pathname: "/", search: "", signedIn: false, login: false })).toEqual({ action: "redirect", to: "/entrar" });
  });

  it("API do Studio sem sessão responde 401 (não redireciona fetch)", () => {
    expect(gateStudio({ pathname: "/api/studio/quizzes/1/responses", search: "", signedIn: false, login: false })).toEqual({ action: "unauthorized" });
  });

  it("tela de login é aberta sem sessão; com sessão volta para o início", () => {
    expect(gateStudio({ pathname: "/entrar", search: "", signedIn: false, login: true })).toEqual({ action: "allow" });
    expect(gateStudio({ pathname: "/entrar", search: "", signedIn: true, login: true })).toEqual({ action: "redirect", to: "/" });
  });
});

describe("safeNext", () => {
  it("aceita só caminho do próprio site", () => {
    expect(safeNext("/quizzes/1?tab=2")).toBe("/quizzes/1?tab=2");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext("//evil.com/x")).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
    expect(safeNext(null)).toBe("/");
    expect(safeNext("/entrar")).toBe("/");
  });
});
