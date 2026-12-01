import { authEnv } from "@/lib/env";
import { resolveDevBypass } from "./dev-bypass";
import { emailFromSession } from "./session-access";

export type StudioAuth = { ok: true; email: string } | { ok: false };

// Usado pelo proxy e de novo dentro de cada página/server action do Studio (defesa em profundidade).
export async function authenticateStudio(sessionToken: string | undefined): Promise<StudioAuth> {
  const bypass = resolveDevBypass({
    vercelEnv: process.env.VERCEL_ENV,
    nodeEnv: process.env.NODE_ENV,
    email: process.env.AUTH_DEV_BYPASS_EMAIL,
  });
  if (bypass) return { ok: true, email: bypass };

  const env = authEnv();
  const email = await emailFromSession(sessionToken, { secret: env.STUDIO_SESSION_SECRET, allowedEmails: env.STUDIO_ALLOWED_EMAILS });
  return email ? { ok: true, email } : { ok: false };
}
