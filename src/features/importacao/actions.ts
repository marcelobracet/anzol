"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { copiarEtapas, type CopiarResultado, type ModoCopia } from "./copiar";
import { IDIOMAS_VALIDOS, validarPedidoCaptura } from "./link";
import { criarQuizDeCaptura, type NovoQuizResultado } from "./novo-quiz";
import { quizService } from "@/features/quiz/server";
import { copiarDeps, filaCapturas, novoQuizDeps } from "./server";

const ID = /^[0-9a-f-]{36}$/i;
const IDIOMA = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/;
export type FormCapturaState = { success: false; error: string } | null;
type Falha = { success: false; error: string };
const INVALIDO: Falha = { success: false, error: "Pedido inválido" };

/** Copia telas escolhidas de uma captura para um quiz existente. Vira proposta (origem importacao); nada é aplicado direto. */
export async function copiarEtapasAction(entrada: {
  capturaId: string;
  quizId: string;
  telas: string[];
  aposEtapa: string | null;
  modo: ModoCopia;
  idioma?: string;
}): Promise<{ success: true; data: CopiarResultado } | Falha> {
  const { email } = await requireStudioUser();
  const { capturaId, quizId, telas, aposEtapa, modo, idioma } = entrada ?? {};
  const valido =
    typeof capturaId === "string" && ID.test(capturaId) &&
    typeof quizId === "string" && ID.test(quizId) &&
    Array.isArray(telas) && telas.length > 0 && telas.length <= 200 && telas.every((t) => typeof t === "string" && t.length > 0 && t.length <= 64) &&
    (aposEtapa === null || (typeof aposEtapa === "string" && aposEtapa.length > 0 && aposEtapa.length <= 64)) &&
    (modo === "encaixar" || modo === "ramificar") &&
    (idioma === undefined || (typeof idioma === "string" && IDIOMA.test(idioma)));
  if (!valido) return INVALIDO;

  const r = await copiarEtapas(copiarDeps(), { capturaId, quizId, telas, aposEtapa, modo, idioma, autor: email });
  if (!r.success) return { success: false, error: r.error };
  revalidatePath(`/studio/quizzes/${quizId}`);
  return r;
}

// Cada action revalida a sessão: o proxy pode não cobrir todo POST de Server Function.

/** Enfileira a captura de um funil (o worker em tools/captura pega da fila) e leva para o acompanhamento. */
export async function enfileirarCapturaAction(_prev: FormCapturaState, form: FormData): Promise<FormCapturaState> {
  const { email } = await requireStudioUser();
  const pedido = validarPedidoCaptura({
    url: form.get("url"),
    idioma: form.get("idioma"),
    nome: form.get("nome"),
    maxTelas: form.get("maxTelas"),
    maxCaminhos: form.get("maxCaminhos"),
    maxArquivoMb: form.get("maxArquivoMb"),
  });
  if (!pedido.success) return { success: false, error: pedido.error };
  const id = await filaCapturas().enfileirar(pedido.data, email);
  revalidatePath("/studio/importar");
  redirect(`/importar/${id}`);
}

/** Para a captura. Se ela já terminou, não muda nada. */
export async function cancelarCapturaAction(id: string): Promise<{ success: true; data: { cancelada: boolean } } | Falha> {
  await requireStudioUser();
  if (typeof id !== "string" || !ID.test(id)) return INVALIDO;
  const cancelada = await filaCapturas().cancelar(id);
  revalidatePath(`/studio/importar/${id}`);
  revalidatePath("/studio/importar");
  return { success: true, data: { cancelada } };
}

/** Cria um quiz novo (rascunho) com todas as telas da captura. Quem chama leva a pessoa ao editor. */
export async function criarQuizDeCapturaAction(entrada: {
  capturaId: string;
  nome: string;
  idioma?: string;
  modo: "ramificar" | "encaixar";
}): Promise<{ success: true; data: NovoQuizResultado } | Falha> {
  const { email } = await requireStudioUser();
  const { capturaId, nome, idioma, modo } = entrada ?? {};
  const valido =
    typeof capturaId === "string" && ID.test(capturaId) &&
    typeof nome === "string" && nome.trim().length > 0 && nome.length <= 120 &&
    (modo === "encaixar" || modo === "ramificar") &&
    (idioma === undefined || (typeof idioma === "string" && IDIOMAS_VALIDOS.has(idioma)));
  if (!valido) return INVALIDO;
  const r = await criarQuizDeCaptura(novoQuizDeps(), { capturaId, nome, idioma, modo, autor: email });
  if (!r.success) return { success: false, error: r.error };
  revalidatePath("/studio");
  revalidatePath(`/studio/importar/${capturaId}`);
  return r;
}

export type EtapaDoQuiz = { id: string; nome: string };

/** Etapas do rascunho de um quiz, para escolher depois de qual a cópia entra. */
export async function etapasDoQuizAction(quizId: string): Promise<{ success: true; data: EtapaDoQuiz[] } | Falha> {
  await requireStudioUser();
  if (typeof quizId !== "string" || !ID.test(quizId)) return INVALIDO;
  const quiz = await quizService().findById(quizId);
  if (!quiz || quiz.status === "archived") return { success: false, error: "Quiz não encontrado" };
  return { success: true, data: quiz.draftDocument.steps.map((s) => ({ id: s.id, nome: s.name || s.id })) };
}
