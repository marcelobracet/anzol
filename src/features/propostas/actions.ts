"use server";

import { revalidatePath } from "next/cache";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import type { Result } from "@/features/quiz/types";
import { propostaService } from "./server";
import type { Decisao, Desfeito } from "./service";

// Aceitar, recusar e desfazer são só do Studio: o MCP não tem essas ferramentas. Sem UI ainda (telas depois do desenho).
const ID = /^[0-9a-f-]{36}$/i;
const ITEM = /^[a-z]+(:.{1,64})?$/;
const INVALID = { success: false, error: "Pedido inválido" } as const;

/** `itemIds` omitido = todos os pendentes. */
function selecao(itemIds: string[] | undefined): string[] | "todos" | null {
  if (itemIds === undefined) return "todos";
  const valid = Array.isArray(itemIds) && itemIds.length > 0 && itemIds.length <= 200 && itemIds.every((i) => typeof i === "string" && ITEM.test(i));
  return valid ? itemIds : null;
}

async function decidir(
  propostaId: string,
  itemIds: string[] | undefined,
  run: (email: string, sel: string[] | "todos") => Promise<Result<Decisao>>,
): Promise<Result<Decisao>> {
  const { email } = await requireStudioUser();
  const sel = selecao(itemIds);
  if (!ID.test(propostaId) || !sel) return INVALID;
  const result = await run(email, sel);
  if (result.success) revalidatePath(`/studio/quizzes/${result.data.proposta.quizId}`);
  return result;
}

export async function aceitarItensAction(propostaId: string, itemIds?: string[]): Promise<Result<Decisao>> {
  return decidir(propostaId, itemIds, (email, sel) => propostaService().aceitar(propostaId, sel, email));
}

export async function recusarItensAction(propostaId: string, itemIds?: string[]): Promise<Result<Decisao>> {
  return decidir(propostaId, itemIds, (email, sel) => propostaService().recusar(propostaId, sel, email));
}

export async function desfazerAction(entradaId: string): Promise<Result<Desfeito>> {
  const { email } = await requireStudioUser();
  if (!ID.test(entradaId)) return INVALID;
  const result = await propostaService().desfazer(entradaId, email);
  if (result.success) revalidatePath(`/studio/quizzes/${result.data.quiz.id}`);
  return result;
}
