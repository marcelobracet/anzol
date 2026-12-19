import type { Metadata } from "next";
import { QuizPlayer } from "@/features/runtime/components/quiz-player";
import { playableSteps } from "@/features/runtime/engine";
import { interactiveOf, titleOf } from "@/features/steps/interactive";
import { mediaEnv } from "@/lib/env";
import { quizFromParams } from "./load";

export async function generateMetadata({ params }: PageProps<"/r/[host]/[ab]/[[...slug]]">): Promise<Metadata> {
  const quiz = await quizFromParams(params);
  const first = playableSteps(quiz.document)[0];
  // Blocos antigos mostram o slug, como antes; com interativo ou Botão, o título do bloco.
  const newBlocks = first?.type === "blocks" && (interactiveOf(first) || first.blocks.some((b) => b.type === "button"));
  const title = first && "title" in first ? first.title : newBlocks ? (titleOf(first) ?? quiz.slug) : quiz.slug;
  // Página de anúncio: fora dos buscadores.
  return { title, robots: { index: false, follow: false } };
}

export default async function QuizPage({ params }: PageProps<"/r/[host]/[ab]/[[...slug]]">) {
  const quiz = await quizFromParams(params);
  const { slug } = await params;
  const media = mediaEnv();
  const purchasesEndpoint = slug?.[0] ? `/api/t/purchases?slug=${encodeURIComponent(slug[0])}` : "/api/t/purchases";
  return (
    <QuizPlayer
      document={quiz.document}
      locale={quiz.locale}
      cloudName={media.CLOUDINARY_CLOUD_NAME}
      bunnyHost={media.BUNNY_CDN_HOST}
      purchasesEndpoint={purchasesEndpoint}
      tracking={{ slug: slug?.[0] ?? null, versionId: quiz.versionId, abVariant: quiz.variant?.key }}
    />
  );
}
