"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import type { Result } from "@/features/quiz/types";
import { ofertaService } from "./server";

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
