import { beforeEach, describe, expect, it } from "vitest";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { parseDocument, type QuizDocument } from "@/features/quiz/document/schema";
import { createInMemoryQuizRepository } from "@/features/quiz/in-memory-repository";
import type { QuizRepository } from "@/features/quiz/repository";
import { createQuizService, SESSAO_EDICAO_MS, type QuizService } from "@/features/quiz/service";
import type { Step } from "@/features/steps/schema";
import { createInMemoryHistoricoRepository, createInMemoryPropostaRepository } from "./in-memory-repository";
import { createPropostaService, type PropostaService } from "./service";
import { deepEqual } from "./units";

const AUTOR = "vitral@example.com";
const MARCELO = "marcelo@example.com";

let clock: Date;
let repo: QuizRepository;
let historico: ReturnType<typeof createInMemoryHistoricoRepository>;
let quizzes: QuizService;
let propostas: PropostaService;
let quizId: string;

function baseDocument(): QuizDocument {
  const parsed = parseDocument(fullDocumentInput());
  if (!parsed.success) throw new Error(parsed.error);
  return parsed.data;
}

/** Documento depois de uma edição; o resultado passa pelo schema, como no MCP. */
function mudar(doc: QuizDocument, fn: (draft: QuizDocument) => void): QuizDocument {
  const draft = structuredClone(doc);
  fn(draft);
  const parsed = parseDocument(draft);
  if (!parsed.success) throw new Error(parsed.error);
  return parsed.data;
}

const step = (doc: QuizDocument, id: string) => doc.steps.find((s) => s.id === id) as Step & Record<string, unknown>;

async function draft() {
  return (await repo.findById(quizId))!;
}

async function propor(depois: QuizDocument, resumo = "Mudança de teste") {
  const quiz = await draft();
  const r = await propostas.criar({ quizId, revisaoBase: quiz.draftRevision, autor: AUTOR, origem: "mcp", resumo, antes: quiz.draftDocument, depois });
  if (!r.success) throw new Error(r.error);
  return r.data;
}

beforeEach(async () => {
  clock = new Date("2026-12-10T12:00:00Z");
  repo = createInMemoryQuizRepository();
  historico = createInMemoryHistoricoRepository();
  quizzes = createQuizService(repo, historico, () => clock);
  propostas = createPropostaService({ quizzes, propostas: createInMemoryPropostaRepository(() => clock.toISOString()), historico });
  quizId = (await repo.create({ name: "Quiz", slug: "quiz", locale: "pt-BR", currency: "BRL", draftDocument: baseDocument(), createdBy: AUTOR })).id;
});

describe("proposta gerada", () => {
  it("guarda antes e depois corretos por item e não mexe no rascunho", async () => {
    const quiz = await draft();
    const depois = mudar(quiz.draftDocument, (d) => {
      (step(d, "q_age") as { title: string }).title = "Quantos anos você tem?";
      d.steps = d.steps.filter((s) => s.id !== "proof_1");
      const info = step(d, "info_1");
      d.steps = [info, ...d.steps.filter((s) => s.id !== "info_1")]; // info_1 sobe para o começo
      d.theme = { ...d.theme, radius: 3 };
      d.settings = { ...d.settings, showProgress: false };
    });
    const proposta = await propor(depois);

    const byId = Object.fromEntries(proposta.itens.map((i) => [i.id, i]));
    expect(Object.keys(byId).sort()).toEqual(["etapa:proof_1", "etapa:q_age", "navegacao", "ordem:etapas", "tema"]);
    expect(byId["etapa:q_age"]).toMatchObject({ acao: "editar", campos: ["title"], status: "pendente", rotulo: "Quantos anos você tem?" });
    expect((byId["etapa:q_age"].antes as { title: string }).title).toBe("Qual a sua idade?");
    expect((byId["etapa:q_age"].depois as { title: string }).title).toBe("Quantos anos você tem?");
    expect(byId["etapa:proof_1"]).toMatchObject({ acao: "remover", depois: null });
    expect((byId["etapa:proof_1"].antes as { id: string }).id).toBe("proof_1");
    expect(byId["ordem:etapas"].depois).toEqual(["info_1", "q_age", "lead_1", "load_1", "result_1", "timer_1", "vsl_1"]);
    expect(byId["tema"]).toMatchObject({ acao: "editar", campos: ["radius"] });
    expect(byId["navegacao"]).toMatchObject({ antes: { showProgress: true }, depois: { showProgress: false } });

    expect(proposta).toMatchObject({ status: "aberta", revisaoBase: quiz.draftRevision, autor: AUTOR, origem: "mcp" });
    const after = await draft();
    expect(after.draftRevision).toBe(quiz.draftRevision);
    expect(deepEqual(after.draftDocument, quiz.draftDocument)).toBe(true);
  });

  it("etapa nova guarda a vizinha anterior; documento igual não vira proposta", async () => {
    const quiz = await draft();
    const nova = mudar(quiz.draftDocument, (d) => {
      const copy = { ...structuredClone(step(d, "info_1")), id: "info_novo", name: "Nova" } as Step;
      d.steps.splice(2, 0, copy);
    });
    const proposta = await propor(nova);
    expect(proposta.itens).toHaveLength(1);
    expect(proposta.itens[0]).toMatchObject({ id: "etapa:info_novo", acao: "adicionar", apos: "info_1", antes: null });

    const igual = await propostas.criar({ quizId, revisaoBase: quiz.draftRevision, autor: AUTOR, origem: "mcp", resumo: "x", antes: quiz.draftDocument, depois: quiz.draftDocument });
    expect(igual.success).toBe(false);
  });
});

