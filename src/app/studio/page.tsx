import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { loadFunnelStats } from "@/features/dashboard/stats";
import { experimentRepository } from "@/features/experiments/server";
import { createQuizAction } from "@/features/quiz/actions";
import { QuizMetaForm } from "@/features/quiz/components/quiz-meta-form";
import { quizService } from "@/features/quiz/server";
import { templateService } from "@/features/templates/server";
import { cn } from "@/lib/utils";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const FILTERS = [
  { key: "todos", label: "Todos" },
  { key: "publicados", label: "Publicados" },
  { key: "rascunhos", label: "Rascunhos" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const DAY = 86_400_000;

async function quizNumbers(quizId: string) {
  const to = new Date();
  const from = new Date(to.getTime() - 30 * DAY);
  const [stats, experiments] = await Promise.all([
    loadFunnelStats(quizId, {
      versionId: null,
      from: from.toISOString(),
      to: to.toISOString(),
    }),
    experimentRepository().list(quizId),
  ]);
  // Visitantes: a etapa mais vista (normalmente a primeira).
  const visitors = Math.max(
    0,
    ...stats.counts
      .filter((c) => c.type === "step_view")
      .map((c) => c.sessions),
  );
  const latest = experiments[0];
  const ab = !latest
    ? "Nenhum"
    : latest.status === "running"
      ? "Rodando"
      : "Encerrado";
  return { visitors, purchases: stats.purchases.count, ab };
}

function hrefWith(params: { estado?: FilterKey; q?: string; novo?: boolean }) {
  const search = new URLSearchParams();
  if (params.estado && params.estado !== "todos")
    search.set("estado", params.estado);
  if (params.q) search.set("q", params.q);
  if (params.novo) search.set("novo", "1");
  const s = search.toString();
  return s ? `/?${s}#novo-quiz` : "/";
}

export default async function StudioHome({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireStudioUser();
  const params = await searchParams;
  const estado = (FILTERS.find((f) => f.key === params.estado)?.key ??
    "todos") as FilterKey;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const showForm = params.novo === "1";

  const [quizzes, templates] = await Promise.all([
    quizService().list(),
    showForm ? templateService().list() : Promise.resolve([]),
  ]);
  const published = quizzes.filter((quiz) => quiz.status === "published");
  const counts: Record<FilterKey, number> = {
    todos: quizzes.length,
    publicados: published.length,
    rascunhos: quizzes.length - published.length,
  };

  const needle = q.toLowerCase();
  const visible = quizzes.filter(
    (quiz) =>
      (estado === "todos" ||
        (estado === "publicados") === (quiz.status === "published")) &&
      (!needle ||
        quiz.name.toLowerCase().includes(needle) ||
        quiz.slug.includes(needle.replace(/^\//, ""))),
  );
  const numbers = new Map(
    await Promise.all(
      visible
        .filter((quiz) => quiz.status === "published")
        .map(async (quiz) => [quiz.id, await quizNumbers(quiz.id)] as const),
    ),
  );

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-8">
      <div className="flex flex-wrap items-end gap-4">
        <div className="grow">
          <h1 className="font-heading text-2xl font-bold">Quizzes</h1>
          <p className="text-sm text-muted-foreground">
            {quizzes.length === 0
              ? "Nenhum quiz ainda."
              : `${quizzes.length} ${quizzes.length === 1 ? "quiz" : "quizzes"} · ${published.length} ${published.length === 1 ? "publicado" : "publicados"} · números dos últimos 30 dias`}
          </p>
        </div>
        <form action="/" className="grid gap-1 text-xs text-muted-foreground">
          {estado !== "todos" && (
            <input type="hidden" name="estado" value={estado} />
          )}
          <label htmlFor="busca-quiz">Buscar quiz</label>
          <input
            id="busca-quiz"
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Nome ou /slug"
            className="h-9 w-60 rounded-lg border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </form>
        <Link
          href="/importar"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border bg-card px-3.5 text-sm font-semibold hover:bg-muted"
        >
          Importar funil
        </Link>
        <Link
          href={hrefWith({ novo: true })}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          <span aria-hidden="true">+</span> Novo quiz
        </Link>
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Filtrar por estado">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={hrefWith({ estado: f.key, q })}
            aria-current={estado === f.key ? "true" : undefined}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm font-medium",
              estado === f.key
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {f.label} · {counts[f.key]}
          </Link>
        ))}
      </nav>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((quiz) => {
          const n = numbers.get(quiz.id);
          return (
            <li key={quiz.id}>
              <Link
                href={`/quizzes/${quiz.id}`}
                className="flex h-full flex-col gap-4 rounded-2xl border bg-card p-5 transition-colors hover:border-primary/50"
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="grid gap-1">
                    <span className="font-heading font-bold leading-snug">
                      {quiz.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      /{quiz.slug} · {quiz.locale} · {quiz.currency}
                    </span>
                  </span>
                  <Badge
                    variant={
                      quiz.status === "published" ? "default" : "secondary"
                    }
                    className="shrink-0"
                  >
                    {quiz.status === "published" ? "Publicado" : "Rascunho"}
                  </Badge>
                </span>
                {n ? (
                  <dl className="mt-auto grid grid-cols-3 gap-3 border-t pt-4">
                    {[
                      ["Visitantes", n.visitors],
                      ["Compras", n.purchases],
                      ["Teste A/B", n.ab],
                    ].map(([label, value]) => (
                      <div key={label} className="grid gap-0.5">
                        <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {label}
                        </dt>
                        <dd
                          className={cn(
                            "tabular-nums",
                            typeof value === "number"
                              ? "font-heading text-xl font-bold"
                              : "pt-1 text-sm font-medium",
                          )}
                        >
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <span className="mt-auto border-t pt-4 text-sm text-muted-foreground">
                    Ainda não publicado: os números aparecem depois da primeira
                    publicação.
                  </span>
                )}
              </Link>
            </li>
          );
        })}
        {!showForm && (
          <li>
            <Link
              href={hrefWith({ novo: true })}
              className="flex h-full min-h-36 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed p-5 text-muted-foreground hover:border-primary/50 hover:text-foreground"
            >
              <span aria-hidden="true" className="text-xl">
                +
              </span>
              <span className="font-semibold text-foreground">Novo quiz</span>
              <span className="text-xs">
                Em branco ou a partir de um template
              </span>
            </Link>
          </li>
        )}
      </ul>
      {visible.length === 0 && quizzes.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Nenhum quiz encontrado com esse filtro.
        </p>
      )}

      {showForm && (
        <Card id="novo-quiz" className="scroll-mt-20">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>Novo quiz</CardTitle>
              <Link
                href={hrefWith({ estado, q })}
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                Cancelar
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            <QuizMetaForm
              action={createQuizAction}
              submitLabel="Criar quiz"
              templates={templates}
              defaultTemplateId={
                typeof params.template === "string" &&
                templates.some((t) => t.id === params.template)
                  ? params.template
                  : undefined
              }
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
