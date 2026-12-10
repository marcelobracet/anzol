import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { domainService } from "@/features/domains/server";
import { QuizEditor } from "@/features/editor/components/quiz-editor";
import { mcpQuizFlags } from "@/features/mcp/server";
import { quizService } from "@/features/quiz/server";
import { mediaEnv } from "@/lib/env";

// Lê params e dados privados por request.
export const instant = false;

export default async function QuizEditorPage({ params }: PageProps<"/studio/quizzes/[id]">) {
  await requireStudioUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const quiz = await quizService().findById(id);
  if (!quiz || quiz.status === "archived") notFound();

  // Quiz criado pelo MCP deixa de aceitar edição direta na primeira abertura no Studio. Falha aqui não impede o editor.
  await mcpQuizFlags()
    .markOpenedInStudio(id, new Date().toISOString())
    .catch((error: unknown) => console.error("[mcp] marcar aberto no Studio", error));

  const [domains, versions] = await Promise.all([domainService().listForQuiz(id), quizService().listVersions(id)]);
  const nextVersion = Math.max(0, ...versions.map((v) => v.versionNumber)) + 1;
  const live = quiz.status === "published" ? domains[0] : undefined;
  const liveUrl = live ? `https://${live.host}${live.isDefault ? "/" : `/${quiz.slug}`}` : null;

  const media = mediaEnv();
  return (
    <QuizEditor
      quiz={{ id: quiz.id, name: quiz.name, locale: quiz.locale, status: quiz.status, draftDocument: quiz.draftDocument, draftRevision: quiz.draftRevision }}
      nextVersion={nextVersion}
      liveUrl={liveUrl}
      cloudName={media.CLOUDINARY_CLOUD_NAME}
      bunnyHost={media.BUNNY_CDN_HOST}
    />
  );
}
