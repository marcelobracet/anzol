import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { buildBreakdown, CUTS, parseCut, type BreakdownRow, type Cut } from "@/features/dashboard/breakdown";
import { BreakdownTable } from "@/features/dashboard/components/breakdown-table";
import { buildEngagement, type Engagement } from "@/features/dashboard/engagement";
import { ExperimentScoreboard } from "@/features/dashboard/components/experiment-scoreboard";
import { FlowChart } from "@/features/dashboard/components/flow-chart";
import { buildLane, compactRows, type FlowLane } from "@/features/dashboard/flow";
import { biggestDrops, buildFunnel } from "@/features/dashboard/funnel";
import { Chip, Kpi, Notice, Panel } from "@/features/dashboard/components/kit";
import { experimentService } from "@/features/experiments/server";
import type { Experiment } from "@/features/experiments/schema";
import { parseFunnelQuery } from "@/features/dashboard/query";
import { RetentionCard } from "@/features/dashboard/components/retention-card";
import { buildRetention } from "@/features/dashboard/retention";
import { loadDepth } from "@/features/dashboard/responses";
import { loadBreakdown, loadFunnelStats, loadRetentionStats, loadVersionStats } from "@/features/dashboard/stats";
import { quizService } from "@/features/quiz/server";
import { playableSteps } from "@/features/runtime/engine";

// Dados privados e sempre frescos.
export const instant = false;

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;

