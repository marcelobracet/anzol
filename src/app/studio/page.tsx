import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { createQuizAction } from "@/features/quiz/actions";
import { QuizMetaForm } from "@/features/quiz/components/quiz-meta-form";
import { quizService } from "@/features/quiz/server";
import { templateService } from "@/features/templates/server";

export default async function StudioHome() {
  await requireStudioUser();
  const [quizzes, templates] = await Promise.all([quizService().list(), templateService().list()]);

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8">
      <section className="grid gap-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Quizzes</h1>
            <p className="text-sm text-muted-foreground">
              {quizzes.length === 0 ? "Nenhum quiz ainda. Crie o primeiro abaixo." : `${quizzes.length} ${quizzes.length === 1 ? "quiz" : "quizzes"}`}
            </p>
          </div>
          <a href="#novo-quiz" className="rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
            Novo quiz
          </a>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {quizzes.map((quiz) => (
            <li key={quiz.id}>
              <Link
                href={`/quizzes/${quiz.id}`}
                className="flex h-full flex-col gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/50 hover:bg-accent/40"
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="font-heading font-bold leading-snug">{quiz.name}</span>
                  <Badge variant={quiz.status === "published" ? "default" : "secondary"} className="shrink-0">
                    {quiz.status === "published" ? "Publicado" : "Rascunho"}
                  </Badge>
                </span>
                <span className="mt-auto text-xs text-muted-foreground">/{quiz.slug} · {quiz.locale} · {quiz.currency}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Card id="novo-quiz" className="scroll-mt-20">
        <CardHeader><CardTitle>Novo quiz</CardTitle></CardHeader>
        <CardContent>
          <QuizMetaForm action={createQuizAction} submitLabel="Criar quiz" templates={templates} />
        </CardContent>
      </Card>
    </div>
  );
}
