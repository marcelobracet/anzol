"use server";

import { revalidatePath } from "next/cache";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { copiarEtapas, type CopiarResultado, type ModoCopia } from "./copiar";
import { copiarDeps } from "./server";

const ID = /^[0-9a-f-]{36}$/i;
const IDIOMA = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/;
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
