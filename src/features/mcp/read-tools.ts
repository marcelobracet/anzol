import { interactiveOf, offersOf } from "@/features/steps/interactive";
import { z } from "zod";
import { CUTS, cutLabel, type Cut, type Segment } from "@/features/dashboard/breakdown";
import { answerLabels, buildAnswerReport } from "@/features/dashboard/engagement";
import type { ExperimentResults } from "@/features/dashboard/experiment-results";
import { biggestDrops, buildFunnel } from "@/features/dashboard/funnel";
import { parseFunnelQuery, type FunnelQuery } from "@/features/dashboard/query";
import type { FunnelReport, FunnelReportOptions } from "@/features/dashboard/report";
import type { AnswerStats, ResponsePage } from "@/features/dashboard/responses-types";
import type { FunnelStats } from "@/features/dashboard/stats";
import type { QuizDomain } from "@/features/domains/repository";
import { issuesByStep } from "@/features/editor/document-ops";
import { PROPOSTA_STATUS } from "@/features/propostas/types";
import type { PropostaService } from "@/features/propostas/service";
import type { Experiment } from "@/features/experiments/schema";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import type { QuizDocument } from "@/features/quiz/document/schema";
import type { QuizVersion, QuizVersionSummary } from "@/features/quiz/repository";
import type { QuizRecord, QuizSummary } from "@/features/quiz/types";
import { playableSteps } from "@/features/runtime/engine";
import type { Step } from "@/features/steps/schema";
import type { TemplateSummary } from "@/features/templates/repository";
import { McpToolError, notFound } from "./errors";
import { presentLead } from "./mask";
import { canSeeLeads, type Principal } from "./token-service";

export type RecentPurchase = { productId: string | null; amount: number | null; currency: string | null; createdAt: string; utm: Record<string, string> };
type Filter = { versionId: string | null; from: string; to: string; segment?: Segment | null };

/** Tudo que as ferramentas leem. Em produção vem de `server.ts`; nos testes, dos repositórios em memória. */
export type ReadDeps = {
  quizzes: {
    list(): Promise<QuizSummary[]>;
    findById(id: string): Promise<QuizRecord | null>;
    findVersion(versionId: string): Promise<QuizVersion | null>;
    listVersions(quizId: string): Promise<QuizVersionSummary[]>;
  };
  funnelReport(quiz: QuizRecord, query: FunnelQuery, opts: FunnelReportOptions): Promise<FunnelReport | null>;
  answerStats(quizId: string, filter: Filter): Promise<AnswerStats>;
  versionStats(quizId: string, versionId: string, range: { from: string; to: string }): Promise<FunnelStats>;
  experiments(quizId: string): Promise<Experiment[]>;
  experimentResults(quizId: string, experiment: Experiment, now: Date): Promise<ExperimentResults>;
  recentPurchases(quizId: string, hours: number): Promise<RecentPurchase[]>;
  responses(quizId: string, filter: Filter, page: { search: string; limit: number; offset: number }): Promise<ResponsePage>;
  templates(): Promise<TemplateSummary[]>;
  domains(quizId: string): Promise<QuizDomain[]>;
  /** Só leitura: aceitar, recusar e desfazer não estão no MCP (docs/mcp-contrato.md). */
  propostas: Pick<PropostaService, "listar" | "buscar" | "conflitos" | "listarHistorico">;
  now(): Date;
};

export type ToolContext = { principal: Principal; deps: ReadDeps };
type Shape = z.ZodRawShape;
export type ToolDef<S extends Shape = Shape> = {
  description: string;
  input: S;
  /** Linhas de lead completo devolvidas (vai para o registro). */
  run(args: z.infer<z.ZodObject<S>>, ctx: ToolContext): Promise<object>;
};

// ---- entradas comuns ----

const quizId = z.uuid().describe("ID do quiz (listar_quizzes)");
const periodo = {
  dias: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional().describe("Período em dias (padrão 7)"),
  escopo: z.enum(["versao_atual", "todas"]).optional().describe("Só a versão no ar (padrão) ou todas"),
};

function queryOf(args: { dias?: number; escopo?: string }, now: Date): FunnelQuery {
  return parseFunnelQuery({ range: String(args.dias ?? 7), scope: args.escopo === "todas" ? "all" : "current" }, now);
}

async function loadQuiz(deps: ReadDeps, id: string): Promise<QuizRecord> {
  const quiz = await deps.quizzes.findById(id);
  if (!quiz || quiz.status === "archived") throw notFound();
  return quiz;
}

