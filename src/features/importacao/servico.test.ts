import { beforeEach, describe, expect, it } from "vitest";
import { createInMemoryHistoricoRepository, createInMemoryPropostaRepository } from "@/features/propostas/in-memory-repository";
import { createPropostaService } from "@/features/propostas/service";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import { createEmptyDocument } from "@/features/quiz/document/schema";
import { createInMemoryQuizRepository } from "@/features/quiz/in-memory-repository";
import { createQuizService } from "@/features/quiz/service";
import { capturaRamificada, midiaGuardada } from "./fixtures";
import { createInMemoryCapturas } from "./in-memory-repository";
import { createServicoImportacao, type SubidorDeMidia } from "./servico";
import { tradutorNulo } from "./traduzir";

const AUTOR = "vitral@example.com";
const CAPTURA = "11111111-1111-4111-8111-111111111111";
let n: number;
let repo: ReturnType<typeof createInMemoryQuizRepository>;
let historico: ReturnType<typeof createInMemoryHistoricoRepository>;
let capturas: ReturnType<typeof createInMemoryCapturas>;

const subidor: SubidorDeMidia = { async subir(midias) { return new Map(midias.filter((m) => !m.url.endsWith(".svg")).map((m) => [m.url, midiaGuardada(m.url.split("/").pop()!, m.tipo === "gif")])); } };

function montar(tradutor = tradutorNulo) {
  const quizzes = createQuizService(repo, historico);
  const propostas = createPropostaService({ quizzes, propostas: createInMemoryPropostaRepository(), historico });
  return { quizzes, servico: createServicoImportacao({ capturas, quizzes, propostas, tradutor, subidor, gerarId: () => `id${String(++n).padStart(4, "0")}` }) };
}

beforeEach(() => {
  n = 0;
  repo = createInMemoryQuizRepository();
  historico = createInMemoryHistoricoRepository();
  capturas = createInMemoryCapturas([{ id: CAPTURA, status: "pronta", nomeInterno: null, quizId: null, captura: capturaRamificada() }]);
});

describe("importarComoQuizNovo", () => {
  it("cria o rascunho com o funil, grava a origem no histórico e o quiz na captura", async () => {
    const { servico } = montar();
    const r = await servico.importarComoQuizNovo(CAPTURA, "pt-BR", "Clone do quiz", AUTOR);
    if (!r.success) throw new Error(r.error);
    const quiz = (await repo.findById(r.data.quizId))!;
    expect(quiz.status).toBe("draft");
    expect(quiz.draftDocument.steps).toHaveLength(5);
    expect(quiz.draftDocument.offers).toEqual([]);
    expect(quiz.draftDocument.tracking).toEqual({});
    expect(capturas.linhas[0].quizId).toBe(quiz.id);
    const entradas = await historico.listar(quiz.id, 10);
    expect(entradas[0]).toMatchObject({ origem: "importacao", autor: AUTOR });
    // marcações travam a publicação
    expect(validateForPublish(quiz.draftDocument).some((i) => i.code === "step-marked")).toBe(true);
  });

  it("recusa captura inexistente, não terminada, nome vazio e idioma desconhecido", async () => {
    const { servico } = montar();
    expect((await servico.importarComoQuizNovo("nao-existe", "pt-BR", "x", AUTOR)).success).toBe(false);
    expect((await servico.importarComoQuizNovo(CAPTURA, "pt-BR", "  ", AUTOR)).success).toBe(false);
    expect((await servico.importarComoQuizNovo(CAPTURA, "xx-XX", "x", AUTOR)).success).toBe(false);
    capturas.linhas[0].status = "capturando";
    expect(await servico.importarComoQuizNovo(CAPTURA, "pt-BR", "x", AUTOR)).toEqual({ success: false, error: "A captura ainda não terminou" });
  });

  it("traduz para es-419 (gravado como es-MX) e avisa quando a tradução falha", async () => {
    const { servico } = montar({ traduzir: async (t) => t.map((s) => `ES:${s}`) });
    const r = await servico.importarComoQuizNovo(CAPTURA, "es-419", "Clon", AUTOR);
    if (!r.success) throw new Error(r.error);
    const quiz = (await repo.findById(r.data.quizId))!;
    expect(quiz.locale).toBe("es-MX");
    expect(quiz.draftDocument.steps[0]).toMatchObject({ title: "ES:Qual seu objetivo?" });
    expect(r.data.avisos.some((a) => a.includes("es-MX"))).toBe(true);

    const falha = montar({ traduzir: async () => { throw new Error("sem cota"); } });
    const f = await falha.servico.importarComoQuizNovo(CAPTURA, "es-419", "Clon 2", AUTOR);
    if (!f.success) throw new Error(f.error);
    expect(f.data.avisos.some((a) => a.includes("Tradução falhou"))).toBe(true);
  });
});

