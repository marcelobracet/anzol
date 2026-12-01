"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { STUDIO_LOGIN_PATH } from "@/features/routing/resolve-route";
import { authEnv } from "@/lib/env";
import { safeNext } from "./gate";
import { publicErrorCode } from "./messages";
import { authService } from "./server";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "./session";

const field = (fd: FormData, name: string) => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

// IP do visitante para o rate limit. Atrás do Cloudflare, cf-connecting-ip; direto na Vercel, x-forwarded-for.
async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("cf-connecting-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "desconhecido";
}

function back(mode: "entrar" | "cadastro", error: string, next: string): never {
  const params = new URLSearchParams({ erro: publicErrorCode(error) });
  if (mode === "cadastro") params.set("modo", "cadastro");
  if (next !== "/") params.set("next", next);
  redirect(`${STUDIO_LOGIN_PATH}?${params}`);
}

async function startSession(email: string) {
  const token = await createSessionToken(email, authEnv().STUDIO_SESSION_SECRET);
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(process.env.NODE_ENV === "production"));
}

export async function logInAction(formData: FormData) {
  const next = safeNext(field(formData, "next"));
  const result = await authService().logIn(field(formData, "email"), field(formData, "password"), await clientIp());
  if (!result.ok) back("entrar", result.error, next);
  await startSession(result.email);
  redirect(next);
}

export async function signUpAction(formData: FormData) {
  const next = safeNext(field(formData, "next"));
  const password = field(formData, "password");
  if (password !== field(formData, "confirm")) back("cadastro", "mismatch", next);
  const result = await authService().signUp(field(formData, "email"), password, await clientIp());
  if (!result.ok) back("cadastro", result.error, next);
  await startSession(result.email);
  redirect(next);
}

export async function logOutAction() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect(STUDIO_LOGIN_PATH);
}
