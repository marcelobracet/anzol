"use server";

import { revalidatePath } from "next/cache";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { converterRascunhos, type LinhaConversao } from "./converter-rascunhos";
import { quizService } from "./server";

// "Tudo em blocos" pelo Studio: o mesmo trabalho do scripts/tudo-em-blocos.ts, com o ambiente do próprio app.
export async function verConversaoAction(): Promise<LinhaConversao[]> {
  await requireStudioUser();
  return converterRascunhos(quizService(), { aplicar: false });
}

export async function aplicarConversaoAction(): Promise<LinhaConversao[]> {
  const { email } = await requireStudioUser();
  const linhas = await converterRascunhos(quizService(), { aplicar: true, autor: email });
  revalidatePath("/studio");
  return linhas;
}