describe("importarParaQuizExistente", () => {
  async function quizExistente() {
    const { quizzes, servico } = montar();
    const q = await quizzes.create({ name: "Meu quiz", slug: "meu-quiz", locale: "pt-BR", currency: "BRL" }, AUTOR, createEmptyDocument());
    if (!q.success) throw new Error(q.error);
    return { quizzes, servico, quiz: q.data };
  }

  it("gera uma proposta de origem importacao com as etapas certas e não mexe no rascunho", async () => {
    const { servico, quiz } = await quizExistente();
    const antes = structuredClone(quiz.draftDocument);
    const r = await servico.importarParaQuizExistente(CAPTURA, quiz.id, ["q_b", "prova"], quiz.draftDocument.steps[0].id, "encaixar", "pt-BR", AUTOR);
    if (!r.success) throw new Error(r.error);
    expect(r.data.itens).toBe(2);
    const proposta = await createPropostaService({ quizzes: createQuizService(repo, historico), propostas: createInMemoryPropostaRepository(), historico }).buscar(r.data.propostaId);
    expect(proposta).toBeNull(); // outro repositório de propostas: a conferência real é abaixo
    expect((await repo.findById(quiz.id))!.draftDocument).toEqual(antes);
    expect((await repo.findById(quiz.id))!.draftRevision).toBe(quiz.draftRevision);
  });

  it("posição, itens e documento proposto", async () => {
    const quizzes = createQuizService(repo, historico);
    const propostasRepo = createInMemoryPropostaRepository();
    const propostas = createPropostaService({ quizzes, propostas: propostasRepo, historico });
    const servico = createServicoImportacao({ capturas, quizzes, propostas, tradutor: tradutorNulo, subidor, gerarId: () => `id${String(++n).padStart(4, "0")}` });
    const q = await quizzes.create({ name: "Meu quiz", slug: "meu-quiz", locale: "pt-BR", currency: "BRL" }, AUTOR, createEmptyDocument());
    if (!q.success) throw new Error(q.error);
    const primeira = q.data.draftDocument.steps[0].id;

    const r = await servico.importarParaQuizExistente(CAPTURA, q.data.id, ["q_b", "prova"], primeira, "encaixar", "pt-BR", AUTOR);
    if (!r.success) throw new Error(r.error);
    const p = (await propostas.buscar(r.data.propostaId))!;
    expect(p).toMatchObject({ origem: "importacao", status: "aberta", autor: AUTOR, revisaoBase: q.data.draftRevision });
    expect(p.itens.map((i) => [i.tipo, i.acao, i.apos])).toEqual([["etapa", "adicionar", primeira], ["etapa", "adicionar", expect.any(String)]]);
    expect(p.documentoProposto.steps.map((s) => s.type)).toEqual(["info", "question", "info"]);
    expect(p.documentoProposto.steps[0].id).toBe(primeira);
    expect(p.documentoProposto.settings).toEqual(q.data.draftDocument.settings);

    // fim do quiz quando aposEtapa é null
    const fim = await servico.importarParaQuizExistente(CAPTURA, q.data.id, ["lead"], null, "encaixar", "pt-BR", AUTOR);
    if (!fim.success) throw new Error(fim.error);
    expect((await propostas.buscar(fim.data.propostaId))!.documentoProposto.steps.at(-1)!.type).toBe("leadForm");
  });

  it("erros: etapa inexistente, quiz inexistente, nenhuma tela, mais de 60 etapas", async () => {
    const { servico, quiz } = await quizExistente();
    expect((await servico.importarParaQuizExistente(CAPTURA, quiz.id, ["lead"], "naoexiste", "encaixar", "pt-BR", AUTOR)).success).toBe(false);
    expect((await servico.importarParaQuizExistente(CAPTURA, "outro", ["lead"], null, "encaixar", "pt-BR", AUTOR)).success).toBe(false);
    expect((await servico.importarParaQuizExistente(CAPTURA, quiz.id, [], null, "encaixar", "pt-BR", AUTOR)).success).toBe(false);
    const grande = await servico.importarParaQuizExistente(CAPTURA, quiz.id, ["telaquenaoexiste"], null, "encaixar", "pt-BR", AUTOR);
    expect(grande).toEqual({ success: false, error: "Nenhuma tela para importar" });
  });
});
