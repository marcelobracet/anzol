import { beforeEach, describe, expect, it } from "vitest";
import { createInMemoryCapturaRepository } from "@/features/importacao/capturas";
import { captura, tela } from "@/features/importacao/fixtures";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { parseDocument, type QuizDocument } from "@/features/quiz/document/schema";
import { createInMemoryHistoricoRepository, createInMemoryPropostaRepository } from "@/features/propostas/in-memory-repository";
import { createPropostaService } from "@/features/propostas/service";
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
let historico: ReturnType<typeof createInMemoryHistoricoRepository>;
let propostasRepo: ReturnType<typeof createInMemoryPropostaRepository>;
let capturas: ReturnType<typeof createInMemoryCapturaRepository>;
let pastasEnviadas: string[];

const CAPTURA_ID = "0b6f7e0e-6a43-4d6e-9d1c-3f0f3a2b9c11";
const funilCapturado = () =>
  captura(
    [
      tela("q", {
        titulo: "Qual seu objetivo?",
        textos: ["Qual seu objetivo?"],
        clicaveis: [
          { rotulo: "Emagrecer", tag: "button", destino: "interno" },
          { rotulo: "Ganhar massa", tag: "button", destino: "interno" },
        ],
      }),
      tela("r", { titulo: "Seu plano está pronto", textos: ["Seu plano está pronto"] }),
    ],
    [["q", "r", "Emagrecer", "opcao"], ["q", "r", "Ganhar massa", "opcao"]],
  );

function fullDocument(): QuizDocument {
  const parsed = parseDocument({ ...fullDocumentInput(), tracking: { metaPixelId: "123456789" } });
  if (!parsed.success) throw new Error(parsed.error);
  return parsed.data;
}

