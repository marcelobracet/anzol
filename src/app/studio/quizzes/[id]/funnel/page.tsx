import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { buildBreakdown, CUTS, parseCut, type BreakdownRow, type Cut } from "@/features/dashboard/breakdown";
import { BreakdownTable } from "@/features/dashboard/components/breakdown-table";
import { buildEngagement, type Engagement } from "@/features/dashboard/engagement";
import { ExperimentScoreboard } from "@/features/dashboard/components/experiment-scoreboard";
import { FlowChart } from "@/features/dashboard/components/flow-chart";
import { buildLane, type FlowLane } from "@/features/dashboard/flow";
import { buildFunnel } from "@/features/dashboard/funnel";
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
      <h2 className="text-2xl font-bold">Funil</h2>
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

  const link = (patch: Partial<{ range: number; scope: string; exp: string; cut: Cut }>) => {
    const params = new URLSearchParams({ range: String(patch.range ?? query.days), scope: patch.scope ?? query.scope });
    const exp = patch.exp ?? expParam;
    if (exp) params.set("exp", exp);
    const nextCut = patch.cut ?? (sp.cut ? cut : undefined);
    if (nextCut) params.set("cut", nextCut);
    return `?${params}`;
  };
  const chip = (active: boolean) => `rounded-md border px-2.5 py-1 text-sm ${active ? "bg-foreground text-background" : "bg-background hover:bg-muted"}`;

  const summary = [
    ["Visitantes", funnel.summary.visitors.toLocaleString("pt-BR")],
    ["Leads (formulário)", funnel.summary.leads.toLocaleString("pt-BR")],
    ["Cliques no checkout", funnel.summary.checkouts.toLocaleString("pt-BR")],
    ["Compras", funnel.summary.purchases.toLocaleString("pt-BR")],
    ["Conversão", pct(funnel.summary.conversion)],
  ];

  return (
    <div className="mx-auto grid max-w-4xl gap-6 px-4 py-8">
      {header}
      <div className="flex flex-wrap items-center gap-2">
        {[7, 30, 90].map((d) => (
          <Link key={d} href={link({ range: d })} className={chip(query.days === d)}>{d} dias</Link>
        ))}
        <span className="mx-2 h-5 w-px bg-border" />
        <Link href={link({ scope: "current" })} className={chip(query.scope === "current")}>Versão {version.versionNumber}</Link>
        <Link href={link({ scope: "all" })} className={chip(query.scope === "all")}>Todas as versões</Link>
      </div>

      {engagement ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Visitantes", engagement.visitors.toLocaleString("pt-BR"), "Acessaram o funil"],
            ["Leads adquiridos", engagement.interacted.toLocaleString("pt-BR"), "Iniciaram alguma interação com o funil"],
            ["Taxa de interação", pct(engagement.interactionRate), "Visitantes que interagiram com o funil"],
            ["Leads qualificados", engagement.qualified.toLocaleString("pt-BR"), `+50% das etapas · ${pct(engagement.qualifiedRate)} dos visitantes`],
          ].map(([label, value, hint]) => (
            <Card key={label} size="sm">
              <CardContent>
                <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
                <p className="text-3xl font-semibold tabular-nums">{value}</p>
                <p className="text-xs text-muted-foreground">{hint}</p>
              </CardContent>
            </Card>
          ))}
          <p className="col-span-full text-xs text-muted-foreground">
            Fluxos completos (chegaram à última etapa): {engagement.completed.toLocaleString("pt-BR")} · {pct(engagement.completedRate)}.{" "}
            <Link href={`/quizzes/${quiz.id}/responses${link({})}`} className="underline">Ver respostas das pessoas →</Link>
          </p>
        </div>
      ) : (
        <p className="rounded-md border border-warning-border bg-warning-surface p-3 text-sm text-warning">
          Indicadores de interação indisponíveis: aplique a migração <code>0006_answers_engagement.sql</code> no Supabase.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {summary.map(([label, value]) => (
          <Card key={label} size="sm">
            <CardContent>
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-2xl font-semibold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {stats.purchases.revenue.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Receita aprovada:{" "}
          {stats.purchases.revenue
            .map((r) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: r.currency }).format(r.amount))
            .join(" · ")}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{experiment ? `Fluxo do teste A/B · ${experiment.name}` : "Fluxo das pessoas"}</CardTitle>
          {experiments.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {experiments.map((e) => (
                <Link key={e.id} href={link({ exp: e.id })} className={chip(experiment?.id === e.id)}>
                  {e.name}{e.status === "running" ? " · rodando" : ""}
                </Link>
              ))}
              <Link href={link({ exp: "none" })} className={chip(!experiment)}>Sem teste</Link>
            </div>
          )}
        </CardHeader>
        <CardContent className="grid gap-4">
          {experiment && (
            <p className="text-xs text-muted-foreground">
              Período do teste: desde {new Date(experiment.startedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
              {experiment.stoppedAt ? ` até ${new Date(experiment.stoppedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : " (rodando)"}. O filtro de dias acima não se aplica aqui.
            </p>
          )}
          {experiment && <ExperimentScoreboard lanes={lanes} days={expDays} />}
          <FlowChart lanes={lanes} />
          <p className="text-xs text-muted-foreground">Passe o mouse numa barra para ver pessoas, % do início e queda vs a etapa anterior. Em vermelho, quedas de 30% ou mais.</p>
        </CardContent>
      </Card>

      <Card id="cortes" className="scroll-mt-20">
        <CardHeader>
          <CardTitle>Por {CUTS[cut].label.toLowerCase()}</CardTitle>
          <div className="flex flex-wrap items-center gap-2 pt-2" role="group" aria-label="Cortar o funil por">
            {(Object.keys(CUTS) as Cut[]).map((c) => (
              <Link key={c} href={`${link({ cut: c })}#cortes`} scroll={false} className={chip(cut === c)} aria-current={cut === c ? "true" : undefined}>
                {CUTS[c].label}
              </Link>
            ))}
          </div>
        </CardHeader>
        <CardContent className="grid gap-3">
          {breakdown ? (
            <BreakdownTable
              rows={breakdown}
              cutLabel={CUTS[cut].label}
              rowHref={(value) => `/quizzes/${quiz.id}/responses?${new URLSearchParams({ range: String(query.days), scope: query.scope, cut, seg: value })}`}
            />
          ) : (
            <p className="rounded-md border border-warning-border bg-warning-surface p-3 text-sm text-warning">
              Cortes indisponíveis: aplique a migração <code>0011_funil_cortes.sql</code> no Supabase.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Cada sessão conta no grupo do primeiro acesso (UTM do primeiro toque). Compras só aparecem nos cortes de UTM, que vêm junto com a compra. Clique num grupo para ver as respostas só dele.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Etapas (sessões únicas)</CardTitle></CardHeader>
        <CardContent>
          <ol className="grid gap-3">
            {funnel.rows.map((row) => (
              <li key={row.key} className="grid gap-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium">{row.label}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {row.sessions.toLocaleString("pt-BR")} · {pct(row.fromStart)}
                    {row.dropFromPrevious > 0 && <span className="ml-2 text-destructive">−{pct(row.dropFromPrevious)}</span>}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: pct(row.fromStart) }} />
                </div>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
      {retentions.map(({ step, retention }) => (
        <RetentionCard key={step.id} title={step.name} retention={retention} ctaAt={step.cta.showAt} />
      ))}

      <p className="text-xs text-muted-foreground">
        Compras vêm do webhook da Hotmart e são ligadas ao quiz pelo ID do produto da oferta. Eventos de visitantes da UE são medidos aqui mesmo sem consentimento, mas só vão à Meta com ele.
      </p>
    </div>
  );
}
