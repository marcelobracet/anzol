import { beforeEach, describe, expect, it } from "vitest";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { parseDocument, type QuizDocument } from "@/features/quiz/document/schema";
import { createInMemoryQuizRepository } from "@/features/quiz/in-memory-repository";
import type { QuizRepository } from "@/features/quiz/repository";
import { createQuizService } from "@/features/quiz/service";
import { createMcpHandler } from "./handler";
import { createInMemoryMcpStore } from "./in-memory-repository";
import type { ReadDeps } from "./read-tools";
import type { Scope } from "./repository";
import { createTokenService } from "./token-service";
import { CHECKOUT_PENDENTE } from "./write-tools";

const OWNER = "vitral@example.com";
const NOW = new Date("2026-12-10T12:00:00Z");

let store: ReturnType<typeof createInMemoryMcpStore>;
let repo: QuizRepository;
let handle: (r: Request) => Promise<Response>;

function fullDocument(): QuizDocument {
  const parsed = parseDocument({ ...fullDocumentInput(), tracking: { metaPixelId: "123456789" } });
  if (!parsed.success) throw new Error(parsed.error);
  return parsed.data;
}

beforeEach(() => {
  store = createInMemoryMcpStore();
  repo = createInMemoryQuizRepository();
  const quizzes = createQuizService(repo);
  handle = createMcpHandler({
    tokens: createTokenService(store.tokens, store.audit),
    audit: store.audit,
    read: { now: () => NOW } as unknown as ReadDeps,
    write: {
      quizzes,
      templateDocument: async (id) => (id === "tpl" ? fullDocument() : null),
      flags: store.quizFlags,
      now: () => NOW,
    },
    allowedOrigins: [],
  });
});

async function token(scope: Scope = "leitura+escrita") {
  const r = await createTokenService(store.tokens, store.audit).create({ ownerEmail: OWNER, name: "t", scope });
  if (!r.ok) throw new Error(r.error);
  return r.token;
}

async function call(tool: string, args: object, auth: string) {
  const res = await handle(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18", Authorization: `Bearer ${auth}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
    }),
  );
  expect(res.status).toBe(200);
  return JSON.parse((await res.json()).result.content[0].text);
}

async function novo(t: string) {
  const r = await call("criar_quiz", { nome: "Quiz Ñandú de Teste", origem: { tipo: "vazio" } }, t);
  expect(r.ok).toBe(true);
  return r as { quizId: string; revisao: number };
}

describe("criar_quiz", () => {
  it("nasce rascunho do dono do token, slug do servidor, es-419 gravado como es-MX", async () => {
    const t = await token();
    const r = await novo(t);
    const quiz = (await repo.findById(r.quizId))!;
    expect(quiz.status).toBe("draft");
    expect(quiz.createdBy).toBe(OWNER);
    expect(quiz.slug).toMatch(/^quiz-nandu-de-teste-[a-z0-9]{6}$/);
    expect(quiz.locale).toBe("es-MX");
    expect(quiz.currency).toBe("MXN");
    expect(r.revisao).toBe(quiz.draftRevision);
    expect(await store.quizFlags.directEditable(r.quizId)).toBe(true);
  });

  it("de documento ou template: tracking descartado e ofertas sem link de checkout", async () => {
    const t = await token();
    for (const origem of [{ tipo: "documento", documento: fullDocument() }, { tipo: "template", templateId: "tpl" }]) {
      const r = await call("criar_quiz", { nome: "Clone", origem, idioma: "pt-BR" }, t);
      expect(r.ok).toBe(true);
      const doc = (await repo.findById(r.quizId))!.draftDocument;
      expect(doc.tracking).toEqual({});
      expect(doc.offers.length).toBeGreaterThan(0);
      for (const o of doc.offers) {
        expect(o.fullPriceUrl).toBe(CHECKOUT_PENDENTE);
        expect(o.promo).toBeUndefined();
      }
      expect(r.avisos.join(" ")).toContain("checkout");
    }
  });

  it("documento inválido volta com caminho", async () => {
    const r = await call("criar_quiz", { nome: "X", origem: { tipo: "documento", documento: { ...fullDocument(), steps: [] } } }, await token());
    expect(r.codigo).toBe("documento_invalido");
    expect(r.detalhes[0].caminho).toBe("steps");
  });

  it("token só de leitura: sem_permissao e negado no registro", async () => {
    const r = await call("criar_quiz", { nome: "X", origem: { tipo: "vazio" } }, await token("leitura+leads"));
    expect(r.codigo).toBe("sem_permissao");
    expect(store.audit.entries.at(-1)).toMatchObject({ tool: "criar_quiz", outcome: "negado", errorCode: "sem_permissao" });
  });
});

