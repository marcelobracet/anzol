import { describe, expect, it } from "vitest";
import { captura, tela } from "./fixtures";
import { linearizar } from "./linearizar";

const ids = (c: ReturnType<typeof captura>) => linearizar(c).ordem.map((p) => p.telaId);

describe("linearizar", () => {
  it("mantém um funil reto na ordem", () => {
    const c = captura([tela("a"), tela("b"), tela("c")], [["a", "b"], ["b", "c"]]);
    expect(linearizar(c)).toEqual({
      ordem: [{ telaId: "a", ramo: null }, { telaId: "b", ramo: null }, { telaId: "c", ramo: null }],
      avisos: [],
    });
  });

  it("marca como ramo a tela que só aparece numa resposta", () => {
    const c = captura(
      [tela("a"), tela("x"), tela("fim")],
      [["a", "x", "Sim", "opcao"], ["a", "fim", "Não", "opcao"], ["x", "fim"]],
    );
    expect(linearizar(c).ordem).toEqual([
      { telaId: "a", ramo: null },
      { telaId: "x", ramo: "Sim" },
      { telaId: "fim", ramo: null },
    ]);
  });

  it("duas opções para a mesma tela não criam ramo", () => {
    const c = captura([tela("a"), tela("b")], [["a", "b", "Sim", "opcao"], ["a", "b", "Não", "opcao"]]);
    expect(linearizar(c).ordem.every((p) => p.ramo === null)).toBe(true);
  });

  it("ignora a aresta que volta e avisa", () => {
    const c = captura([tela("a"), tela("b")], [["a", "b"], ["b", "a", "Voltar"]]);
    const r = linearizar(c);
    expect(r.ordem.map((p) => p.telaId)).toEqual(["a", "b"]);
    expect(r.avisos[0]).toMatch(/1 aresta/);
  });

  it("deixa de fora telas sem caminho e avisa", () => {
    const c = captura([tela("a"), tela("b"), tela("solta")], [["a", "b"]]);
    const r = linearizar(c);
    expect(ids(c)).toEqual(["a", "b"]);
    expect(r.avisos[0]).toMatch(/1 tela/);
  });

  it("devolve vazio para captura sem telas", () => {
    expect(linearizar(captura([], []))).toEqual({ ordem: [], avisos: ["Captura sem telas"] });
  });
});