async function publishedVersion(deps: ReadDeps, quiz: QuizRecord): Promise<QuizVersion> {
  const version = quiz.publishedVersionId ? await deps.quizzes.findVersion(quiz.publishedVersionId) : null;
  if (!version) throw new McpToolError("nao_encontrado", "O quiz ainda não foi publicado: não há dados de funil");
  return version;
}

async function report(deps: ReadDeps, quiz: QuizRecord, query: FunnelQuery, cut: Cut = "device"): Promise<FunnelReport> {
  const r = await deps.funnelReport(quiz, query, { exp: "none", cut, now: deps.now() });
  if (!r) throw new McpToolError("nao_encontrado", "O quiz ainda não foi publicado: não há dados de funil");
  return r;
}

// ---- formatos de saída ----

const offerOf = (s: Step) => (s.type === "vsl" ? s.cta.offerId : s.type === "offerTimer" ? s.offerId : undefined);

/** Uma linha por etapa: o resumo de `ver_quiz` e `ver_versao`. Nunca inclui `tracking`. */
function documentSummary(doc: QuizDocument) {
  const t = doc.theme;
  return {
    modo: doc.settings.mode,
    tema_resumo: { cor_primaria: t.colors?.primary, fonte: t.font, raio: t.radius },
    ofertas: doc.offers.map((o) => ({ offerId: o.id, nome: o.productId ? `${o.provider} ${o.productId}` : o.provider })),
    etapas: doc.steps.map((s) => ({
      stepId: s.id,
      tipo: s.type,
      titulo: s.name,
      oculta: !!s.hidden,
      ...(offerOf(s) ? { oferta: offerOf(s) } : {}),
      ...(s.review ? { estado: s.review.state === "ok" ? "tudo_certo" : "precisa_atencao", ...(s.review.note ? { nota: s.review.note } : {}) } : {}),
      ...(s.type === "blocks" && interactiveOf(s) ? { interativo: interactiveOf(s)!.kind } : {}),
      ...(s.type === "blocks" && offersOf(s).length ? { ofertas: offersOf(s) } : {}),
    })),
  };
}

const pct = (n: number) => Math.round(n * 1000) / 10;

// ---- ferramentas ----

const tool = <S extends Shape>(def: ToolDef<S>): ToolDef<S> => def;

