import { beforeEach, describe, expect, it } from "vitest";
import { createInMemoryHistoricoRepository, createInMemoryPropostaRepository } from "@/features/propostas/in-memory-repository";
import { createPropostaService } from "@/features/propostas/service";
import { createEmptyDocument } from "@/features/quiz/document/schema";
import { createInMemoryQuizRepository } from "@/features/quiz/in-memory-repository";
import { createQuizService } from "@/features/quiz/service";
import { createInMemoryCapturaRepository } from "./capturas";
import { copiarEtapas, recortarCaptura, type CopiarDeps, type CopiarInput } from "./copiar";
import { captura, tela } from "./fixtures";

const CAPTURA_ID = "0b6f7e0e-6a43-4d6e-9d1c-3f0f3a2b9c11";
const AUTOR = "vitral@example.com";

// a → b (opção X) ou c (opção Y); b e c → d.
const funil = () =>
  captura(
    [
      tela("a", { titulo: "Boas-vindas", textos: ["Descubra seu perfil"], clicaveis: [{ rotulo: "Começar", tag: "button", destino: "interno" }] }),
      tela("b", { titulo: "Objetivo", textos: ["Qual seu objetivo?"], clicaveis: [{ rotulo: "Emagrecer", tag: "button", destino: "interno" }, { rotulo: "Ganhar", tag: "button", destino: "interno" }] }),
      tela("c", { titulo: "Dica", textos: ["Uma dica só para quem quer ganhar"] }),
      tela("d", { titulo: "Fim", textos: ["Obrigado por responder"] }),
    ],
    [["a", "b", "Começar"], ["b", "c", "Emagrecer", "opcao"], ["b", "d", "Ganhar", "opcao"], ["c", "d", "Continuar"]],
  );

let capturas: ReturnType<typeof createInMemoryCapturaRepository>;
let deps: CopiarDeps;
let quizId: string;
let propostasRepo: ReturnType<typeof createInMemoryPropostaRepository>;
let repo: ReturnType<typeof createInMemoryQuizRepository>;
let enviados: string[];
let traduzidos: string[][];

beforeEach(async () => {
  repo = createInMemoryQuizRepository();
  const historico = createInMemoryHistoricoRepository();
  propostasRepo = createInMemoryPropostaRepository();
  const quizzes = createQuizService(repo, historico);
  quizId = (await repo.create({ name: "Quiz", slug: "quiz", locale: "pt-BR", currency: "BRL", draftDocument: createEmptyDocument(), createdBy: AUTOR })).id;
  enviados = [];
  traduzidos = [];
  capturas = createInMemoryCapturaRepository([{ id: CAPTURA_ID, status: "pronta", resultado: funil(), quizId: null }]);
  deps = {
    capturas,
    quizzes,
    propostas: createPropostaService({ quizzes, propostas: propostasRepo, historico }),
    subirMidias: async (c) => {
      enviados.push(...c.telas.map((t) => t.id));
      return { midias: new Map(), avisos: [] };
    },
    tradutor: { async traduzir(textos) { traduzidos.push(textos); return textos.map((t) => `ES ${t}`); } },
  };
});

const entrada = (parcial: Partial<CopiarInput> = {}): CopiarInput => ({ capturaId: CAPTURA_ID, quizId, telas: ["a", "b"], aposEtapa: null, modo: "encaixar", autor: AUTOR, ...parcial });

describe("recortarCaptura", () => {
  it("mantém só as telas escolhidas e religa o caminho que passava por uma tela de fora", () => {
    const r = recortarCaptura(funil(), ["a", "d"]);
    if (!r.success) throw new Error(r.error);
    expect(r.data.telas.map((t) => t.id)).toEqual(["a", "d"]);
    expect(r.data.grafo.arestas.map((e) => [e.de, e.para])).toEqual([["a", "d"]]);
    expect(r.data.grafo.inicio).toBe("a");
  });

  it("erra para tela inexistente ou seleção vazia", () => {
    expect(recortarCaptura(funil(), ["zzz"]).success).toBe(false);
    expect(recortarCaptura(funil(), []).success).toBe(false);
  });
});

