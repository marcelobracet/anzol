import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { Chip, chipClass, Notice, ShareBar } from "@/features/dashboard/components/kit";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { CUTS, cutLabel, parseSegment } from "@/features/dashboard/breakdown";
import { answerLabels, buildAnswerReport } from "@/features/dashboard/engagement";
import { parseFunnelQuery } from "@/features/dashboard/query";
import type { ResponseRow } from "@/features/dashboard/responses-types";
import { loadAnswerStats, loadResponses } from "@/features/dashboard/responses";
import { quizService } from "@/features/quiz/server";
import { playableSteps } from "@/features/runtime/engine";
import type { Step } from "@/features/steps/schema";

// Dados privados (respostas e leads) e sempre frescos.
export const instant = false;

const PAGE_SIZE = 50;
const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";
const who = (r: ResponseRow) => r.lead?.name || r.lead?.email || "Anônimo";
const originOf = (r: ResponseRow) => [r.utm.utm_source, r.utm.utm_campaign].filter(Boolean).join(" / ") || "direto";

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
  const view = raw.vista === "perguntas" ? "perguntas" : "pessoas";
  const selectedId = typeof raw.r === "string" ? raw.r : null;
  const version = quiz.publishedVersionId ? await quizService().findVersion(quiz.publishedVersionId) : null;

  const title = <h2 className="sr-only">Respostas</h2>;
  if (!version) {
    return (
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8">
        {title}
        <p className="text-sm text-muted-foreground">Publique o quiz para começar a receber respostas.</p>
      </div>
    );
  }

  const filter = { versionId: query.scope === "current" ? version.id : null, from: query.from, to: query.to, segment };
  const steps = playableSteps(version.document);

  const base = {
    range: String(query.days),
    scope: query.scope,
    ...(search ? { q: search } : {}),
    ...(segment ? { cut: segment.cut, seg: segment.value } : {}),
    ...(view === "perguntas" ? { vista: view } : {}),
  };
  const qs = (patch: Record<string, string | number | null>) => {
    const merged: Record<string, string> = { ...base };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete merged[k];
      else merged[k] = String(v);
    }
    return `?${new URLSearchParams(merged)}`;
  };
  const clearSegment = qs({ cut: null, seg: null, page: 1 });

  const data = await (view === "perguntas"
    ? loadAnswerStats(quiz.id, filter).then((stats) => ({ stats, responses: null }))
    : loadResponses(quiz.id, filter, { search, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }).then((responses) => ({ stats: null, responses }))
  ).catch((error: unknown) => {
    console.error("[responses] indisponível", String(error));
    return null;
  });

  const toolbar = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {[7, 30, 90].map((d) => (
          <Chip key={d} href={qs({ range: d, page: 1 })} active={query.days === d}>{d} dias</Chip>
        ))}
        <span className="mx-1 h-5 w-px bg-border" />
        <Chip href={qs({ scope: "current", page: 1 })} active={query.scope === "current"}>Versão {version.versionNumber}</Chip>
        <Chip href={qs({ scope: "all", page: 1 })} active={query.scope === "all"}>Todas as versões</Chip>
        {segment && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-accent py-1 pr-1.5 pl-3 text-sm font-medium text-accent-foreground">
            {CUTS[segment.cut].label}: {cutLabel(segment.cut, segment.value)}
            <Link href={clearSegment} aria-label="Remover filtro de grupo" className="rounded px-1 hover:bg-background/60">×</Link>
          </span>
        )}
        <a href={`/api/studio/quizzes/${quiz.id}/responses${qs({ vista: null, r: null })}`} className={`${chipClass(false)} ml-auto`}>Exportar CSV</a>
      </div>
      <nav className="flex gap-1 border-b" aria-label="Como ver as respostas">
        {(
          [
            ["pessoas", "Pessoas"],
            ["perguntas", "Por pergunta"],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={qs({ vista: key === "pessoas" ? null : key, page: 1, r: null })}
            aria-current={view === key ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${view === key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
    </>
  );

  if (!data) {
    return (
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8">
        {title}
        {toolbar}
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

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-8">
      {title}
      {toolbar}
      {data.stats && <QuestionsView steps={steps} stats={data.stats} />}
      {data.responses && (
        <PeopleView
          rows={data.responses.rows}
          total={data.responses.total}
          page={page}
          steps={steps}
          search={search}
          selectedId={selectedId}
          qs={qs}
          hidden={base}
        />
      )}
      <p className="text-xs text-muted-foreground">
        Respostas gravadas quando a pessoa avança de uma pergunta (se voltar e mudar, vale a última). Nome, e-mail e telefone vêm do formulário de lead e são dados pessoais: não compartilhe o CSV fora da equipe.
      </p>
    </div>
  );
}

function PeopleView({
  rows,
  total,
  page,
  steps,
  search,
  selectedId,
  qs,
  hidden,
}: {
  rows: ResponseRow[];
  total: number;
  page: number;
  steps: Step[];
  search: string;
  selectedId: string | null;
  qs: (patch: Record<string, string | number | null>) => string;
  hidden: Record<string, string>;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const selected = rows.find((r) => r.sessionId === selectedId) ?? rows[0] ?? null;
  const first = (page - 1) * PAGE_SIZE + 1;

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h3 className="font-heading text-lg font-bold">Pessoas ({total.toLocaleString("pt-BR")})</h3>
        <form className="flex items-end gap-2" action="">
          {Object.entries(hidden)
            .filter(([k]) => k !== "q")
            .map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label className="grid gap-1 text-xs text-muted-foreground">
            Buscar respostas
            <input
              name="q"
              defaultValue={search}
              placeholder="Nome, e-mail ou telefone"
              type="search"
              className="h-9 w-64 rounded-lg border bg-card px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </label>
          <button className="h-9 rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">Buscar</button>
        </form>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhuma resposta no período{search ? " para essa busca" : ""}.</p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_clamp(280px,24vw,340px)]">
          <div className="overflow-hidden rounded-2xl border bg-card">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2.5 font-medium">Pessoa</th>
                    <th className="px-3 py-2.5 font-medium">Chegou até</th>
                    <th className="px-3 py-2.5 font-medium">Origem</th>
                    <th className="px-3 py-2.5 font-medium">Última atividade</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const active = r.sessionId === selected?.sessionId;
                    return (
                      <tr key={r.sessionId} className={`border-t ${active ? "bg-accent" : "hover:bg-muted/60"}`}>
                        <td className="px-3 py-2.5">
                          <Link href={`${qs({ r: r.sessionId })}#detalhe`} scroll={false} aria-current={active ? "true" : undefined} className="font-medium hover:underline">
                            {who(r)}
                          </Link>
                          <span className="block text-xs text-muted-foreground">{r.lead ? "Lead" : "Sem cadastro"}</span>
                        </td>
                        <td className="px-3 py-2.5 tabular-nums">{r.stepsViewed}/{steps.length} etapas</td>
                        <td className="max-w-48 truncate px-3 py-2.5 text-muted-foreground">{originOf(r)}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">{when(r.lastAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between gap-3 border-t px-3 py-2.5 text-sm">
              <span className="text-muted-foreground">
                {first}–{first + rows.length - 1} de {total.toLocaleString("pt-BR")}
              </span>
              <span className="flex gap-2">
                {page > 1 && <Link href={qs({ page: page - 1, r: null })} className={chipClass(false)}>← Anteriores</Link>}
                {page < pages && <Link href={qs({ page: page + 1, r: null })} className={chipClass(false)}>Próximas →</Link>}
              </span>
            </div>
          </div>
          {selected && <Detail row={selected} steps={steps} />}
        </div>
      )}
    </section>
  );
}

function Detail({ row, steps }: { row: ResponseRow; steps: Step[] }) {
  const answers = answerLabels(steps, row.answers);
  const utm = [row.utm.utm_source, row.utm.utm_medium, row.utm.utm_campaign, row.utm.utm_content].filter(Boolean).join(" · ");
  return (
    <aside id="detalhe" aria-label="Detalhe da resposta" className="grid scroll-mt-20 gap-4 rounded-2xl border bg-card p-5 lg:sticky lg:top-4">
      <div className="grid gap-1">
        <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Resposta</span>
        <h3 className="font-heading text-lg leading-snug font-bold break-words">{who(row)}</h3>
        {(row.lead?.email || row.lead?.phone) && (
          <p className="text-sm break-words text-muted-foreground">{[row.lead?.name ? row.lead.email : null, row.lead?.phone].filter(Boolean).join(" · ")}</p>
        )}
      </div>
      {answers.length > 0 ? (
        <dl className="grid gap-3">
          {answers.map((a) => (
            <div key={a.stepId}>
              <dt className="text-xs text-muted-foreground">{a.title}</dt>
              <dd className="font-medium">{a.labels.join(", ")}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">Sem respostas de perguntas.</p>
      )}
      <p className="border-t pt-3 text-xs text-muted-foreground">
        {row.stepsViewed}/{steps.length} etapas · começou {when(row.startedAt)}
        {utm && <> · {utm}</>}
      </p>
    </aside>
  );
}

function QuestionsView({ steps, stats }: { steps: Step[]; stats: Awaited<ReturnType<typeof loadAnswerStats>> }) {
  const report = buildAnswerReport(steps, stats.counts, stats.answeredByStep);
  if (report.length === 0) return <p className="text-sm text-muted-foreground">Este quiz não tem perguntas.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {report.map((q) => (
        <div key={q.stepId} className="grid content-start gap-3 rounded-2xl border bg-card p-5">
          <div>
            <h3 className="font-heading leading-snug font-bold">{q.title}</h3>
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
                    <span className="text-muted-foreground tabular-nums">{o.sessions.toLocaleString("pt-BR")} · {pct(o.share)}</span>
                  </div>
                  <ShareBar share={o.share} strong={top} />
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
