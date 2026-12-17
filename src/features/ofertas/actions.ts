"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import type { Result } from "@/features/quiz/types";
import { filaCapturas } from "@/features/importacao/server";
import { capturarDeNovo } from "./capturar-de-novo";
import { ofertaRepository, ofertaService } from "./server";

export type FormState = Result<null> | null;

const idValido = (id: string) => z.uuid().safeParse(id).success;

function atualizarTelas(id?: string) {
  revalidatePath("/studio/ofertas");
  if (id) revalidatePath(`/studio/ofertas/${id}`);
}

// Cada action revalida a sessão: o proxy pode não cobrir todo POST de Server Function.
export async function coletarOfertaAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { email } = await requireStudioUser();
  const result = await ofertaService().enfileirar(form.get("link"), email);
  if (!result.success) return result;
  atualizarTelas(result.data.id);
  redirect(`/ofertas/${result.data.id}`);
}

export async function cancelarOfertaAction(id: string): Promise<void> {
  await requireStudioUser();
  if (!idValido(id)) throw new Error("Oferta inválida");
  const result = await ofertaService().cancelar(id);
  if (!result.success) throw new Error(result.error);
  atualizarTelas(id);
}

export async function recoletarOfertaAction(id: string): Promise<void> {
  await requireStudioUser();
  if (!idValido(id)) throw new Error("Oferta inválida");
  const result = await ofertaService().recoletar(id);
  if (!result.success) throw new Error(result.error);
  atualizarTelas(id);
}

/** Refaz a captura do Funil de Vendas: captura nova na fila, vinculada à oferta; a antiga fica. */
export async function capturarDeNovoAction(id: string): Promise<Result<{ capturaId: string; jaEmAndamento: boolean }>> {
  const { email } = await requireStudioUser();
  if (!idValido(id)) return { success: false, error: "Oferta inválida" };
  const r = await capturarDeNovo({ ofertas: ofertaRepository(), fila: filaCapturas() }, id, email);
  if (r.success) atualizarTelas(id);
  return r;
}
