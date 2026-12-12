import { describe, expect, it } from "vitest";
import { Captura as DaFerramenta } from "../../../tools/captura/src/esquema";
import { Capturada } from "./captura";
import { capturaRamificada } from "./fixtures";

// O espelho do formato (captura.ts) precisa aceitar o que `tools/captura` gera.
describe("formato da captura", () => {
  it("o que a ferramenta valida, o app aceita", () => {
    const c = capturaRamificada();
    const completa = { ...c, viewport: { largura: 390, altura: 844 }, limites: { maxTelas: 60, maxCaminhos: 400, maxArquivoMb: 15 }, fonte: null, fontes: [], cores: [], idioma: { ...c.idioma, metodo: "html-lang" as const } };
    const dela = DaFerramenta.parse(completa);
    expect(Capturada.safeParse(dela).success).toBe(true);
  });
});
