import { notFound } from "next/navigation";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { quizService } from "@/features/quiz/server";
import { QuizTabs } from "@/features/studio-nav/quiz-tabs";

// Lê params e dados privados por request.
export const instant = false;

// Cabeçalho comum das telas de um quiz: nome, situação e abas.
export default async function QuizLayout({ children, params }: LayoutProps<"/studio/quizzes/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const quiz = await quizService().findById(id);
  if (!quiz || quiz.status === "archived") notFound();

  return (
    <>
      <div className="border-b bg-background px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 pt-3">
          <h1 className="truncate text-base font-bold">{quiz.name}</h1>
          <Badge variant={quiz.status === "published" ? "default" : "secondary"} className="shrink-0">
            {quiz.status === "published" ? "Publicado" : "Rascunho"}
          </Badge>
        </div>
        <QuizTabs quizId={quiz.id} />
      </div>
      {children}
    </>
  );
}
