type BypassInput = {
  vercelEnv: string | undefined;
  nodeEnv: string | undefined;
  email: string | undefined;
};

// Atalho para localhost e previews da Vercel (que já exigem login da Vercel): entra como este e-mail
// sem senha. Produção nunca aceita bypass.
export function resolveDevBypass({ vercelEnv, nodeEnv, email }: BypassInput): string | null {
  if (!email) return null;
  if (vercelEnv === "production") return null;
  const allowed = vercelEnv === "preview" || (vercelEnv === undefined && nodeEnv === "development");
  return allowed ? email.trim().toLowerCase() : null;
}
