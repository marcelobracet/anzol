import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { ExperimentResultsCard } from "@/features/dashboard/components/experiment-results-card";
import {
  buildExperimentResults,
  type ExperimentResults,
} from "@/features/dashboard/experiment-results";
import {
  loadVersionPurchases,
  loadVersionStats,
} from "@/features/dashboard/stats";
import { domainService } from "@/features/domains/server";
import { ExperimentPanel } from "@/features/experiments/components/experiment-panel";
import { experimentService } from "@/features/experiments/server";
import type { Experiment } from "@/features/experiments/schema";
import { quizService } from "@/features/quiz/server";
import { playableSteps } from "@/features/runtime/engine";
import {
  duplicateVersionAction,
  restoreToDraftAction,
  rollbackAction,
} from "@/features/versions/actions";

export const instant = false;

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

const VERSIONS_SHOWN = 5;

// Resultado do teste rodando ou, sem ele, do último encerrado. Erros não derrubam a tela de versões.
async function loadResults(
  quizId: string,
  experiment: Experiment,
): Promise<ExperimentResults | null> {
  const range = {
    from: experiment.startedAt,
    to: experiment.stoppedAt ?? new Date().toISOString(),
  };
  const days =
    (new Date(range.to).getTime() - new Date(range.from).getTime()) /
    86_400_000;
  try {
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
          mainProductIds:
            version?.document.offers.flatMap((o) =>
              o.productId ? [o.productId] : [],
            ) ?? [],
        };
      }),
    );
    return buildExperimentResults(inputs, days);
  } catch (error) {
    console.error(
      "[versions] resultado do experimento indisponível",
      String(error),
    );
    return null;
  }
}

// Visitantes e compras de cada versão desde que foi criada. Só para as versões mais recentes.
async function versionNumbers(quizId: string, versionId: string, from: string) {
  try {
    const stats = await loadVersionStats(quizId, versionId, {
      from,
      to: new Date().toISOString(),
    });
    const visitors = Math.max(
      0,
      ...stats.counts
        .filter((c) => c.type === "step_view")
        .map((c) => c.sessions),
    );
    return { visitors, purchases: stats.purchases.count };
  } catch {
    return null;
  }
}

