import { describe, expect, it } from "vitest";
import { createInMemoryFilaCapturas } from "@/features/importacao/fila";
import { capturarDeNovo } from "./capturar-de-novo";
import { createInMemoryOfertaRepository } from "./in-memory-repository";
import type { OfertaDetalhe } from "./types";

const oferta = (parcial: Partial<OfertaDetalhe> = {}): OfertaDetalhe => ({
  id: "o1", fonteId: "abc", url: "https://swipe/x", titulo: "Mimika", status: "pronta", motivo: null, progresso: {}, porPasta: {}, totalBytes: 0,
  worker: null, capturaStatus: null, criadoEm: "2026-12-15T10:00:00Z", atualizadoEm: "2026-12-15T10:00:00Z", pegoEm: null,
  links: { funilUrl: "https://quiz.exemplo.com/q" }, avisos: [], arquivos: [], captura: null, ...parcial,
});

async function cenario(parcial: Partial<OfertaDetalhe> = {}) {
  const ofertas = createInMemoryOfertaRepository([oferta(parcial)]);
  const fila = createInMemoryFilaCapturas();
  return { ofertas, fila, deps: { ofertas, fila } };
}

describe("capturarDeNovo", () => {
  it("oferta sem captura: cria a partir do link do funil e vincula", async () => {
    const { deps, fila, ofertas } = await cenario();
    const r = await capturarDeNovo(deps, "o1", "dev@x");
    expect(r.success && r.data.jaEmAndamento).toBe(false);
    expect(fila.linhas.size).toBe(1);
    const nova = [...fila.linhas.values()][0];
    expect(nova.url).toBe("https://quiz.exemplo.com/q");
    expect(ofertas.linhas.get("o1")!.captura?.id).toBe(nova.id);
  });

  it("captura pronta: cria outra igual (url, idioma, limites) e mantém a antiga", async () => {
    const { deps, fila, ofertas } = await cenario();
    const antiga = await fila.enfileirar({ url: "https://quiz.exemplo.com/q", idioma: "pt-BR", nomeInterno: "Quiz", limites: { maxTelas: 20, maxCaminhos: 50, maxArquivoMb: 5 } }, "dev@x");
    fila.linhas.get(antiga)!.status = "pronta";
    await ofertas.vincularCaptura("o1", antiga, null);
    const r = await capturarDeNovo(deps, "o1", "dev@x");
    expect(r.success).toBe(true);
    expect(fila.linhas.size).toBe(2);
    expect(fila.linhas.get(antiga)!.status).toBe("pronta");
    const nova = [...fila.linhas.values()].find((l) => l.id !== antiga)!;
    expect(nova.limites.maxTelas).toBe(20);
    expect(nova.nomeInterno).toBe("Quiz");
    expect(ofertas.linhas.get("o1")!.captura?.id).toBe(nova.id);
  });

  it("captura em andamento: não cria outra", async () => {
    const { deps, fila, ofertas } = await cenario();
    const id = await fila.enfileirar({ url: "https://quiz.exemplo.com/q", idioma: "pt-BR", nomeInterno: null, limites: { maxTelas: 1, maxCaminhos: 1, maxArquivoMb: 1 } }, "dev@x");
    await ofertas.vincularCaptura("o1", id, null);
    const r = await capturarDeNovo(deps, "o1", "dev@x");
    expect(r).toEqual({ success: true, data: { capturaId: id, jaEmAndamento: true } });
    expect(fila.linhas.size).toBe(1);
  });

  it("dois cliques juntos: fica uma captura viva", async () => {
    const { deps, fila } = await cenario();
    const [a, b] = await Promise.all([capturarDeNovo(deps, "o1", "dev@x"), capturarDeNovo(deps, "o1", "dev@x")]);
    expect(a.success && b.success).toBe(true);
    const vivas = [...fila.linhas.values()].filter((l) => l.status === "na_fila");
    expect(vivas).toHaveLength(1);
    expect(a.success && b.success && a.data.capturaId === b.data.capturaId).toBe(true);
  });

  it("sem link de funil e sem captura: erro claro", async () => {
    const { deps, fila } = await cenario({ links: {} });
    const r = await capturarDeNovo(deps, "o1", "dev@x");
    expect(r.success).toBe(false);
    expect(fila.linhas.size).toBe(0);
  });

  it("oferta inexistente", async () => {
    const { deps } = await cenario();
    expect((await capturarDeNovo(deps, "zzz", "dev@x")).success).toBe(false);
  });
});