beforeEach(() => {
  store = createInMemoryMcpStore();
  repo = createInMemoryQuizRepository();
  historico = createInMemoryHistoricoRepository();
  propostasRepo = createInMemoryPropostaRepository();
  const quizzes = createQuizService(repo, historico);
  const propostas = createPropostaService({ quizzes, propostas: propostasRepo, historico });
  capturas = createInMemoryCapturaRepository([{ id: CAPTURA_ID, status: "pronta", resultado: funilCapturado(), quizId: null }]);
  pastasEnviadas = [];
  handle = createMcpHandler({
    tokens: createTokenService(store.tokens, store.audit),
    audit: store.audit,
    read: { now: () => NOW, quizzes, propostas } as unknown as ReadDeps,
    write: {
      quizzes,
      templateDocument: async (id) => (id === "tpl" ? fullDocument() : null),
      flags: store.quizFlags,
      propostas,
      capturas,
      tradutor: { async traduzir(textos) { return textos.map((t) => `ES ${t}`); } },
      subirMidias: async (_c, id) => {
        pastasEnviadas.push(id);
        return { midias: new Map(), avisos: [] };
      },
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

  it("de captura: monta o rascunho, sobe as mídias e liga a captura ao quiz", async () => {
    const r = await call("criar_quiz", { nome: "Cópia", origem: { tipo: "vazio" }, idioma: "pt-BR", referencia: CAPTURA_ID }, await token());
    expect(r.ok).toBe(true);
    const doc = (await repo.findById(r.quizId))!.draftDocument;
    expect(doc.steps.length).toBe(r.importacao.etapas);
    // Tudo nasce em blocos: a pergunta da captura vira etapa de blocos com o bloco Opções.
    const first = doc.steps[0];
    expect(first.type === "blocks" && first.blocks.some((b) => b.type === "options")).toBe(true);
    expect(r.importacao.origem).toBe("captura");
    expect(pastasEnviadas).toEqual([CAPTURA_ID]);
    expect(capturas.linhas.get(CAPTURA_ID)?.quizId).toBe(r.quizId);
  });

  it("de captura com idioma de outra língua: traduz o texto; sem idioma, mantém", async () => {
    const t = await token();
    const es = await call("criar_quiz", { nome: "Es", origem: { tipo: "vazio" }, idioma: "es-419", referencia: CAPTURA_ID }, t);
    expect(JSON.stringify((await repo.findById(es.quizId))!.draftDocument.steps)).toContain("ES Qual seu objetivo?");
    const sem = await call("criar_quiz", { nome: "Sem", origem: { tipo: "vazio" }, referencia: CAPTURA_ID }, t);
    expect(JSON.stringify((await repo.findById(sem.quizId))!.draftDocument.steps)).not.toContain("ES ");
  });

  it("captura com template: só liga, com aviso", async () => {
    const r = await call("criar_quiz", { nome: "X", origem: { tipo: "template", templateId: "tpl" }, referencia: CAPTURA_ID }, await token());
    expect(r.importacao).toBeUndefined();
    expect(pastasEnviadas).toEqual([]);
    expect(r.avisos.join(" ")).toContain("só foi ligada");
    expect(capturas.linhas.get(CAPTURA_ID)?.quizId).toBe(r.quizId);
  });

  it("captura que não serve: não encontrada, não terminou ou sem resultado no banco", async () => {
    const t = await token();
    const criar = (referencia: string) => call("criar_quiz", { nome: "X", origem: { tipo: "vazio" }, referencia }, t);
    expect((await criar("7c1f0d2a-1b2c-4d3e-8f90-123456789abc")).codigo).toBe("nao_encontrado");
    capturas.linhas.get(CAPTURA_ID)!.status = "capturando";
    expect((await criar(CAPTURA_ID)).mensagem).toContain("não terminou");
    Object.assign(capturas.linhas.get(CAPTURA_ID)!, { status: "pronta", resultado: null });
    expect((await criar(CAPTURA_ID)).mensagem).toContain("worker antigo");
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

    // Tudo em blocos: a Pergunta nasce como etapa de blocos (Título + Opções).
    const step = (await repo.findById(quizId))!.draftDocument.steps.find((s) => s.id === add.stepId)!;
    if (step.type !== "blocks") throw new Error("esperava etapa de blocos");
    const blocks = step.blocks.map((b) => (b.type === "title" ? { ...b, text: "Qual é o seu objetivo?" } : b));
    const edited = await call("editar_etapa", { quizId, revisao, etapa: { ...step, blocks } }, t);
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
    expect(doc.steps[0]).toMatchObject({ type: "blocks", blocks: expect.arrayContaining([expect.objectContaining({ type: "title", text: "Qual é o seu objetivo?" }), expect.objectContaining({ type: "options" })]) });
    // Quiz novo do MCP segue editável direto: sem proposta, e o histórico guarda cada escrita com origem mcp.
    expect(await propostasRepo.listar(quizId)).toEqual([]);
    expect(historico.entries.length).toBeGreaterThan(0);
    expect(historico.entries.every((e) => e.origem === "mcp" && e.autor === OWNER)).toBe(true);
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

  it("editar_etapa sem a marca de revisão mantém a que a equipe pôs", async () => {
    const t = await token();
    const created = await novo(t);
    const quizId = created.quizId;
    let revisao = created.revisao;
    const step = (await repo.findById(quizId))!.draftDocument.steps[0];
    revisao = (await call("editar_etapa", { quizId, revisao, etapa: { ...step, review: { state: "attention", note: "trocar a foto" } } }, t)).revisao;
    await call("editar_etapa", { quizId, revisao, etapa: { ...step, name: "Novo nome" } }, t);
    const after = (await repo.findById(quizId))!.draftDocument.steps[0];
    expect(after.name).toBe("Novo nome");
    expect(after.review).toEqual({ state: "attention", note: "trocar a foto" });
  });

  it("editar_tema sem blockStyles mantém o estilo por tipo; {} apaga", async () => {
    const t = await token();
    const created = await novo(t);
    const quizId = created.quizId;
    let revisao = created.revisao;
    const theme = (await repo.findById(quizId))!.draftDocument.theme;
    revisao = (await call("editar_tema", { quizId, revisao, tema: { ...theme, blockStyles: { button: { background: "#00AA00" } } } }, t)).revisao;
    revisao = (await call("editar_tema", { quizId, revisao, tema: { ...theme, radius: 3 } }, t)).revisao;
    expect((await repo.findById(quizId))!.draftDocument.theme.blockStyles).toEqual({ button: { background: "#00AA00" } });
    await call("editar_tema", { quizId, revisao, tema: { ...theme, blockStyles: {} } }, t);
    expect((await repo.findById(quizId))!.draftDocument.theme.blockStyles).toBeUndefined();
  });

  it("editar_navegacao só com as três chaves mantém topo e preload; null apaga", async () => {
    const t = await token();
    const created = await novo(t);
    const quizId = created.quizId;
    let revisao = created.revisao;
    const top = [{ type: "back", center: "auto" }];
    const preload = { enabled: true, animation: "pulse" };
    revisao = (await call("editar_navegacao", { quizId, revisao, navegacao: { showProgress: true, allowBack: true, mode: "quiz", top, preload } }, t)).revisao;
    revisao = (await call("editar_navegacao", { quizId, revisao, navegacao: { showProgress: false, allowBack: true, mode: "quiz" } }, t)).revisao;
    let settings = (await repo.findById(quizId))!.draftDocument.settings;
    expect(settings).toMatchObject({ showProgress: false, top, preload });
    await call("editar_navegacao", { quizId, revisao, navegacao: { showProgress: false, allowBack: true, mode: "quiz", top: null } }, t);
    settings = (await repo.findById(quizId))!.draftDocument.settings;
    expect(settings.top).toBeUndefined();
    expect(settings.preload).toEqual(preload);
  });

  it("20 escritas por minuto por token", async () => {
    const t = await token();
    for (let i = 0; i < 20; i++) await call("criar_quiz", { nome: `Q${i}`, origem: { tipo: "vazio" } }, t);
    const r = await call("criar_quiz", { nome: "Q21", origem: { tipo: "vazio" } }, t);
    expect(r.codigo).toBe("limite");
    expect(r.detalhes.tentar_em_segundos).toBeGreaterThan(0);
  });
});

describe("quiz que não é novo do MCP: a escrita vira proposta", () => {
  async function legado() {
    return repo.create({ name: "Antigo", slug: "antigo", locale: "pt-BR", currency: "BRL", draftDocument: fullDocument(), createdBy: OWNER });
  }

  it("devolve proposta_id e itens com antes/depois, sem mexer no rascunho", async () => {
    const t = await token();
    const quiz = await legado();
    const etapa = quiz.draftDocument.steps.find((s) => s.id === "q_age")!;
    const r = await call("editar_etapa", { quizId: quiz.id, revisao: quiz.draftRevision, etapa: { ...etapa, title: "Quantos anos você tem?" } }, t);
    expect(r.ok).toBe(true);
    expect(r.itens).toEqual([{ id: "etapa:q_age", tipo: "etapa", alvo: "q_age", acao: "editar", rotulo: "Quantos anos você tem?" }]);
    expect(r.revisao).toBeUndefined();

    const atual = (await repo.findById(quiz.id))!;
    expect(atual.draftRevision).toBe(quiz.draftRevision);
    expect(atual.draftDocument.steps.find((s) => s.id === "q_age")).toMatchObject({ title: "Qual a sua idade?" });
    expect(store.audit.entries.at(-1)).toMatchObject({ tool: "editar_etapa", outcome: "ok", revisionBefore: quiz.draftRevision, revisionAfter: null });

    const ver = await call("ver_proposta", { propostaId: r.proposta_id }, t);
    expect(ver).toMatchObject({ ok: true, status: "aberta", quem: OWNER, origem: "mcp", conflita_com_rascunho: false, revisao_base: quiz.draftRevision });
    expect(ver.itens[0]).toMatchObject({ id: "etapa:q_age", status: "pendente", campos: ["title"] });
    expect(ver.itens[0].antes.title).toBe("Qual a sua idade?");
    expect(ver.itens[0].depois.title).toBe("Quantos anos você tem?");

    const lista = await call("listar_propostas", { quizId: quiz.id, status: "aberta" }, t);
    expect(lista.propostas).toMatchObject([{ proposta_id: r.proposta_id, itens: 1, pendentes: 1 }]);
  });

  it("quiz criado pelo MCP mas já aberto no Studio também só propõe", async () => {
    const t = await token();
    const { quizId, revisao } = await novo(t);
    await store.quizFlags.markOpenedInStudio(quizId, NOW.toISOString());
    const r = await call("adicionar_etapa", { quizId, revisao, tipo: "info" }, t);
    expect(r.ok).toBe(true);
    expect(r.proposta_id).toBeTruthy();
    expect(r.stepId).toBeTruthy();
    expect((await repo.findById(quizId))!.draftRevision).toBe(revisao);
    expect(r.itens[0]).toMatchObject({ acao: "adicionar", alvo: r.stepId });
  });

  it("proposta_id acrescenta à proposta aberta; revisão velha e proposta de outro quiz falham", async () => {
    const t = await token();
    const quiz = await legado();
    const revisao = quiz.draftRevision;
    const a = await call("ocultar_etapa", { quizId: quiz.id, revisao, stepId: "info_1", oculta: true }, t);
    const b = await call("editar_navegacao", { quizId: quiz.id, revisao, proposta_id: a.proposta_id, navegacao: { showProgress: false, allowBack: true, mode: "quiz" } }, t);
    expect(b.proposta_id).toBe(a.proposta_id);
    expect(b.itens.map((i: { id: string }) => i.id).sort()).toEqual(["etapa:info_1", "navegacao"]);
    expect(await propostasRepo.listar(quiz.id)).toHaveLength(1);

    const velha = await call("editar_tema", { quizId: quiz.id, revisao: revisao + 5, proposta_id: a.proposta_id, tema: quiz.draftDocument.theme }, t);
    expect(velha.codigo).toBe("conflito_de_revisao");
    const outro = await legado2();
    const alheia = await call("editar_tema", { quizId: outro.id, revisao: outro.draftRevision, proposta_id: a.proposta_id, tema: outro.draftDocument.theme }, t);
    expect(alheia.codigo).toBe("nao_encontrado");
  });

  it("revisão velha em quiz existente: conflito_de_revisao; mudança que não altera nada: documento_invalido", async () => {
    const t = await token();
    const quiz = await legado();
    const velha = await call("ocultar_etapa", { quizId: quiz.id, revisao: quiz.draftRevision + 1, stepId: "info_1", oculta: true }, t);
    expect(velha.codigo).toBe("conflito_de_revisao");
    const nada = await call("ocultar_etapa", { quizId: quiz.id, revisao: quiz.draftRevision, stepId: "info_1", oculta: false }, t);
    expect(nada.codigo).toBe("documento_invalido");
  });

  it("ver_historico lista as entradas do rascunho", async () => {
    const t = await token();
    const { quizId, revisao } = await novo(t);
    await call("adicionar_etapa", { quizId, revisao, tipo: "info" }, t);
    const h = await call("ver_historico", { quizId }, t);
    expect(h.entradas).toHaveLength(1);
    expect(h.entradas[0]).toMatchObject({ quem: OWNER, origem: "mcp", resumo: "Adicionar etapa (info)", revisao_antes: revisao, revisao_depois: revisao + 1 });

  });
});

async function legado2() {
  return repo.create({ name: "Outro", slug: "outro", locale: "pt-BR", currency: "BRL", draftDocument: fullDocument(), createdBy: OWNER });
}

describe("copiar_etapas", () => {
  it("abre proposta de origem importacao mesmo em quiz do MCP ainda editável; o rascunho não muda", async () => {
    const t = await token();
    const q = await novo(t);
    const antes = (await repo.findById(q.quizId))!;
    const r = await call("copiar_etapas", { capturaId: CAPTURA_ID, quizId: q.quizId, telas: ["q", "r"], aposEtapa: null, modo: "encaixar" }, t);
    expect(r.ok).toBe(true);
    expect(r.etapas).toBe(2);
    const proposta = (await propostasRepo.buscar(r.proposta_id))!;
    expect(proposta.origem).toBe("importacao");
    expect(proposta.autor).toBe(OWNER);
    expect(proposta.documentoProposto.steps).toHaveLength(antes.draftDocument.steps.length + 2);
    expect((await repo.findById(q.quizId))!.draftRevision).toBe(antes.draftRevision);
    expect(store.audit.entries.at(-1)).toMatchObject({ tool: "copiar_etapas", outcome: "ok" });
  });

  it("traduz quando idioma é de outra língua", async () => {
    const t = await token();
    const q = await novo(t);
    const r = await call("copiar_etapas", { capturaId: CAPTURA_ID, quizId: q.quizId, telas: ["q"], aposEtapa: null, modo: "encaixar", idioma: "es-419" }, t);
    expect(JSON.stringify((await propostasRepo.buscar(r.proposta_id))!.documentoProposto.steps)).toContain("ES Qual seu objetivo?");
  });

  it("erros: captura, quiz e etapa inexistentes; token de leitura negado", async () => {
    const t = await token();
    const q = await novo(t);
    const base = { capturaId: CAPTURA_ID, quizId: q.quizId, telas: ["q"], aposEtapa: null, modo: "encaixar" };
    expect((await call("copiar_etapas", { ...base, capturaId: "7c1f0d2a-1b2c-4d3e-8f90-123456789abc" }, t)).codigo).toBe("nao_encontrado");
    expect((await call("copiar_etapas", { ...base, quizId: "7c1f0d2a-1b2c-4d3e-8f90-123456789abc" }, t)).codigo).toBe("nao_encontrado");
    expect((await call("copiar_etapas", { ...base, aposEtapa: "nada" }, t)).codigo).toBe("nao_encontrado");
    expect((await call("copiar_etapas", { ...base, telas: ["zzz"] }, t)).codigo).toBe("nao_suportado");
    expect((await call("copiar_etapas", base, await token("leitura+leads"))).codigo).toBe("sem_permissao");
  });
});
