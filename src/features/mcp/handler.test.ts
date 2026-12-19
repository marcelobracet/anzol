import { createInMemoryCapturaRepository } from "@/features/importacao/capturas";
import { beforeEach, describe, expect, it } from "vitest";
import { buildFunnel } from "@/features/dashboard/funnel";
import type { FunnelReport } from "@/features/dashboard/report";
import { createInMemoryExperimentRepository } from "@/features/experiments/repository";
import { createInMemoryHistoricoRepository, createInMemoryPropostaRepository } from "@/features/propostas/in-memory-repository";
import { createPropostaService } from "@/features/propostas/service";
import { parseDocument } from "@/features/quiz/document/schema";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { createInMemoryQuizRepository } from "@/features/quiz/in-memory-repository";
import type { QuizRepository } from "@/features/quiz/repository";
import { createQuizService } from "@/features/quiz/service";
import { playableSteps } from "@/features/runtime/engine";
import { createMcpHandler } from "./handler";
import { createInMemoryMcpStore } from "./in-memory-repository";
import type { ReadDeps } from "./read-tools";
import type { Scope } from "./repository";
import { createTokenService } from "./token-service";
import type { WriteDeps } from "./write-tools";

const OWNER = "vitral@example.com";
const NOW = new Date("2026-12-10T12:00:00Z");

let store: ReturnType<typeof createInMemoryMcpStore>;
let repo: QuizRepository;
let handle: (r: Request) => Promise<Response>;
let quizId: string;
let draftOnlyId: string;

function document() {
  const parsed = parseDocument({ ...fullDocumentInput(), tracking: { metaPixelId: "123456789", ga4MeasurementId: "G-ABC1234567" } });
  if (!parsed.success) throw new Error(parsed.error);
  return parsed.data;
}

beforeEach(async () => {
  store = createInMemoryMcpStore();
  repo = createInMemoryQuizRepository();
  const quiz = await repo.create({ name: "Quiz A", slug: "quiz-a", locale: "pt-BR", currency: "BRL", draftDocument: document(), createdBy: OWNER });
  await repo.publish(quiz.id, quiz.draftRevision, OWNER);
  quizId = quiz.id;
  draftOnlyId = (await repo.create({ name: "Rascunho", slug: "rascunho", locale: "pt-BR", currency: "BRL", draftDocument: document(), createdBy: OWNER })).id;

  const historico = createInMemoryHistoricoRepository();
  const quizzes = createQuizService(repo, historico);
  const propostas = createPropostaService({ quizzes, propostas: createInMemoryPropostaRepository(), historico });
  const experiments = createInMemoryExperimentRepository();
  const read: ReadDeps = {
    quizzes,
    async funnelReport(quiz) {
      const version = quiz.publishedVersionId ? await repo.findVersion(quiz.publishedVersionId) : null;
      if (!version) return null;
      const steps = playableSteps(version.document);
      const counts = [
        { type: "step_view", stepId: steps[0].id, sessions: 100 },
        { type: "step_view", stepId: steps[1].id, sessions: 40 },
      ];
      const stats = { counts, purchases: { count: 2, revenue: [{ currency: "BRL", amount: 194 }] } };
      return {
        version,
        steps,
        stats,
        funnel: buildFunnel(steps, counts, stats.purchases),
        engagement: null,
        retentions: [],
        experiments: [],
        experiment: null,
        expDays: 0,
        lanes: [],
        breakdown: [{ value: "mobile", label: "Celular", visitors: 80, leads: 3, checkouts: 5, checkoutRate: 0.0625, purchases: null }],
      } satisfies FunnelReport;
    },
    answerStats: async () => ({ counts: [], answeredByStep: {} }),
    versionStats: async () => ({ counts: [], purchases: { count: 0, revenue: [] } }),
    experiments: (id) => experiments.list(id),
    experimentResults: async () => {
      throw new Error("sem dados");
    },
    recentPurchases: async () => [{ productId: "P1", amount: 97, currency: "BRL", createdAt: NOW.toISOString(), utm: { utm_source: "fb" } }],
    responses: async () => ({
      total: 2,
      rows: [
        { sessionId: "s1", startedAt: null, lastAt: null, stepsViewed: 3, answers: {}, utm: {}, lead: { name: "Maria da Silva", email: "maria@hotmail.com", phone: "+5521999990000" } },
        { sessionId: "s2", startedAt: null, lastAt: null, stepsViewed: 1, answers: {}, utm: {}, lead: null },
      ],
    }),
    templates: async () => [{ id: "t1", name: "Template", createdBy: OWNER, createdAt: NOW.toISOString(), builtIn: true }],
    domains: async () => [{ host: "oferta.example.com", isDefault: true }],
    propostas,
    now: () => NOW,
  };
  const write: WriteDeps = {
    quizzes,
    templateDocument: async () => null,
    flags: store.quizFlags,
    propostas,
    capturas: createInMemoryCapturaRepository(),
    subirMidias: async () => ({ midias: new Map(), avisos: [] }),
    now: () => NOW,
  };
  handle = createMcpHandler({ tokens: createTokenService(store.tokens, store.audit), audit: store.audit, read, write, allowedOrigins: ["https://claude.ai"] });
});