describe("edição direta", () => {
  it("adicionar, editar, mover, duplicar, ocultar, remover: revisão sobe e o registro guarda antes/depois", async () => {
    const t = await token();
    const created = await novo(t);
    const quizId = created.quizId;
    let revisao = created.revisao;
    const first = (await repo.findById(quizId))!.draftDocument.steps[0].id;

    const add = await call("adicionar_etapa", { quizId, revisao, tipo: "question" }, t);
    expect(add.ok).toBe(true);
    expect(add.revisao).toBe(revisao + 1);
    expect(store.audit.entries.at(-1)).toMatchObject({ tool: "adicionar_etapa", outcome: "ok", revisionBefore: revisao, revisionAfter: revisao + 1, quizId });
    revisao = add.revisao;

    const step = (await repo.findById(quizId))!.draftDocument.steps.find((s) => s.id === add.stepId)!;
    const edited = await call("editar_etapa", { quizId, revisao, etapa: { ...step, title: "Qual é o seu objetivo?" } }, t);
    expect(edited.ok).toBe(true);
    revisao = edited.revisao;

    const moved = await call("mover_etapa", { quizId, revisao, stepId: add.stepId, para_antes_de: first }, t);
    revisao = moved.revisao;
    expect((await repo.findById(quizId))!.draftDocument.steps.map((s) => s.id)).toEqual([add.stepId, first]);

    const dup = await call("duplicar_etapa", { quizId, revisao, stepId: add.stepId }, t);
    revisao = dup.revisao;
    const hide1 = await call("ocultar_etapa", { quizId, revisao, stepId: dup.stepId, oculta: true }, t);
    const hide2 = await call("ocultar_etapa", { quizId, revisao: hide1.revisao, stepId: dup.stepId, oculta: true }, t);
    expect((await repo.findById(quizId))!.draftDocument.steps[1].hidden).toBe(true);
    const removed = await call("remover_etapa", { quizId, revisao: hide2.revisao, stepId: dup.stepId }, t);
    expect(removed.ok).toBe(true);
    const doc = (await repo.findById(quizId))!.draftDocument;
    expect(doc.steps).toHaveLength(2);
    expect(doc.steps[0]).toMatchObject({ type: "question", title: "Qual é o seu objetivo?" });
  });

  it("revisão velha: conflito_de_revisao com a atual, registrado como conflito", async () => {
    const t = await token();
    const { quizId, revisao } = await novo(t);
    await call("adicionar_etapa", { quizId, revisao, tipo: "info" }, t);
    const r = await call("adicionar_etapa", { quizId, revisao, tipo: "info" }, t);
    expect(r.codigo).toBe("conflito_de_revisao");
    expect(r.detalhes.revisao_atual).toBe(revisao + 1);
    expect(store.audit.entries.at(-1)).toMatchObject({ outcome: "conflito", revisionBefore: revisao, revisionAfter: null });
  });

  it("etapa inválida: documento_invalido com caminho, nada gravado", async () => {
    const t = await token();
    const { quizId, revisao } = await novo(t);
    const step = (await repo.findById(quizId))!.draftDocument.steps[0];
    const r = await call("editar_etapa", { quizId, revisao, etapa: { ...step, title: "" } }, t);
    expect(r.codigo).toBe("documento_invalido");
    expect(r.detalhes[0].caminho).toMatch(/^steps\.0\./);
    expect((await repo.findById(quizId))!.draftRevision).toBe(revisao);
  });

  it("quiz aberto no Studio ou que não veio do MCP: nao_suportado indicando propor_mudancas", async () => {
    const t = await token();
    const { quizId, revisao } = await novo(t);
    await store.quizFlags.markOpenedInStudio(quizId, NOW.toISOString());
    const r = await call("ocultar_etapa", { quizId, revisao, stepId: "x", oculta: true }, t);
    expect(r).toMatchObject({ codigo: "nao_suportado", detalhes: { usar: "propor_mudancas" } });

    const legado = await repo.create({ name: "Antigo", slug: "antigo", locale: "pt-BR", currency: "BRL", draftDocument: fullDocument(), createdBy: OWNER });
    const r2 = await call("editar_tema", { quizId: legado.id, revisao: legado.draftRevision, tema: legado.draftDocument.theme }, t);
    expect(r2.codigo).toBe("nao_suportado");
  });

  it("tema, navegação e oferta (sem link de checkout pelo MCP)", async () => {
    const t = await token();
    const created = await novo(t);
    const quizId = created.quizId;
    let revisao = created.revisao;
    const theme = (await repo.findById(quizId))!.draftDocument.theme;
    revisao = (await call("editar_tema", { quizId, revisao, tema: { ...theme, radius: 4 } }, t)).revisao;
    revisao = (await call("editar_navegacao", { quizId, revisao, navegacao: { showProgress: false, allowBack: true, mode: "quiz" } }, t)).revisao;
    const offer = await call("salvar_oferta", { quizId, revisao, oferta: { provider: "hotmart", productId: "P1", fullPriceUrl: "https://pay.example.com" } }, t);
    expect(offer.ok).toBe(true);
    const doc = (await repo.findById(quizId))!.draftDocument;
    expect(doc.theme.radius).toBe(4);
    expect(doc.settings.showProgress).toBe(false);
    expect(doc.offers).toEqual([{ id: offer.ofertaId, provider: "hotmart", productId: "P1", fullPriceUrl: CHECKOUT_PENDENTE }]);
  });

  it("20 escritas por minuto por token", async () => {
    const t = await token();
    for (let i = 0; i < 20; i++) await call("criar_quiz", { nome: `Q${i}`, origem: { tipo: "vazio" } }, t);
    const r = await call("criar_quiz", { nome: "Q21", origem: { tipo: "vazio" } }, t);
    expect(r.codigo).toBe("limite");
    expect(r.detalhes.tentar_em_segundos).toBeGreaterThan(0);
  });
});