export default async function VersionsPage({
  params,
  searchParams,
}: PageProps<"/studio/quizzes/[id]/versions">) {
  await requireStudioUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const sp = await searchParams;
  const quiz = await quizService().findById(id);
  if (!quiz || quiz.status === "archived") notFound();
  const [versions, running, hosts, experiments] = await Promise.all([
    quizService().listVersions(id),
    experimentService().running(id),
    domainService().hostsForQuiz(id),
    experimentService()
      .list(id)
      .catch((): Experiment[] => []),
  ]);
  const shown =
    running ?? experiments.find((e) => e.status === "stopped") ?? null;
  const results = shown ? await loadResults(id, shown) : null;
  const showAll = sp.versoes === "todas";
  const listed = showAll ? versions : versions.slice(0, VERSIONS_SHOWN);
  const numbers = new Map(
    await Promise.all(
      versions
        .slice(0, VERSIONS_SHOWN)
        .map(
          async (v) =>
            [v.id, await versionNumbers(id, v.id, v.createdAt)] as const,
        ),
    ),
  );
  const newTest = sp.teste === "novo";
  const canTest = quiz.status === "published" && versions.length >= 2;
  const period = shown
    ? `${dateFormat.format(new Date(shown.startedAt))}${shown.stoppedAt ? ` até ${dateFormat.format(new Date(shown.stoppedAt))}` : " · rodando"}`
    : "";
  const nf = (n: number) => n.toLocaleString("pt-BR");

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8">
      <h2 className="sr-only">Versões e teste A/B</h2>

      {shown && (
        <section className="grid gap-4 rounded-2xl border border-l-4 border-l-primary bg-card p-5">
          <div className="flex flex-wrap items-start gap-3">
            <div className="grid grow gap-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Teste A/B
              </span>
              <h3 className="font-heading text-lg font-bold">{shown.name}</h3>
              <p className="text-sm text-muted-foreground">
                {shown.variants.map((v) => v.key).join(" contra ")} · {period}
              </p>
            </div>
            <Badge variant={running ? "default" : "secondary"}>
              {running ? "Rodando" : "Encerrado"}
            </Badge>
          </div>
          {results ? (
            <ExperimentResultsCard results={results} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Resultado indisponível agora.
            </p>
          )}
          {running && (
            <ExperimentPanel
              quizId={quiz.id}
              versions={versions}
              running={running}
              hosts={hosts}
              embedded
            />
          )}
          <div className="flex flex-wrap items-center gap-3">
            {!running && canTest && !newTest && (
              <Link
                href="?teste=novo#novo-teste"
                className="inline-flex h-9 items-center rounded-xl bg-primary px-3.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Novo teste A/B
              </Link>
            )}
            <Link
              href={`/quizzes/${quiz.id}/funnel?exp=${shown.id}`}
              className="text-sm font-medium text-primary underline-offset-2 hover:underline"
            >
              Ver o fluxo etapa a etapa no Funil
            </Link>
          </div>
        </section>
      )}

      {canTest && !running && (!shown || newTest) && (
        <section
          id="novo-teste"
          className="grid scroll-mt-20 gap-3 rounded-2xl border bg-card p-5"
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-heading font-bold">Novo teste A/B</h3>
            {shown && (
              <Link
                href="?"
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                Cancelar
              </Link>
            )}
          </div>
          <ExperimentPanel
            quizId={quiz.id}
            versions={versions}
            running={null}
            hosts={hosts}
            embedded
          />
        </section>
      )}

      {versions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhuma versão publicada ainda.
        </p>
      ) : (
        <section className="grid gap-4 rounded-2xl border bg-card p-5">
          <div>
            <h3 className="font-heading text-lg font-bold">
              Versões publicadas
            </h3>
            <p className="text-sm text-muted-foreground">
              Cada publicação congela uma versão. “Colocar no ar” volta a
              publicação para ela na hora, sem mexer no rascunho.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Versão</th>
                  <th className="py-2 pr-3 font-medium">Publicada</th>
                  <th className="py-2 pr-3 text-right font-medium">
                    Visitantes
                  </th>
                  <th className="py-2 pr-3 text-right font-medium">Compras</th>
                  <th className="py-2 font-medium">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {listed.map((v) => {
                  const live = v.id === quiz.publishedVersionId;
                  const n = numbers.get(v.id);
                  return (
                    <tr key={v.id} className="border-t align-middle">
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <span className="font-heading font-bold">
                          v{v.versionNumber}
                        </span>
                        {live && <Badge className="ml-2">No ar</Badge>}
                      </td>
                      <td className="py-3 pr-3">
                        <span className="whitespace-nowrap">
                          {dateFormat.format(new Date(v.createdAt))}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {v.createdBy}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-right tabular-nums">
                        {n ? nf(n.visitors) : "—"}
                      </td>
                      <td className="py-3 pr-3 text-right tabular-nums">
                        {n ? nf(n.purchases) : "—"}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                          <Link
                            href={`/quizzes/${quiz.id}/versions/${v.id}`}
                            className="text-sm underline-offset-2 hover:underline"
                          >
                            Pré-visualizar
                          </Link>
                          <form
                            action={duplicateVersionAction.bind(
                              null,
                              quiz.id,
                              v.id,
                            )}
                          >
                            <Button
                              type="submit"
                              variant="outline"
                              size="sm"
                              title="Cria a próxima versão igual a esta, sem mudar a que está no ar"
                            >
                              Duplicar
                            </Button>
                          </form>
                          <form
                            action={restoreToDraftAction.bind(
                              null,
                              quiz.id,
                              v.id,
                            )}
                          >
                            <Button type="submit" variant="outline" size="sm">
                              Copiar para o rascunho
                            </Button>
                          </form>
                          {!live && (
                            <form
                              action={rollbackAction.bind(null, quiz.id, v.id)}
                            >
                              <Button type="submit" size="sm">
                                Colocar no ar
                              </Button>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {versions.length > VERSIONS_SHOWN && (
            <Link
              href={showAll ? "?" : "?versoes=todas"}
              className="justify-self-start text-sm font-medium text-primary underline-offset-2 hover:underline"
            >
              {showAll
                ? "Mostrar só as recentes"
                : `Mostrar as ${versions.length} versões`}
            </Link>
          )}
          <p className="text-xs text-muted-foreground">
            Visitantes e compras desde a publicação de cada versão, nas{" "}
            {VERSIONS_SHOWN} mais recentes.
          </p>
        </section>
      )}
    </div>
  );
}