describe("aceitar e recusar", () => {
  it("aceitar parcial aplica só os itens escolhidos e deixa o resto pendente", async () => {
    const quiz = await draft();
    const proposta = await propor(
      mudar(quiz.draftDocument, (d) => {
        (step(d, "q_age") as { title: string }).title = "Nova pergunta";
        d.theme = { ...d.theme, radius: 3 };
      }),
    );

    const r = await propostas.aceitar(proposta.id, ["etapa:q_age"], MARCELO);
    expect(r.success && r.data.aplicados).toEqual(["etapa:q_age"]);
    const aceita = await draft();
    expect((step(aceita.draftDocument, "q_age") as { title: string }).title).toBe("Nova pergunta");
    expect(aceita.draftDocument.theme.radius).toBe(quiz.draftDocument.theme.radius);
    expect(aceita.draftRevision).toBe(quiz.draftRevision + 1);

    const meio = (await propostas.buscar(proposta.id))!;
    expect(meio.status).toBe("aberta");
    expect(meio.itens.map((i) => [i.id, i.status])).toEqual([["etapa:q_age", "aceito"], ["tema", "pendente"]]);

    await propostas.recusar(proposta.id, ["tema"], MARCELO);
    const final = (await propostas.buscar(proposta.id))!;
    expect(final).toMatchObject({ status: "parcial", decididoPor: MARCELO });
    expect((await draft()).draftDocument.theme.radius).toBe(quiz.draftDocument.theme.radius);

    const entrada = historico.entries.at(-1)!;
    expect(entrada).toMatchObject({ origem: "proposta", autor: MARCELO, propostaId: proposta.id, revisaoAntes: quiz.draftRevision });
  });

  it("aceitar tudo vira aceita; recusar tudo não mexe no rascunho; decidida não decide de novo", async () => {
    const quiz = await draft();
    const a = await propor(mudar(quiz.draftDocument, (d) => void ((step(d, "q_age") as { title: string }).title = "A")));
    const b = await propor(mudar(quiz.draftDocument, (d) => void ((step(d, "q_age") as { title: string }).title = "B")));

    expect((await propostas.recusar(b.id, "todos", MARCELO)).success).toBe(true);
    expect((await propostas.buscar(b.id))!.status).toBe("recusada");
    expect((await draft()).draftRevision).toBe(quiz.draftRevision);

    expect((await propostas.aceitar(a.id, "todos", MARCELO)).success).toBe(true);
    expect((await propostas.buscar(a.id))!.status).toBe("aceita");
    expect((await propostas.aceitar(a.id, "todos", MARCELO)).success).toBe(false);
  });

  it("seleção que deixa o quiz inválido não aplica nada", async () => {
    const quiz = await draft();
    // Remove a oferta de que timer_1 e vsl_1 dependem, sem remover essas etapas junto.
    const semOferta = structuredClone(quiz.draftDocument);
    semOferta.offers = [];
    const proposto = await propostas.criar({ quizId, revisaoBase: quiz.draftRevision, autor: AUTOR, origem: "mcp", resumo: "x", antes: quiz.draftDocument, depois: semOferta });
    if (!proposto.success) throw new Error(proposto.error);
    const r = await propostas.aceitar(proposto.data.id, ["oferta:offer_main"], MARCELO);
    expect(r.success).toBe(false);
    expect((await draft()).draftRevision).toBe(quiz.draftRevision);
    expect((await propostas.buscar(proposto.data.id))!.status).toBe("aberta");
  });

  it("conflito de revisão: o que mudou no Studio vira obsoleto, o resto entra no rascunho atual", async () => {
    const quiz = await draft();
    const proposta = await propor(
      mudar(quiz.draftDocument, (d) => {
        (step(d, "q_age") as { title: string }).title = "Do MCP";
        (step(d, "info_1") as { title: string }).title = "Info do MCP";
      }),
    );

    // Studio mexe na mesma etapa e numa terceira depois da proposta.
    const studio = mudar(quiz.draftDocument, (d) => {
      (step(d, "q_age") as { title: string }).title = "Do Studio";
      (step(d, "result_1") as { name: string }).name = "Resultado novo";
    });
    expect((await quizzes.saveDraft(quizId, studio, quiz.draftRevision, { autor: MARCELO, origem: "editor" })).success).toBe(true);

    const r = await propostas.aceitar(proposta.id, "todos", MARCELO);
    expect(r.success && r.data.obsoletos.map((o) => o.id)).toEqual(["etapa:q_age"]);
    const atual = await draft();
    expect((step(atual.draftDocument, "q_age") as { title: string }).title).toBe("Do Studio");
    expect((step(atual.draftDocument, "info_1") as { title: string }).title).toBe("Info do MCP");
    expect((step(atual.draftDocument, "result_1") as { name: string }).name).toBe("Resultado novo");

    const final = (await propostas.buscar(proposta.id))!;
    expect(final.status).toBe("parcial");
    expect(final.itens.find((i) => i.id === "etapa:q_age")).toMatchObject({ status: "obsoleto", motivo: expect.stringContaining("Studio") });
  });

  it("tudo em conflito: proposta obsoleta e rascunho intacto; conflitos aparecem antes de aceitar", async () => {
    const quiz = await draft();
    const proposta = await propor(mudar(quiz.draftDocument, (d) => void ((step(d, "q_age") as { title: string }).title = "Do MCP")));
    const studio = mudar(quiz.draftDocument, (d) => void (d.steps = d.steps.filter((s) => s.id !== "q_age")));
    await quizzes.saveDraft(quizId, studio, quiz.draftRevision, { autor: MARCELO, origem: "editor" });
    const revisao = (await draft()).draftRevision;

    const conflitos = propostas.conflitos((await propostas.buscar(proposta.id))!, (await draft()).draftDocument);
    expect([...conflitos.keys()]).toEqual(["etapa:q_age"]);

    const r = await propostas.aceitar(proposta.id, "todos", MARCELO);
    expect(r.success).toBe(true);
    expect((await propostas.buscar(proposta.id))!.status).toBe("obsoleta");
    expect((await draft()).draftRevision).toBe(revisao);
  });
});