async function token(scope: Scope = "leitura") {
  const r = await createTokenService(store.tokens, store.audit).create({ ownerEmail: OWNER, name: "t", scope });
  if (!r.ok) throw new Error(r.error);
  return r.token;
}

function rpc(method: string, params: object, auth?: string, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

async function call(tool: string, args: object, auth: string) {
  const res = await handle(rpc("tools/call", { name: tool, arguments: args }, auth));
  expect(res.status).toBe(200);
  const body = await res.json();
  return JSON.parse(body.result.content[0].text);
}

describe("HTTP", () => {
  it("GET e DELETE são 405", async () => {
    for (const method of ["GET", "DELETE"]) {
      expect((await handle(new Request("http://localhost/api/mcp", { method }))).status).toBe(405);
    }
  });

  it("sem token, token errado ou revogado: o mesmo 401, sem chegar ao SDK", async () => {
    const bodies = [];
    for (const auth of [undefined, "anz_errado", `anz_${"a".repeat(43)}`]) {
      const res = await handle(rpc("tools/list", {}, auth));
      expect(res.status).toBe(401);
      bodies.push(await res.text());
    }
    expect(new Set(bodies).size).toBe(1);
    expect(store.audit.entries.filter((e) => e.outcome === "negado")).toHaveLength(3);
  });

  it("Origin fora da lista é 403; sem Origin passa", async () => {
    const t = await token();
    expect((await handle(rpc("tools/list", {}, t, { Origin: "https://evil.example" }))).status).toBe(403);
    expect((await handle(rpc("tools/list", {}, t, { Origin: "https://claude.ai" }))).status).toBe(200);
  });

  it("tools/list mostra as 21 ferramentas de leitura e as 12 de escrita", async () => {
    const res = await handle(rpc("tools/list", {}, await token()));
    const names = (await res.json()).result.tools.map((t: { name: string }) => t.name);
    expect(names).toHaveLength(33);
    expect(names).toContain("copiar_etapas");
    expect(names).toContain("converter_em_blocos");
    expect(names).toEqual(expect.arrayContaining(["listar_propostas", "ver_proposta", "ver_historico"]));
    // Aceitar, recusar e desfazer são só do Studio.
    expect(names.filter((n: string) => /aceitar|recusar|desfazer/.test(n))).toEqual([]);
    expect(names).toEqual(expect.arrayContaining(["listar_quizzes", "ver_funil", "ver_respostas", "ver_dominios"]));
  });

  it("estourou o limite: 429 com tentar_em_segundos", async () => {
    const t = await token();
    for (let i = 0; i < 60; i++) await handle(rpc("tools/list", {}, t));
    const res = await handle(rpc("tools/list", {}, t));
    expect(res.status).toBe(429);
    expect((await res.json()).detalhes.tentar_em_segundos).toBeGreaterThan(0);
  });
});

describe("ferramentas de quiz", () => {
  it("listar_quizzes traz revisão e versão no ar", async () => {
    const out = await call("listar_quizzes", {}, await token());
    expect(out.ok).toBe(true);
    expect(out.quizzes).toEqual(expect.arrayContaining([expect.objectContaining({ quizId, revisao: 1, versao_no_ar: 1 })]));
  });

  it("tracking nunca aparece", async () => {
    const t = await token();
    for (const [tool, args] of [["ver_quiz", { quizId }], ["ver_tema", { quizId }], ["ver_ofertas", { quizId }], ["validar_quiz", { quizId }]] as const) {
      const text = JSON.stringify(await call(tool, args, t));
      expect(text).not.toMatch(/tracking|123456789|G-ABC/);
    }
  });

  it("ver_etapa devolve a etapa inteira; id desconhecido é nao_encontrado", async () => {
    const t = await token();
    const quiz = await call("ver_quiz", { quizId }, t);
    const out = await call("ver_etapa", { quizId, stepId: quiz.etapas[0].stepId }, t);
    expect(out.etapa.id).toBe(quiz.etapas[0].stepId);
    expect(await call("ver_etapa", { quizId, stepId: "nao-existe" }, t)).toMatchObject({ ok: false, codigo: "nao_encontrado" });
  });

  it("validar_quiz devolve schema e publicação", async () => {
    const out = await call("validar_quiz", { quizId }, await token());
    expect(out).toMatchObject({ ok: true, revisao: 1, schema: [] });
    expect(Array.isArray(out.publicacao)).toBe(true);
  });
});

describe("ferramentas do resto do Anzol", () => {
  it("ver_funil: etapas, compras, receita e maiores quedas; leitura somada no registro", async () => {
    const out = await call("ver_funil", { quizId, dias: 30 }, await token());
    expect(out).toMatchObject({ ok: true, versao: 1, compras: 2, receita: [{ currency: "BRL", amount: 194 }] });
    expect(out.etapas[0]).toMatchObject({ sessoes: 100, pct_desde_inicio: 100 });
    expect(out.maiores_quedas[0]).toMatchObject({ perdidos: 60, queda_pct: 60 });
    expect([...store.audit.reads.values()]).toEqual([1]);
  });

  it("ver_funil de quiz não publicado é nao_encontrado", async () => {
    expect(await call("ver_funil", { quizId: draftOnlyId }, await token())).toMatchObject({ ok: false, codigo: "nao_encontrado" });
  });

  it("ver_funil_por_corte", async () => {
    const out = await call("ver_funil_por_corte", { quizId, corte: "device" }, await token());
    expect(out.linhas[0]).toMatchObject({ valor: "mobile", sessoes: 80, compras: null });
  });

  it("ver_compras_recentes não traz comprador", async () => {
    const out = await call("ver_compras_recentes", { quizId, horas: 24 }, await token("leitura+leads"));
    expect(out.compras[0]).toEqual({ produto: "P1", valor: 97, moeda: "BRL", quando: NOW.toISOString(), utm: { utm_source: "fb" } });
  });

  it("ver_respostas mascara o lead sem o escopo leads", async () => {
    const out = await call("ver_respostas", { quizId }, await token());
    expect(out.lead_completo).toBe(false);
    expect(out.respostas[0]).toMatchObject({ tem_lead: true, lead: { nome: "Maria", email: "m***@h***.com" } });
    expect(JSON.stringify(out)).not.toContain("maria@hotmail.com");
    expect(out.respostas[1]).toMatchObject({ tem_lead: false, lead: null });
  });

  it("ver_respostas com leads devolve o completo e registra as linhas", async () => {
    const out = await call("ver_respostas", { quizId }, await token("leitura+leads"));
    expect(out.respostas[0].lead.email).toBe("maria@hotmail.com");
    expect(store.audit.entries.at(-1)).toMatchObject({ tool: "ver_respostas", outcome: "ok", rowsReturned: 1, quizId });
  });

  it("listar_versoes, ver_versao, ver_teste_ab, listar_templates e ver_dominios", async () => {
    const t = await token();
    const versoes = await call("listar_versoes", { quizId }, t);
    expect(versoes.versoes[0]).toMatchObject({ numero: 1, no_ar: true, por: OWNER });
    const versao = await call("ver_versao", { quizId, versionId: versoes.versoes[0].versionId }, t);
    expect(versao).toMatchObject({ ok: true, numero: 1 });
    expect(JSON.stringify(versao)).not.toContain("tracking");
    expect(await call("ver_teste_ab", { quizId }, t)).toEqual({ ok: true, testes: [] });
    expect(await call("listar_templates", {}, t)).toEqual({ ok: true, templates: [{ templateId: "t1", nome: "Template" }] });
    expect(await call("ver_dominios", { quizId }, t)).toEqual({ ok: true, dominios: [{ host: "oferta.example.com", padrao: true }] });
  });

  it("falha na contagem de leitura não derruba a leitura", async () => {
    const auth = await token();
    store.audit.countRead = async () => {
      throw new Error("banco fora");
    };
    const r = await call("listar_templates", {}, auth);
    expect(r.ok).toBe(true);
  });

  it("falha no registro do lead completo não devolve o dado pessoal", async () => {
    const auth = await token("leitura+leads");
    store.audit.record = async () => {
      throw new Error("banco fora");
    };
    const r = await call("ver_respostas", { quizId }, auth);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("maria@hotmail.com");
  });

  it("argumento inválido não vira erro interno", async () => {
    const res = await handle(rpc("tools/call", { name: "ver_quiz", arguments: { quizId: "nao-uuid" } }, await token()));
    const body = await res.json();
    expect(body.result?.isError ?? !!body.error).toBe(true);
  });
});
