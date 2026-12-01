import { MIN_PASSWORD } from "./password";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "E-mail ou senha incorretos.",
  rate_limited: "Muitas tentativas. Espere 15 minutos e tente de novo.",
  weak_password: `A senha precisa de pelo menos ${MIN_PASSWORD} caracteres.`,
  signup_refused: "Não foi possível criar a conta com este e-mail. Se você deveria ter acesso, fale com o Marcelo.",
  mismatch: "As duas senhas não são iguais.",
};

/** Texto para o código de erro que a action põe na URL; código desconhecido não mostra nada. */
export function authErrorMessage(code: unknown): string | null {
  return typeof code === "string" && Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : null;
}

/**
 * Código que vai na URL depois de um erro. "Fora da lista" e "conta já existe" viram o mesmo código:
 * nem a tela nem a URL deixam descobrir quem está na lista de acesso.
 */
export function publicErrorCode(error: string): string {
  return error === "not_allowed" || error === "already_exists" ? "signup_refused" : error;
}
