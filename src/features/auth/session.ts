import { jwtVerify, SignJWT } from "jose";

// Sessão sem estado: JWT HS256 no cookie httpOnly. Quem sai da lista de e-mails perde o acesso
// na hora, porque cada request confere o e-mail do token contra a lista (ver studio-auth.ts).
export const SESSION_COOKIE = "anzol_studio_session";
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const AUDIENCE = "anzol-studio";

const key = (secret: string) => new TextEncoder().encode(secret);

export async function createSessionToken(email: string, secret: string, now = new Date()): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({ email })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUDIENCE)
    .setIssuedAt(iat)
    .setExpirationTime(iat + SESSION_MAX_AGE_SECONDS)
    .sign(key(secret));
}

export async function verifySessionToken(token: string | undefined, secret: string, now = new Date()): Promise<{ email: string } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: ["HS256"],
      audience: AUDIENCE,
      currentDate: now,
    });
    return typeof payload.email === "string" ? { email: payload.email } : null;
  } catch {
    return null;
  }
}

export function sessionCookieOptions(secure: boolean) {
  return { httpOnly: true, secure, sameSite: "lax" as const, path: "/", maxAge: SESSION_MAX_AGE_SECONDS };
}