export const READ_TOOLS = {
  listar_quizzes: tool({
    description: "Lista os quizzes do Anzol com status, revisão do rascunho e versão no ar.",
    input: {
      busca: z.string().max(100).optional().describe("Parte do nome ou do slug"),
      incluir_arquivados: z.boolean().optional(),
    },
    async run(args, { deps }) {
      const term = args.busca?.trim().toLowerCase() ?? "";
      const list = (await deps.quizzes.list())
        .filter((q) => args.incluir_arquivados || q.status !== "archived")
        .filter((q) => !term || q.name.toLowerCase().includes(term) || q.slug.includes(term))
        .slice(0, 100);
      const quizzes = await Promise.all(
        list.map(async (q) => {
          const full = await deps.quizzes.findById(q.id);
          const version = full?.publishedVersionId ? await deps.quizzes.findVersion(full.publishedVersionId) : null;
          return {
            quizId: q.id,
            nome: q.name,
            slug: q.slug,
            status: q.status,
            revisao: full?.draftRevision ?? null,
            ...(version ? { versao_no_ar: version.versionNumber } : {}),
            atualizado_em: q.updatedAt,
          };
        }),
      );
      return { quizzes };
    },
  }),

  ver_quiz: tool({
    description: "Resumo do rascunho: uma linha por etapa, ofertas e tema. Use ver_etapa para o detalhe.",
    input: { quizId },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      return { quizId: quiz.id, nome: quiz.name, revisao: quiz.draftRevision, ...documentSummary(quiz.draftDocument) };
    },
  }),

  ver_etapa: tool({
    description: "Uma etapa inteira do rascunho, como no schema.",
    input: { quizId, stepId: z.string().min(1).max(64) },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const etapa = quiz.draftDocument.steps.find((s) => s.id === args.stepId);
      if (!etapa) throw notFound("Etapa");
      return { revisao: quiz.draftRevision, etapa };
    },
  }),

  ver_tema: tool({
    description: "Tema e navegação (settings) do rascunho.",
    input: { quizId },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      return { revisao: quiz.draftRevision, tema: quiz.draftDocument.theme, navegacao: quiz.draftDocument.settings };
    },
  }),

  ver_ofertas: tool({
    description: "Ofertas do rascunho (checkout, produto, promoção).",
    input: { quizId },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      return { revisao: quiz.draftRevision, ofertas: quiz.draftDocument.offers };
    },
  }),

  validar_quiz: tool({
    description: "Problemas do rascunho: erros de schema por etapa e o que impede a publicação.",
    input: { quizId },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const schema = Object.entries(issuesByStep(quiz.draftDocument)).flatMap(([stepId, issues]) =>
        issues.map((i) => ({ ...(stepId === "_doc" ? {} : { stepId }), caminho: i.path.map(String).join("."), mensagem: i.message })),
      );
      const publicacao = validateForPublish(quiz.draftDocument, deps.now()).map((i) => ({ codigo: i.code, ...(i.stepId ? { stepId: i.stepId } : {}), mensagem: i.message }));
      return { revisao: quiz.draftRevision, schema, publicacao };
    },
  }),

  ver_funil: tool({
    description: "Funil da versão publicada: sessões por etapa, % desde o início, queda, compras, receita e as 3 maiores quedas.",
    input: { quizId, ...periodo },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const query = queryOf(args, deps.now());
      const r = await report(deps, quiz, query);
      return {
        versao: r.version.versionNumber,
        periodo: { dias: query.days, de: query.from, ate: query.to, escopo: args.escopo ?? "versao_atual" },
        resumo: { ...r.funnel.summary, conversao_pct: pct(r.funnel.summary.conversion) },
        etapas: r.funnel.rows.map((row) => ({ chave: row.key, etapa: row.label, sessoes: row.sessions, pct_desde_inicio: pct(row.fromStart), queda_pct: pct(row.dropFromPrevious) })),
        compras: r.stats.purchases.count,
        receita: r.stats.purchases.revenue,
        maiores_quedas: biggestDrops(r.funnel.rows).map((d) => ({ etapa: d.label, depois_de: d.from, perdidos: d.lost, queda_pct: pct(d.drop) })),
      };
    },
  }),

  ver_funil_por_corte: tool({
    description: "Funil por dispositivo, país, variante A/B ou UTM do primeiro toque (origem, campanha, anúncio).",
    input: { quizId, corte: z.enum(Object.keys(CUTS) as [Cut, ...Cut[]]), ...periodo },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const r = await report(deps, quiz, queryOf(args, deps.now()), args.corte);
      if (!r.breakdown) throw new McpToolError("nao_suportado", "Cortes indisponíveis: falta a migração 0011 no banco");
      return {
        corte: args.corte,
        linhas: r.breakdown.map((b) => ({ valor: b.value, rotulo: b.label, sessoes: b.visitors, leads: b.leads, checkouts: b.checkouts, conclusao_pct: pct(b.checkoutRate), compras: b.purchases })),
      };
    },
  }),

  ver_engajamento: tool({
    description: "Profundidade (quantas etapas cada sessão viu) e distribuição das respostas por pergunta e opção.",
    input: { quizId, ...periodo },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const query = queryOf(args, deps.now());
      const r = await report(deps, quiz, query);
      const filter = { versionId: query.scope === "current" ? r.version.id : null, from: query.from, to: query.to };
      const stats = await deps.answerStats(quiz.id, filter);
      return {
        engajamento: r.engagement,
        respostas: buildAnswerReport(r.steps, stats.counts, stats.answeredByStep).map((q) => ({
          stepId: q.stepId,
          pergunta: q.title,
          multipla: q.multiple,
          responderam: q.answered,
          opcoes: q.options.map((o) => ({ optionId: o.id, opcao: o.label, sessoes: o.sessions, pct: pct(o.share) })),
        })),
      };
    },
  }),

  ver_retencao_vsl: tool({
    description: "Curva de retenção de cada vídeo (VSL) e as maiores quedas.",
    input: { quizId, ...periodo },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const r = await report(deps, quiz, queryOf(args, deps.now()));
      return { videos: r.retentions.map(({ step, ctaAt, retention }) => ({ stepId: step.id, etapa: step.name, cta_em_segundos: ctaAt, ...retention })) };
    },
  }),

  comparar_versoes: tool({
    description: "Funil de duas versões publicadas lado a lado, com as compras de cada uma.",
    input: { quizId, versaoA: z.uuid(), versaoB: z.uuid(), dias: periodo.dias },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const query = queryOf(args, deps.now());
      const range = { from: query.from, to: query.to };
      const versoes = await Promise.all(
        [args.versaoA, args.versaoB].map(async (versionId) => {
          const version = await deps.quizzes.findVersion(versionId);
          if (!version || version.quizId !== quiz.id) throw notFound("Versão");
          const stats = await deps.versionStats(quiz.id, versionId, range);
          const funnel = buildFunnel(playableSteps(version.document), stats.counts, stats.purchases);
          return {
            versionId,
            numero: version.versionNumber,
            resumo: { ...funnel.summary, conversao_pct: pct(funnel.summary.conversion) },
            etapas: funnel.rows.map((row) => ({ etapa: row.label, sessoes: row.sessions, pct_desde_inicio: pct(row.fromStart) })),
            compras: stats.purchases.count,
            receita: stats.purchases.revenue,
          };
        }),
      );
      return { periodo: { dias: query.days, de: query.from, ate: query.to }, versoes };
    },
  }),

  listar_versoes: tool({
    description: "Versões publicadas do quiz, mais nova primeiro, e qual está no ar.",
    input: { quizId },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const versions = await deps.quizzes.listVersions(quiz.id);
      return {
        versoes: versions.map((v) => ({ versionId: v.id, numero: v.versionNumber, publicada_em: v.createdAt, por: v.createdBy, no_ar: v.id === quiz.publishedVersionId })),
      };
    },
  }),

  ver_versao: tool({
    description: "Resumo das etapas de uma versão publicada, no formato de ver_quiz.",
    input: { quizId, versionId: z.uuid() },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const version = await deps.quizzes.findVersion(args.versionId);
      if (!version || version.quizId !== quiz.id) throw notFound("Versão");
      return { versionId: version.id, numero: version.versionNumber, publicada_em: version.createdAt, ...documentSummary(version.document) };
    },
  }),

  ver_teste_ab: tool({
    description: "Teste A/B rodando e os anteriores: variantes, divisão do tráfego, resultado e veredito.",
    input: { quizId },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const experiments = (await deps.experiments(quiz.id)).slice(0, 5);
      const testes = await Promise.all(
        experiments.map(async (e) => ({
          id: e.id,
          nome: e.name,
          status: e.status === "running" ? "rodando" : "encerrado",
          inicio: e.startedAt,
          fim: e.stoppedAt,
          vencedor_versionId: e.winnerVersionId,
          variantes: e.variants.map((v) => ({ chave: v.key, rotulo: v.label, versionId: v.versionId, peso: v.weight })),
          resultado: await deps.experimentResults(quiz.id, e, deps.now()).catch(() => null),
        })),
      );
      return { testes };
    },
  }),

  ver_compras_recentes: tool({
    description: "Compras aprovadas recentes do quiz: produto, valor, moeda, quando e UTM. Nunca traz dados do comprador.",
    input: { quizId, horas: z.number().int().min(1).max(168).optional().describe("Janela em horas (padrão 24, máx. 168)") },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const rows = await deps.recentPurchases(quiz.id, args.horas ?? 24);
      return { compras: rows.map((p) => ({ produto: p.productId, valor: p.amount, moeda: p.currency, quando: p.createdAt, utm: p.utm })) };
    },
  }),

  ver_respostas: tool({
    description: "Respostas por sessão (respostas legíveis, UTM). O lead vem mascarado, salvo com o escopo leads.",
    input: {
      quizId,
      ...periodo,
      segmento: z.object({ corte: z.enum(Object.keys(CUTS) as [Cut, ...Cut[]]), valor: z.string().max(200) }).optional(),
      busca: z.string().max(100).optional(),
      limite: z.number().int().min(1).max(100).optional(),
      pagina: z.number().int().min(1).max(1000).optional(),
    },
    async run(args, { deps, principal }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const version = await publishedVersion(deps, quiz);
      const query = queryOf(args, deps.now());
      const limit = args.limite ?? 20;
      const pagina = args.pagina ?? 1;
      const segment = args.segmento ? { cut: args.segmento.corte, value: args.segmento.valor } : null;
      const filter = { versionId: query.scope === "current" ? version.id : null, from: query.from, to: query.to, segment };
      const page = await deps.responses(quiz.id, filter, { search: args.busca?.trim() ?? "", limit, offset: (pagina - 1) * limit });
      const steps = playableSteps(version.document);
      const full = canSeeLeads(principal.scope);
      return {
        total: page.total,
        pagina,
        ...(segment ? { segmento: { ...args.segmento, rotulo: cutLabel(segment.cut, segment.value) } } : {}),
        lead_completo: full,
        respostas: page.rows.map((row) => ({
          sessao: row.sessionId,
          inicio: row.startedAt,
          ultimo: row.lastAt,
          etapas_vistas: row.stepsViewed,
          respostas: answerLabels(steps, row.answers).map((a) => ({ pergunta: a.title, resposta: a.labels })),
          utm: row.utm,
          tem_lead: !!row.lead,
          lead: presentLead(row.lead, full),
        })),
      };
    },
  }),

  listar_templates: tool({
    description: "Templates disponíveis para criar quiz.",
    input: {},
    async run(_args, { deps }) {
      return { templates: (await deps.templates()).map((t) => ({ templateId: t.id, nome: t.name })) };
    },
  }),

  ver_dominios: tool({
    description: "Domínios ligados ao quiz e qual é o padrão.",
    input: { quizId },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      return { dominios: (await deps.domains(quiz.id)).map((d) => ({ host: d.host, padrao: d.isDefault })) };
    },
  }),

  listar_propostas: tool({
    description: "Propostas de mudança do quiz (o que o MCP pediu e uma pessoa ainda vai aceitar ou recusar no Studio). Mais nova primeiro.",
    input: { quizId, status: z.enum(PROPOSTA_STATUS).optional() },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const lista = await deps.propostas.listar(quiz.id, args.status);
      return {
        propostas: lista.slice(0, 100).map((p) => ({
          proposta_id: p.id,
          status: p.status,
          resumo: p.resumo,
          quem: p.autor,
          origem: p.origem,
          revisao_base: p.revisaoBase,
          itens: p.itens.length,
          pendentes: p.itens.filter((i) => i.status === "pendente").length,
          criada_em: p.criadoEm,
          ...(p.decididoEm ? { decidida_em: p.decididoEm, decidida_por: p.decididoPor } : {}),
        })),
      };
    },
  }),

  ver_proposta: tool({
    description:
      "Uma proposta com cada item (etapa, ordem, tema, navegação, oferta): antes, depois, status e se conflita com o rascunho de hoje. Aceitar ou recusar é só no Studio.",
    input: { propostaId: z.uuid().describe("ID da proposta (listar_propostas ou o proposta_id devolvido pela escrita)") },
    async run(args, { deps }) {
      const proposta = await deps.propostas.buscar(args.propostaId);
      if (!proposta) throw notFound("Proposta");
      const quiz = await loadQuiz(deps, proposta.quizId);
      const conflitos = deps.propostas.conflitos(proposta, quiz.draftDocument);
      return {
        proposta_id: proposta.id,
        quizId: proposta.quizId,
        status: proposta.status,
        resumo: proposta.resumo,
        quem: proposta.autor,
        origem: proposta.origem,
        revisao_base: proposta.revisaoBase,
        revisao_atual: quiz.draftRevision,
        criada_em: proposta.criadoEm,
        conflita_com_rascunho: conflitos.size > 0,
        itens: proposta.itens.map((i) => ({
          id: i.id,
          tipo: i.tipo,
          alvo: i.alvo,
          acao: i.acao,
          rotulo: i.rotulo,
          status: i.status,
          ...(i.campos ? { campos: i.campos } : {}),
          antes: i.antes,
          depois: i.depois,
          ...(conflitos.has(i.id) ? { conflito: conflitos.get(i.id) } : i.motivo ? { conflito: i.motivo } : {}),
        })),
      };
    },
  }),

  ver_historico: tool({
    description: "Histórico do rascunho do quiz, da mudança mais recente para a mais antiga: quem, quando, origem (editor, mcp, proposta, desfazer, restaurar) e resumo. Desfazer é só no Studio.",
    input: { quizId, limite: z.number().int().min(1).max(100).optional().describe("Padrão 20") },
    async run(args, { deps }) {
      const quiz = await loadQuiz(deps, args.quizId);
      const entradas = await deps.propostas.listarHistorico(quiz.id, args.limite ?? 20);
      return {
        revisao: quiz.draftRevision,
        entradas: entradas.map((e) => ({
          entrada_id: e.id,
          quando: e.atualizadoEm,
          quem: e.autor,
          origem: e.origem,
          resumo: e.resumo,
          revisao_antes: e.revisaoAntes,
          revisao_depois: e.revisaoDepois,
          ...(e.propostaId ? { proposta_id: e.propostaId } : {}),
          ...(e.desfazId ? { desfaz_entrada_id: e.desfazId } : {}),
        })),
      };
    },
  }),
};

export type ReadToolName = keyof typeof READ_TOOLS;