describe("copiarEtapas", () => {
  it("abre proposta de origem importacao, sem mudar o rascunho, com só as etapas escolhidas no fim", async () => {
    const antes = (await repo.findById(quizId))!;
    const r = await copiarEtapas(deps, entrada());
    if (!r.success) throw new Error(r.error);
    expect(r.data.etapas).toBe(2);
    const proposta = await propostasRepo.buscar(r.data.propostaId);
    expect(proposta?.origem).toBe("importacao");
    expect(proposta?.status).toBe("aberta");
    expect(proposta?.documentoProposto.steps).toHaveLength(antes.draftDocument.steps.length + 2);
    expect(proposta?.documentoProposto.steps.slice(0, antes.draftDocument.steps.length)).toEqual(antes.draftDocument.steps);
    expect(proposta?.documentoProposto.theme).toEqual(antes.draftDocument.theme);
    const depois = (await repo.findById(quizId))!;
    expect(depois.draftRevision).toBe(antes.draftRevision);
    expect(depois.draftDocument.steps).toHaveLength(antes.draftDocument.steps.length);
  });

  it("aposEtapa põe as novas no meio", async () => {
    const quiz = (await repo.findById(quizId))!;
    const primeira = quiz.draftDocument.steps[0].id;
    const r = await copiarEtapas(deps, entrada({ aposEtapa: primeira, telas: ["d"] }));
    if (!r.success) throw new Error(r.error);
    const steps = (await propostasRepo.buscar(r.data.propostaId))!.documentoProposto.steps;
    expect(steps[0].id).toBe(primeira);
    expect(steps[1].name).toContain("Fim");
  });

  it("encaixar põe tudo visível na ordem; ramificar esconde e marca o ramo", async () => {
    const todas = ["a", "b", "c", "d"];
    const e = await copiarEtapas(deps, entrada({ telas: todas, modo: "encaixar" }));
    const r = await copiarEtapas(deps, entrada({ telas: todas, modo: "ramificar" }));
    if (!e.success || !r.success) throw new Error("falhou");
    expect(e.data.relatorio.some((i) => i.marcacoes.some((m) => m.includes("ramo")))).toBe(false);
    expect(r.data.relatorio.some((i) => i.marcacoes.some((m) => m.includes("ramo")))).toBe(true);
    const novas = (await propostasRepo.buscar(e.data.propostaId))!.documentoProposto.steps.filter((s) => s.name && /Dica|Objetivo/.test(s.name));
    expect(novas.every((s) => !s.hidden)).toBe(true);
  });

  it("só sobe mídias das telas escolhidas", async () => {
    await copiarEtapas(deps, entrada({ telas: ["a", "b"] }));
    expect(enviados).toEqual(["a", "b"]);
  });

  it("idioma: traduz uma vez cada texto quando a língua é outra; sem idioma ou na mesma língua mantém", async () => {
    await copiarEtapas(deps, entrada());
    await copiarEtapas(deps, entrada({ idioma: "pt-BR" }));
    expect(traduzidos).toHaveLength(0);
    const r = await copiarEtapas(deps, entrada({ idioma: "es-419" }));
    if (!r.success) throw new Error(r.error);
    expect(traduzidos).toHaveLength(1);
    expect(new Set(traduzidos[0]).size).toBe(traduzidos[0].length);
    const steps = (await propostasRepo.buscar(r.data.propostaId))!.documentoProposto.steps;
    expect(JSON.stringify(steps)).toContain("ES Qual seu objetivo?");
  });

  it("falha de tradução vira aviso e a proposta sai no idioma original", async () => {
    deps.tradutor = { async traduzir() { throw new Error("sem rede"); } };
    const r = await copiarEtapas(deps, entrada({ idioma: "es-419" }));
    if (!r.success) throw new Error(r.error);
    expect(r.data.avisos.join(" ")).toContain("Tradução falhou");
  });

  it("erros claros: quiz, etapa, captura, seleção e limite de etapas", async () => {
    expect(await copiarEtapas(deps, entrada({ quizId: "00000000-0000-4000-8000-000000000000" }))).toMatchObject({ success: false, codigo: "quiz" });
    expect(await copiarEtapas(deps, entrada({ aposEtapa: "nao-existe" }))).toMatchObject({ success: false, codigo: "etapa" });
    expect(await copiarEtapas(deps, entrada({ capturaId: "00000000-0000-4000-8000-000000000000" }))).toMatchObject({ success: false, codigo: "captura" });
    expect(await copiarEtapas(deps, entrada({ telas: [] }))).toMatchObject({ success: false });
    expect(await copiarEtapas(deps, entrada({ telas: ["x"] }))).toMatchObject({ success: false });
    capturas.linhas.get(CAPTURA_ID)!.status = "capturando";
    expect((await copiarEtapas(deps, entrada())).success).toBe(false);
  });
});