export default async function FunnelPage({ params, searchParams }: PageProps<"/studio/quizzes/[id]/funnel">) {
  await requireStudioUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const quiz = await quizService().findById(id);
  if (!quiz || quiz.status === "archived") notFound();

  await connection(); // o período depende da hora atual: sempre no request
  const sp = await searchParams;
  const now = new Date();
  const query = parseFunnelQuery(sp, now);
  const version = quiz.publishedVersionId ? await quizService().findVersion(quiz.publishedVersionId) : null;

  const header = (
    <div>
      <h2 className="sr-only">Funil</h2>
    </div>
  );

  if (!version) {
    return (
      <div className="mx-auto grid max-w-4xl gap-6 px-4 py-8">
        {header}
        <p className="text-sm text-muted-foreground">Publique o quiz para começar a medir o funil.</p>
      </div>
    );
  }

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
  const retentions = steps.flatMap((s) =>
    s.type === "vsl"
      ? [{ step: s, retention: buildRetention(retentionStats[s.id] ?? [], { views: vslViews(s.id), ctaAt: s.cta.showAt }) }]
      : [],
  );
  // Teste A/B: o escolhido em ?exp=, senão o que está rodando. ?exp=none mostra só o fluxo do período.
  const experiments: Experiment[] = await experimentService().list(quiz.id).catch(() => []);
  const expParam = typeof sp.exp === "string" ? sp.exp : undefined;
  const experiment = expParam === "none" ? null : (experiments.find((e) => e.id === expParam) ?? experiments.find((e) => e.status === "running") ?? null);
  const expRange = experiment ? { from: experiment.startedAt, to: experiment.stoppedAt ?? now.toISOString() } : null;
  const expDays = expRange ? (new Date(expRange.to).getTime() - new Date(expRange.from).getTime()) / 86_400_000 : 0;
  const lanes: FlowLane[] = experiment && expRange
    ? await Promise.all(
        experiment.variants.map(async (v) => {
          const [ver, st] = await Promise.all([quizService().findVersion(v.versionId), loadVersionStats(quiz.id, v.versionId, expRange)]);
          return buildLane({ key: v.key, label: v.label, versionNumber: ver?.versionNumber ?? null, steps: ver ? playableSteps(ver.document) : [], counts: st.counts, purchases: st.purchases });
        }),
      )
    : [buildLane({ key: "all", label: query.scope === "current" ? `Versão ${version.versionNumber}` : "Todas as versões", versionNumber: null, steps, counts: stats.counts, purchases: stats.purchases })];

  // Funil por corte (?cut=). Sem a migração 0011 a seção mostra o aviso e o resto segue.
  const cut: Cut = parseCut(sp.cut) ?? "device";
  const breakdown: BreakdownRow[] | null = await loadBreakdown(quiz.id, filter, cut).then(
    ({ counts, purchases }) => buildBreakdown(cut, steps, counts, purchases),
    (error: unknown) => {
      console.error("[funnel] cortes indisponíveis", String(error));
      return null;
    },
  );

  // Sem teste A/B e com muitas etapas, o fluxo abre enxuto; ?fluxo=todas mostra cada etapa.
  const allSteps = sp.fluxo === "todas";
  const compact = lanes.length === 1 && !experiment && funnel.rows.length > 12 && !allSteps;
  const shownLanes = compact ? [{ ...lanes[0], rows: compactRows(lanes[0].rows) }] : lanes;
  const stepNumber = new Map(steps.map((s, i) => [s.id, i + 1]));

  const link = (patch: Partial<{ range: number; scope: string; exp: string; cut: Cut }>) => {
    const params = new URLSearchParams({ range: String(patch.range ?? query.days), scope: patch.scope ?? query.scope });
    const exp = patch.exp ?? expParam;
    if (exp) params.set("exp", exp);
    const nextCut = patch.cut ?? (sp.cut ? cut : undefined);
    if (nextCut) params.set("cut", nextCut);
    return `?${params}`;
  };
  const money = stats.purchases.revenue.map((r) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: r.currency }).format(r.amount)).join(" · ");
  const ofVisitors = (n: number) => `${pct(funnel.summary.visitors ? n / funnel.summary.visitors : 0)} dos visitantes`;
  const drops = biggestDrops(funnel.rows);
  const nf = (n: number) => n.toLocaleString("pt-BR");
  const tz = { timeZone: "America/Sao_Paulo" } as const;

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8">
      {header}
      <div className="flex flex-wrap items-center gap-2">
        {[7, 30, 90].map((d) => (
          <Chip key={d} href={link({ range: d })} active={query.days === d}>{d} dias</Chip>
        ))}
        <span className="mx-1 h-5 w-px bg-border" />
        <Chip href={link({ scope: "current" })} active={query.scope === "current"}>Versão {version.versionNumber}</Chip>
        <Chip href={link({ scope: "all" })} active={query.scope === "all"}>Todas as versões</Chip>
        <Link href={`/quizzes/${quiz.id}/responses${link({})}`} className="ml-auto text-sm font-medium text-primary underline-offset-2 hover:underline">
          Ver respostas →
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Kpi label="Visitantes" value={nf(funnel.summary.visitors)} hint="Abriram a primeira etapa" />
        {engagement ? (
          <>
            <Kpi label="Interagiram" value={nf(engagement.interacted)} hint={`${pct(engagement.interactionRate)} dos visitantes`} />
            <Kpi label="Qualificados" value={nf(engagement.qualified)} hint={`+50% das etapas · ${pct(engagement.qualifiedRate)}`} />
          </>
        ) : (
          <Kpi label="Leads (formulário)" value={nf(funnel.summary.leads)} hint={ofVisitors(funnel.summary.leads)} />
        )}
        <Kpi label="Checkout" value={nf(funnel.summary.checkouts)} hint={ofVisitors(funnel.summary.checkouts)} />
        <Kpi label="Compras" value={nf(funnel.summary.purchases)} hint={<>{pct(funnel.summary.conversion)} de conversão{money && <> · <span className="font-semibold text-foreground">{money}</span></>}</>} tone="money" className="col-span-2 lg:col-span-1" />
      </div>
      {engagement ? (
        <p className="-mt-3 text-xs text-muted-foreground">
          Chegaram à última etapa: {nf(engagement.completed)} · {pct(engagement.completedRate)}. Leads do formulário: {nf(funnel.summary.leads)}.
        </p>
      ) : (
        <Notice>Indicadores de interação indisponíveis: aplique a migração <code>0006_answers_engagement.sql</code> no Supabase.</Notice>
      )}

      {drops.length > 0 && (
        <Panel title="Onde as pessoas saem" description="As etapas que mais perdem gente em relação à anterior.">
          <ol className="grid gap-3 lg:grid-cols-3">
            {drops.map((d, i) => (
              <li key={d.key} className="grid content-start gap-1 rounded-lg border p-3">
                <span className="text-xs font-semibold text-muted-foreground">
                  #{i + 1} · {stepNumber.has(d.key) ? `etapa ${stepNumber.get(d.key)}` : "checkout"}
                </span>
                <span className="font-medium leading-snug">{d.label}</span>
                <span className="text-sm tabular-nums">
                  <span className="font-semibold text-destructive">−{nf(d.lost)} pessoas</span>
                  <span className="text-muted-foreground"> · {pct(d.drop)} de queda</span>
                </span>
                <span className="truncate text-xs text-muted-foreground">depois de “{d.from}”</span>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      <Panel
        id="fluxo"
        title={experiment ? `Fluxo do teste A/B · ${experiment.name}` : "Fluxo das pessoas"}
        description={
          experiment
            ? `Desde ${new Date(experiment.startedAt).toLocaleString("pt-BR", tz)}${experiment.stoppedAt ? ` até ${new Date(experiment.stoppedAt).toLocaleString("pt-BR", tz)}` : " (rodando)"}. O filtro de dias não se aplica aqui.`
            : compact ? "Quantas pessoas chegaram a cada etapa. Sequências sem queda grande (menos de 10%) ficam recolhidas." : "Quantas pessoas chegaram a cada etapa, até o checkout e a compra."
        }
        actions={
          experiments.length > 0 && (
            <>
              {experiments.map((e) => (
                <Chip key={e.id} href={link({ exp: e.id })} active={experiment?.id === e.id}>
                  {e.name}{e.status === "running" ? " · rodando" : ""}
                </Chip>
              ))}
              <Chip href={link({ exp: "none" })} active={!experiment}>Sem teste</Chip>
            </>
          )
        }
      >
        {experiment && <ExperimentScoreboard lanes={lanes} days={expDays} />}
        <div className={!compact && funnel.rows.length > 18 ? "max-h-[36rem] overflow-y-auto pr-1" : ""}>
          <FlowChart lanes={shownLanes} numbered={!compact} />
        </div>
        {lanes.length === 1 && !experiment && funnel.rows.length > 12 && (
          <Link href={`${link({})}${allSteps ? "" : "&fluxo=todas"}#fluxo`} scroll={false} className="justify-self-start text-sm font-medium text-primary underline-offset-2 hover:underline">
            {allSteps ? "Recolher etapas sem queda grande" : `Mostrar as ${steps.length} etapas`}
          </Link>
        )}
        <p className="text-xs text-muted-foreground">Passe o mouse numa barra para ver pessoas, % do início e queda vs a etapa anterior. Em vermelho, quedas de 30% ou mais.</p>
      </Panel>

      <Panel
        id="cortes"
        title={`Por ${CUTS[cut].label.toLowerCase()}`}
        description="Clique num grupo para ver as respostas só dele."
        actions={(Object.keys(CUTS) as Cut[]).map((c) => (
          <Chip key={c} href={`${link({ cut: c })}#cortes`} scroll={false} active={cut === c}>{CUTS[c].label}</Chip>
        ))}
      >
        {breakdown ? (
          <BreakdownTable
            rows={breakdown}
            cutLabel={CUTS[cut].label}
            rowHref={(value) => `/quizzes/${quiz.id}/responses?${new URLSearchParams({ range: String(query.days), scope: query.scope, cut, seg: value })}`}
          />
        ) : (
          <Notice>Cortes indisponíveis: aplique a migração <code>0011_funil_cortes.sql</code> no Supabase.</Notice>
        )}
        <p className="text-xs text-muted-foreground">
          Cada sessão conta no grupo do primeiro acesso (UTM do primeiro toque). Compras só aparecem nos cortes de UTM, que vêm junto com a compra.
        </p>
      </Panel>

      {retentions.map(({ step, retention }) => (
        <RetentionCard key={step.id} title={step.name} retention={retention} ctaAt={step.cta.showAt} />
      ))}

      <p className="text-xs text-muted-foreground">
        Compras vêm do webhook da Hotmart e são ligadas ao quiz pelo ID do produto da oferta. Eventos de visitantes da UE são medidos aqui mesmo sem consentimento, mas só vão à Meta com ele.
      </p>
    </div>
  );
}
