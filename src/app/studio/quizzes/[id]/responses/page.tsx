import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { Chip, chipClass, Kpi, Notice, ShareBar } from "@/features/dashboard/components/kit";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { CUTS, cutLabel, parseSegment } from "@/features/dashboard/breakdown";
import { answerLabels, buildAnswerReport, buildEngagement } from "@/features/dashboard/engagement";
import { parseFunnelQuery } from "@/features/dashboard/query";
import { loadAnswerStats, loadDepth, loadResponses } from "@/features/dashboard/responses";
import { quizService } from "@/features/quiz/server";
import { playableSteps } from "@/features/runtime/engine";

// Dados privados (respostas e leads) e sempre frescos.
export const instant = false;

const PAGE_SIZE = 50;
const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";

export default async function ResponsesPage({ params, searchParams }: PageProps<"/studio/quizzes/[id]/responses">) {
  await requireStudioUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const quiz = await quizService().findById(id);
  if (!quiz || quiz.status === "archived") notFound();

  await connection();
  const raw = await searchParams;
  const query = parseFunnelQuery(raw, new Date());
  const search = typeof raw.q === "string" ? raw.q.trim().slice(0, 100) : "";
  const page = Math.max(1, Math.min(1000, Number(raw.page) || 1));
  const segment = parseSegment(raw);
  const version = quiz.publishedVersionId ? await quizService().findVersion(quiz.publishedVersionId) : null;

  const header = (
    <div>
      <h2 className="text-2xl font-bold">Respostas</h2>
    </div>
  );
  if (!version) {
    return (
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8">
        {header}
        <p className="text-sm text-muted-foreground">Publique o quiz para começar a receber respostas.</p>
      </div>
    );
  }

  const filter = { versionId: query.scope === "current" ? version.id : null, from: query.from, to: query.to, segment };
  const steps = playableSteps(version.document);
  const data = await Promise.all([
    loadDepth(quiz.id, filter),
    loadAnswerStats(quiz.id, filter),
    loadResponses(quiz.id, filter, { search, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
  ]).catch((error: unknown) => {
    console.error("[responses] indisponível", String(error));
    return null;
  });

  const qs = (patch: Record<string, string | number>) =>
    `?${new URLSearchParams({ range: String(query.days), scope: query.scope, ...(search ? { q: search } : {}), ...(segment ? { cut: segment.cut, seg: segment.value } : {}), ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, String(v)])) })}`;
  const clearSegment = `?${new URLSearchParams({ range: String(query.days), scope: query.scope, ...(search ? { q: search } : {}) })}`;

  if (!data) {
    return (
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8">
        {header}
        <Notice>
          {segment ? (
            <>Filtro por grupo indisponível: aplique a migração <code>0013_respostas_cortes.sql</code> no Supabase. <Link href={clearSegment} className="underline">Ver todas as respostas</Link></>
          ) : (
            <>Respostas indisponíveis: aplique a migração <code>0006_answers_engagement.sql</code> no Supabase. As respostas passam a ser gravadas a partir do deploy desta versão.</>
          )}
        </Notice>
      </div>
    );
  }

  const [depth, answerStats, responses] = data;
  const engagement = buildEngagement(depth, steps.length);
  const report = buildAnswerReport(steps, answerStats.counts, answerStats.answeredByStep);
  const pages = Math.max(1, Math.ceil(responses.total / PAGE_SIZE));

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8">
      {header}

      <div className="flex flex-wrap items-center gap-2">
        {[7, 30, 90].map((d) => (
          <Chip key={d} href={qs({ range: d, page: 1 })} active={query.days === d}>{d} dias</Chip>
        ))}
        <span className="mx-1 h-5 w-px bg-border" />
        <Chip href={qs({ scope: "current", page: 1 })} active={query.scope === "current"}>Versão {version.versionNumber}</Chip>
        <Chip href={qs({ scope: "all", page: 1 })} active={query.scope === "all"}>Todas as versões</Chip>
        <a href={`/api/studio/quizzes/${quiz.id}/responses${qs({})}`} className={`${chipClass(false)} ml-auto`}>Exportar CSV</a>
      </div>
      {segment && <SegmentBanner segment={segment} clearHref={clearSegment} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Visitantes" value={engagement.visitors.toLocaleString("pt-BR")} hint="Acessaram o funil" />
        <Kpi label="Interagiram" value={engagement.interacted.toLocaleString("pt-BR")} hint="Iniciaram alguma interação" />
        <Kpi label="Taxa de interação" value={pct(engagement.interactionRate)} hint="Visitantes que interagiram" />
        <Kpi label="Qualificados" value={engagement.qualified.toLocaleString("pt-BR")} hint="+50% das etapas" />
      </div>

      <section className="grid gap-3">
        <h2 className="font-heading text-lg font-bold">Respostas por pergunta</h2>
        {report.length === 0 && <p className="text-sm text-muted-foreground">Este quiz não tem perguntas.</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {report.map((q) => (
            <div key={q.stepId} className="grid content-start gap-3 rounded-xl border bg-card p-5">
              <div>
                <h3 className="font-heading font-bold leading-snug">{q.title}</h3>
                <p className="text-xs text-muted-foreground">
                  {q.answered.toLocaleString("pt-BR")} responderam{q.multiple ? " · escolha múltipla (a soma passa de 100%)" : ""}
                </p>
              </div>
              <ul className="grid gap-2.5">
                {q.options.map((o) => {
                  const top = o.sessions > 0 && o.sessions === Math.max(...q.options.map((x) => x.sessions));
                  return (
                    <li key={o.id} className="grid gap-1">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className={top ? "font-semibold" : ""}>{o.label}</span>
                        <span className="tabular-nums text-muted-foreground">{o.sessions.toLocaleString("pt-BR")} · {pct(o.share)}</span>
                      </div>
                      <ShareBar share={o.share} strong={top} />
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-heading text-lg font-bold">Pessoas ({responses.total.toLocaleString("pt-BR")})</h2>
          <form className="flex gap-2" action="">
            <input type="hidden" name="range" value={query.days} />
            <input type="hidden" name="scope" value={query.scope} />
            <input
              name="q"
              defaultValue={search}
              placeholder="Pesquisar nome, e-mail ou telefone"
              aria-label="Pesquisar pessoas por nome, e-mail ou telefone"
              type="search"
              className="h-9 w-64 rounded-lg border bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <button className="h-9 rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">Buscar</button>
          </form>
        </div>

        {responses.rows.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhuma resposta no período{search ? " para essa busca" : ""}.</p>
        ) : (
          <ul className="grid gap-2">
            {responses.rows.map((r) => {
              const answers = answerLabels(steps, r.answers);
              const origin = [r.utm.utm_campaign, r.utm.utm_content].filter(Boolean).join(" · ");
              return (
                <li key={r.sessionId} className="rounded-xl border bg-card p-4 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">
                      {r.lead?.name || r.lead?.email || "Anônimo"}
                      {r.lead?.email && r.lead.name && <span className="ml-2 font-normal text-muted-foreground">{r.lead.email}</span>}
                      {r.lead?.phone && <span className="ml-2 font-normal text-muted-foreground">{r.lead.phone}</span>}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {when(r.lastAt)} · {r.stepsViewed}/{steps.length} etapas
                    </span>
                  </div>
                  {origin && <p className="mt-0.5 text-xs text-muted-foreground">Origem: {origin}</p>}
                  {answers.length > 0 ? (
                    <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                      {answers.map((a) => (
                        <div key={a.stepId} className="min-w-0">
                          <dt className="truncate text-xs text-muted-foreground">{a.title}</dt>
                          <dd>{a.labels.join(", ")}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="mt-1 text-xs text-muted-foreground">Sem respostas de perguntas.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {pages > 1 && (
          <div className="flex items-center justify-between text-sm">
            {page > 1 ? <Link href={qs({ page: page - 1 })} className={chipClass(false)}>← Anteriores</Link> : <span />}
            <span className="text-muted-foreground">Página {page} de {pages}</span>
            {page < pages ? <Link href={qs({ page: page + 1 })} className={chipClass(false)}>Próximas →</Link> : <span />}
          </div>
        )}
      </section>

      <p className="text-xs text-muted-foreground">
        Respostas gravadas quando a pessoa avança de uma pergunta (se voltar e mudar, vale a última). Nome, e-mail e telefone vêm do formulário de lead e são dados pessoais: não compartilhe o CSV fora da equipe.
      </p>
    </div>
  );
}

function SegmentBanner({ segment, clearHref }: { segment: { cut: keyof typeof CUTS; value: string }; clearHref: string }) {
  return (
    <p className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-accent px-3 py-2 text-sm text-accent-foreground">
      Só pessoas de <strong>{CUTS[segment.cut].label.toLowerCase()}: {cutLabel(segment.cut, segment.value)}</strong>
      <Link href={clearHref} className="ml-auto underline underline-offset-2">Ver todas</Link>
    </p>
  );
}
