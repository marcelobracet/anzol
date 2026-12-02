import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

export default async function VersionsPage({
  params,
}: PageProps<"/studio/quizzes/[id]/versions">) {
  await requireStudioUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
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

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8">
      <div>
        <h2 className="text-2xl font-bold">Versões e teste A/B</h2>
        <p className="text-sm text-muted-foreground">
          Cada publicação congela uma versão. “Colocar no ar” volta a publicação
          para ela na hora, sem mexer no rascunho.
        </p>
      </div>
      {quiz.status === "published" && (
        <ExperimentPanel
          quizId={quiz.id}
          versions={versions}
          running={running}
          hosts={hosts}
        />
      )}
      {shown && results && (
        <Card>
          <CardHeader>
            <CardTitle>
              Resultado · {shown.name}{" "}
              {shown.status === "stopped" && (
                <span className="text-sm font-normal text-muted-foreground">
                  (encerrado)
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ExperimentResultsCard results={results} />
            <Link
              href={`/quizzes/${quiz.id}/funnel?exp=${shown.id}`}
              className="mt-3 inline-block text-sm underline-offset-2 hover:underline"
            >
              Ver o fluxo etapa a etapa no Funil
            </Link>
          </CardContent>
        </Card>
      )}
      {versions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhuma versão publicada ainda.
        </p>
      ) : (
        <section className="grid gap-3">
          <h3 className="font-heading font-bold">Versões publicadas</h3>
          <ul className="grid gap-2">
            {versions.map((v) => {
              const live = v.id === quiz.publishedVersionId;
              return (
                <li
                  key={v.id}
                  className={`flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3 ${live ? "border-primary/50 ring-1 ring-primary/20" : ""}`}
                >
                  <div className="grid flex-1">
                    <span className="font-heading font-bold">
                      Versão {v.versionNumber}{" "}
                      {live && <Badge className="ml-1">No ar</Badge>}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {dateFormat.format(new Date(v.createdAt))} · {v.createdBy}
                    </span>
                  </div>
                  <Link
                    href={`/quizzes/${quiz.id}/versions/${v.id}`}
                    className="text-sm underline-offset-2 hover:underline"
                  >
                    Pré-visualizar
                  </Link>
                  <form
                    action={duplicateVersionAction.bind(null, quiz.id, v.id)}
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
                  <form action={restoreToDraftAction.bind(null, quiz.id, v.id)}>
                    <Button type="submit" variant="outline" size="sm">
                      Copiar para o rascunho
                    </Button>
                  </form>
                  {!live && (
                    <form action={rollbackAction.bind(null, quiz.id, v.id)}>
                      <Button type="submit" size="sm">
                        Colocar no ar
                      </Button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
