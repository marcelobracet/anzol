import "server-only";
import { experimentService } from "@/features/experiments/server";
import type { Experiment } from "@/features/experiments/schema";
import type { QuizVersion } from "@/features/quiz/repository";
import { quizService } from "@/features/quiz/server";
import type { QuizRecord } from "@/features/quiz/types";
import { playableSteps } from "@/features/runtime/engine";
import { videoOf } from "@/features/steps/interactive";
import type { Step } from "@/features/steps/schema";
import { buildBreakdown, type BreakdownRow, type Cut } from "./breakdown";
import { buildEngagement, type Engagement } from "./engagement";
import { buildLane, type FlowLane } from "./flow";
import { buildFunnel, type Funnel } from "./funnel";
import type { FunnelQuery } from "./query";
import { loadDepth } from "./responses";
import { buildRetention, type Retention } from "./retention";
import { buildExperimentResults, type ExperimentResults } from "./experiment-results";
import { loadBreakdown, loadFunnelStats, loadRetentionStats, loadVersionPurchases, loadVersionStats, type FunnelStats } from "./stats";

export type FunnelReportOptions = {
  /** Teste A/B escolhido: id, "none" (sem teste) ou indefinido (o que está rodando). */
  exp?: string;
  cut: Cut;
  now: Date;
};

export type FunnelReport = {
  version: QuizVersion;
  steps: Step[];
  stats: FunnelStats;
  funnel: Funnel;
  /** null sem a migração 0006. */
  engagement: Engagement | null;
  retentions: { step: Step; ctaAt: number; retention: Retention }[];
  experiments: Experiment[];
  experiment: Experiment | null;
  expDays: number;
  lanes: FlowLane[];
  /** null sem a migração 0011. */
  breakdown: BreakdownRow[] | null;
};

/**
 * Monta o relatório do funil de um quiz publicado: a mesma conta para a página do funil e o MCP.
 * null quando o quiz ainda não tem versão publicada.
 */
export async function loadFunnelReport(quiz: QuizRecord, query: FunnelQuery, opts: FunnelReportOptions): Promise<FunnelReport | null> {
  const version = quiz.publishedVersionId ? await quizService().findVersion(quiz.publishedVersionId) : null;
  if (!version) return null;

  const filter = { versionId: query.scope === "current" ? version.id : null, from: query.from, to: query.to };
  const steps = playableSteps(version.document);
  const [stats, retentionStats, engagement] = await Promise.all([
    loadFunnelStats(quiz.id, filter),
    loadRetentionStats(quiz.id, filter),
    // Sem a migração 0006 o resto do painel continua funcionando.
    loadDepth(quiz.id, filter).then(
      (depth): Engagement | null => buildEngagement(depth, steps.length),
      (error: unknown) => {
        console.error("[funnel] engajamento indisponível", String(error));
        return null;
      },
    ),
  ]);
  const funnel = buildFunnel(steps, stats.counts, stats.purchases);
  const vslViews = (stepId: string) => stats.counts.filter((c) => c.type === "vsl_view" && c.stepId === stepId).reduce((sum, c) => sum + c.sessions, 0);
  // Etapa VSL ou etapa de blocos com vídeo: a retenção é por stepId nos dois casos.
  const retentions = steps.flatMap((s) => {
    const video = videoOf(s);
    return video ? [{ step: s, ctaAt: video.cta.showAt, retention: buildRetention(retentionStats[s.id] ?? [], { views: vslViews(s.id), ctaAt: video.cta.showAt }) }] : [];
  });
  // Teste A/B: o escolhido, senão o que está rodando. "none" mostra só o fluxo do período.
  const experiments: Experiment[] = await experimentService().list(quiz.id).catch(() => []);
  const experiment = opts.exp === "none" ? null : (experiments.find((e) => e.id === opts.exp) ?? experiments.find((e) => e.status === "running") ?? null);
  const expRange = experiment ? { from: experiment.startedAt, to: experiment.stoppedAt ?? opts.now.toISOString() } : null;
  const expDays = expRange ? (new Date(expRange.to).getTime() - new Date(expRange.from).getTime()) / 86_400_000 : 0;
  const lanes: FlowLane[] = experiment && expRange
    ? await Promise.all(
        experiment.variants.map(async (v) => {
          const [ver, st] = await Promise.all([quizService().findVersion(v.versionId), loadVersionStats(quiz.id, v.versionId, expRange)]);
          return buildLane({ key: v.key, label: v.label, versionNumber: ver?.versionNumber ?? null, steps: ver ? playableSteps(ver.document) : [], counts: st.counts, purchases: st.purchases });
        }),
      )
    : [buildLane({ key: "all", label: query.scope === "current" ? `Versão ${version.versionNumber}` : "Todas as versões", versionNumber: null, steps, counts: stats.counts, purchases: stats.purchases })];

  // Funil por corte. Sem a migração 0011 a seção mostra o aviso e o resto segue.
  const breakdown: BreakdownRow[] | null = await loadBreakdown(quiz.id, filter, opts.cut).then(
    ({ counts, purchases }) => buildBreakdown(opts.cut, steps, counts, purchases),
    (error: unknown) => {
      console.error("[funnel] cortes indisponíveis", String(error));
      return null;
    },
  );

  return { version, steps, stats, funnel, engagement, retentions, experiments, experiment, expDays, lanes, breakdown };
}

/** Resultado de um teste A/B (variantes, compras e veredito): a mesma conta da tela de versões e do MCP. */
export async function loadExperimentResults(quizId: string, experiment: Experiment, now = new Date()): Promise<ExperimentResults> {
  const range = { from: experiment.startedAt, to: experiment.stoppedAt ?? now.toISOString() };
  const days = (new Date(range.to).getTime() - new Date(range.from).getTime()) / 86_400_000;
  const inputs = await Promise.all(
    experiment.variants.map(async (v) => {
      const [version, stats, purchases] = await Promise.all([
        quizService().findVersion(v.versionId),
        loadVersionStats(quizId, v.versionId, range),
        loadVersionPurchases(quizId, v.versionId, range),
      ]);
      return {
        key: v.key,
        label: v.label,
        versionNumber: version?.versionNumber ?? null,
        steps: version ? playableSteps(version.document) : [],
        counts: stats.counts,
        purchases,
        mainProductIds: version?.document.offers.flatMap((o) => (o.productId ? [o.productId] : [])) ?? [],
      };
    }),
  );
  return buildExperimentResults(inputs, days);
}
