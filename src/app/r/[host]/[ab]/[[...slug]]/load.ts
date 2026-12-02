import "server-only";
import { notFound } from "next/navigation";
import { loadQuizForVisitor } from "@/features/runtime/load-published";
import { parseRuntimePath } from "@/features/runtime/runtime-path";

// [ab] é o token do visitante posto pelo proxy (balde fixo ou variante forçada). Sem teste rodando, é ignorado.
export async function quizFromParams(params: Promise<{ host: string; ab: string; slug?: string[] }>) {
  const { host, ab, slug } = await params;
  const path = parseRuntimePath(host, slug);
  if (!path) notFound();
  const quiz = await loadQuizForVisitor(path.host, path.slug, ab);
  if (!quiz) notFound();
  return quiz;
}
