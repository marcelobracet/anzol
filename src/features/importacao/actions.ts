"use server";

import { revalidatePath } from "next/cache";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { IDIOMAS } from "@/features/mcp/write-tools";
import type { Result } from "@/features/quiz/types";
import type { ModoNavegacao } from "./mapear";
import { servicoImportacao } from "./server";
import type { ImportadoNovo, ImportadoProposta } from "./servico";

const ID = /^[0-9a-f-]{36}$/i;
const TELA = /^[A-Za-z0-9:._-]{1,64}$/;
const INVALID = { success: false, error: "Pedido inválido" } as const;
const idiomaValido = (i: unknown): i is string => typeof i === "string" && (IDIOMAS as readonly string[]).includes(i);
const modoValido = (m: unknown): m is ModoNavegacao => m === "encaixar" || m === "ramificar";

export async function importarComoQuizNovoAction(capturaId: string, idioma: string, nome: string, telas?: string[], modoNavegacao?: ModoNavegacao): Promise<Result<ImportadoNovo>> {
  const { email } = await requireStudioUser();
  const telasOk = telas === undefined || (Array.isArray(telas) && telas.length > 0 && telas.length <= 60 && telas.every((t) => typeof t === "string" && TELA.test(t)));
  if (!ID.test(capturaId) || !idiomaValido(idioma) || typeof nome !== "string" || nome.length > 120 || !telasOk || (modoNavegacao !== undefined && !modoValido(modoNavegacao))) return INVALID;
  const result = await servicoImportacao().importarComoQuizNovo(capturaId, idioma, nome, email, { telas, modoNavegacao });
  if (result.success) revalidatePath("/studio");
  return result;
}

export async function importarParaQuizExistenteAction(capturaId: string, quizId: string, telas: string[], aposEtapa: string | null, modoNavegacao: ModoNavegacao, idioma: string): Promise<Result<ImportadoProposta>> {
  const { email } = await requireStudioUser();
  const valido =
    ID.test(capturaId) && ID.test(quizId) && Array.isArray(telas) && telas.length > 0 && telas.length <= 60 && telas.every((t) => typeof t === "string" && TELA.test(t)) &&
    (aposEtapa === null || (typeof aposEtapa === "string" && /^[a-zA-Z0-9_-]{4,32}$/.test(aposEtapa))) && modoValido(modoNavegacao) && idiomaValido(idioma);
  if (!valido) return INVALID;
  const result = await servicoImportacao().importarParaQuizExistente(capturaId, quizId, telas, aposEtapa, modoNavegacao, idioma, email);
  if (result.success) revalidatePath(`/studio/quizzes/${quizId}`);
  return result;
}