describe("desfazer", () => {
  it("volta ao documento anterior numa revisão nova e dá para refazer", async () => {
    const quiz = await draft();
    const original = quiz.draftDocument;
    const proposta = await propor(
      mudar(original, (d) => {
        (step(d, "q_age") as { title: string }).title = "Nova";
        d.steps = d.steps.filter((s) => s.id !== "proof_1");
      }),
    );
    await propostas.aceitar(proposta.id, "todos", MARCELO);
    const aceito = await draft();
    const entrada = historico.entries.at(-1)!;

    const r = await propostas.desfazer(entrada.id, MARCELO);
    expect(r.success).toBe(true);
    const voltou = await draft();
    expect(deepEqual(voltou.draftDocument, original)).toBe(true);
    expect(voltou.draftRevision).toBe(aceito.draftRevision + 1);
    const desfeita = historico.entries.at(-1)!;
    expect(desfeita).toMatchObject({ origem: "desfazer", desfazId: entrada.id, revisaoAntes: aceito.draftRevision });
    expect(historico.entries).toHaveLength(2); // nada é apagado

    // Desfazer o desfazer refaz.
    await propostas.desfazer(desfeita.id, MARCELO);
    expect(deepEqual((await draft()).draftDocument, aceito.draftDocument)).toBe(true);
  });

  it("só reverte o que ninguém mexeu depois", async () => {
    const quiz = await draft();
    const proposta = await propor(
      mudar(quiz.draftDocument, (d) => {
        (step(d, "q_age") as { title: string }).title = "A";
        (step(d, "info_1") as { title: string }).title = "B";
      }),
    );
    await propostas.aceitar(proposta.id, "todos", MARCELO);
    const entrada = historico.entries.at(-1)!;

    const depois = await draft();
    const studio = mudar(depois.draftDocument, (d) => void ((step(d, "q_age") as { title: string }).title = "A, do Studio"));
    await quizzes.saveDraft(quizId, studio, depois.draftRevision, { autor: MARCELO, origem: "editor" });

    const r = await propostas.desfazer(entrada.id, MARCELO);
    expect(r.success && r.data.ignorados.map((i) => i.alvo)).toEqual(["etapa:q_age"]);
    const atual = (await draft()).draftDocument;
    expect((step(atual, "q_age") as { title: string }).title).toBe("A, do Studio");
    expect((step(atual, "info_1") as { title: string }).title).toBe("Você não está sozinho");
  });
});

