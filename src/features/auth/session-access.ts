import { normalizeEmail } from "./auth-service";
import { verifySessionToken } from "./session";

/** E-mail de quem está logado, ou null. Confere a lista a cada request: sair da lista corta o acesso. */
export async function emailFromSession(
  token: string | undefined,
  { secret, allowedEmails }: { secret: string; allowedEmails: readonly string[] },
): Promise<string | null> {
  const session = await verifySessionToken(token, secret);
  if (!session) return null;
  const email = normalizeEmail(session.email);
  return allowedEmails.map(normalizeEmail).includes(email) ? email : null;
}
