import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { logInAction, signUpAction } from "@/features/auth/actions";
import { safeNext } from "@/features/auth/gate";
import { authErrorMessage } from "@/features/auth/messages";
import { MIN_PASSWORD } from "@/features/auth/password";

// Lê ?modo, ?erro e ?next no request (igual às páginas do Studio).
export const instant = false;

// Uma tela para entrar e criar conta. Sem e-mail de confirmação: só e-mails da lista de acesso
// conseguem criar conta (STUDIO_ALLOWED_EMAILS). Esqueceu a senha: o Marcelo apaga a conta e a pessoa cria de novo.
export default async function EntrarPage({
  searchParams,
}: PageProps<"/auth/entrar">) {
  const query = await searchParams;
  const signUp = query.modo === "cadastro";
  const next = safeNext(query.next);
  const error = authErrorMessage(query.erro);
  const nextQuery = next === "/" ? "" : `next=${encodeURIComponent(next)}`;
  const switchHref =
    `/entrar?${[signUp ? "" : "modo=cadastro", nextQuery].filter(Boolean).join("&")}`.replace(
      /\?$/,
      "",
    );

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-6 py-10">
      <p className="flex justify-center text-2xl">
        <Logo suffix="Studio" />
      </p>

      <div className="grid gap-5 rounded-2xl border bg-card p-7 shadow-sm">
        <div className="grid gap-1">
          <h1 className="font-heading text-xl font-bold">
            {signUp ? "Criar conta" : "Entrar"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {signUp
              ? "Use o e-mail liberado para você."
              : "Use o e-mail e a senha da sua conta."}
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <form
          action={signUp ? signUpAction : logInAction}
          className="grid gap-4"
        >
          <input type="hidden" name="next" value={next} />
          <div className="grid gap-1.5">
            <Label htmlFor="email">E-mail</Label>
            <Input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              autoFocus
              className="h-10"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="password">Senha</Label>
            <Input
              id="password"
              name="password"
              type="password"
              required
              minLength={signUp ? MIN_PASSWORD : undefined}
              maxLength={128}
              autoComplete={signUp ? "new-password" : "current-password"}
              className="h-10"
            />
            {signUp && (
              <p className="text-xs text-muted-foreground">
                Pelo menos {MIN_PASSWORD} caracteres.
              </p>
            )}
          </div>
          {signUp && (
            <div className="grid gap-1.5">
              <Label htmlFor="confirm">Repita a senha</Label>
              <Input
                id="confirm"
                name="confirm"
                type="password"
                required
                minLength={MIN_PASSWORD}
                maxLength={128}
                autoComplete="new-password"
                className="h-10"
              />
            </div>
          )}
          <Button type="submit" className="h-10">
            {signUp ? "Criar conta e entrar" : "Entrar"}
          </Button>
        </form>
      </div>

      <p className="text-center text-sm text-muted-foreground">
        {signUp ? "Já tem conta? " : "Primeira vez aqui? "}
        <Link
          href={switchHref}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {signUp ? "Entrar" : "Criar conta"}
        </Link>
      </p>
    </main>
  );
}