describe("histórico do salvar do editor", () => {
  const salvar = async (title: string, autor = AUTOR) => {
    const quiz = await draft();
    const doc = mudar(quiz.draftDocument, (d) => void ((step(d, "q_age") as { title: string }).title = title));
    const r = await quizzes.saveDraft(quizId, doc, quiz.draftRevision, { autor, origem: "editor" });
    if (!r.success) throw new Error(r.error);
    return r.data;
  };

  it("registra a entrada com documento antes e depois e agrupa a sessão de edição", async () => {
    const inicial = await draft();
    await salvar("Quantos");
    expect(historico.entries).toHaveLength(1);
    expect(historico.entries[0]).toMatchObject({ origem: "editor", autor: AUTOR, revisaoAntes: inicial.draftRevision, revisaoDepois: inicial.draftRevision + 1, resumo: "1 etapa editada" });
    expect((step(historico.entries[0].documentoAntes, "q_age") as { title: string }).title).toBe("Qual a sua idade?");

    clock = new Date(clock.getTime() + 60_000);
    await salvar("Quantos anos");
    expect(historico.entries).toHaveLength(1); // mesma sessão
    expect(historico.entries[0].revisaoDepois).toBe(inicial.draftRevision + 2);
    expect((step(historico.entries[0].documentoAntes, "q_age") as { title: string }).title).toBe("Qual a sua idade?");
    expect((step(historico.entries[0].documentoDepois, "q_age") as { title: string }).title).toBe("Quantos anos");

    // Sessão fecha depois de 10 min sem salvar, e outra pessoa abre a sua.
    clock = new Date(clock.getTime() + SESSAO_EDICAO_MS + 1);
    await salvar("Quantos anos tem");
    expect(historico.entries).toHaveLength(2);
    await salvar("Quantos anos tem você", MARCELO);
    expect(historico.entries).toHaveLength(3);
  });

  it("outra origem no meio fecha a sessão; salvar o mesmo documento não cria entrada", async () => {
    await salvar("A");
    const quiz = await draft();
    const proposta = await propor(mudar(quiz.draftDocument, (d) => void ((step(d, "info_1") as { title: string }).title = "Info")));
    await propostas.aceitar(proposta.id, "todos", MARCELO);
    await salvar("B");
    expect(historico.entries.map((e) => e.origem)).toEqual(["editor", "proposta", "editor"]);

    const atual = await draft();
    await quizzes.saveDraft(quizId, atual.draftDocument, atual.draftRevision, { autor: AUTOR, origem: "editor" });
    expect(historico.entries).toHaveLength(3);
    expect((await draft()).draftRevision).toBe(atual.draftRevision + 1);
  });

  it("sem meta (ou sem repositório de histórico) nada é registrado", async () => {
    const quiz = await draft();
    await quizzes.saveDraft(quizId, quiz.draftDocument, quiz.draftRevision);
    expect(historico.entries).toHaveLength(0);
  });
});
