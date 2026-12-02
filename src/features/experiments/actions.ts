"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { revalidateQuizRuntime } from "@/features/runtime/revalidate-quiz";
import { experimentService } from "./server";

// Lê o formulário da página de versões: nome + até 3 variantes (A, B, C opcional).
function readInput(form: FormData) {
  const variants = ["A", "B", "C"].flatMap((key) => {
    const versionId = String(form.get(`version${key}`) ?? "");
    if (!versionId) return [];
    return [{
      key,
      versionId,
      weight: Number(form.get(`weight${key}`) ?? 50),
      label: String(form.get(`label${key}`) ?? "").trim() || `Variante ${key}`,
    }];
  });
  return { name: String(form.get("name") ?? "").trim(), variants };
}

async function done(quizId: string) {
  await revalidateQuizRuntime(quizId);
  revalidatePath(`/studio/quizzes/${quizId}/versions`);
  // A URL pública do Studio não tem /studio (o proxy reescreve); redirecionar garante a tela atualizada.
  redirect(`/quizzes/${quizId}/versions`);
}

export async function startExperimentAction(quizId: string, form: FormData): Promise<void> {
  await requireStudioUser();
  const result = await experimentService().start(quizId, readInput(form));
  if (!result.success) throw new Error(result.error);
  await done(quizId);
}

export async function stopExperimentAction(quizId: string, winnerVersionId: string | null): Promise<void> {
  await requireStudioUser();
  const result = await experimentService().stop(quizId, winnerVersionId);
  if (!result.success) throw new Error(result.error);
  await done(quizId);
}
