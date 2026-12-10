#!/usr/bin/env node
// Cria um token pessoal do MCP direto no banco, enquanto a tela de Configurações não existe.
// Mesma regra do serviço (src/features/mcp/token-service.ts): anz_ + 32 bytes em base64url, só o hash
// SHA-256 e o prefixo guardados, no máximo 5 ativos por pessoa. O token aparece uma única vez.
//
// Uso (na raiz do repo, com SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente):
//   node --env-file=.env.local tools/mcp-token/criar-token.mjs <email> "<nome>" [leitura|leitura+escrita|leitura+leads|leitura+escrita+leads] [expira-em-ISO]
// Revogar: update mcp_tokens set revoked_at = now() where prefix = 'anz_XXXX';
import { createHash, randomBytes } from "node:crypto";

const [email, name, scope = "leitura", expiresAt = null] = process.argv.slice(2);
const SCOPES = ["leitura", "leitura+escrita", "leitura+leads", "leitura+escrita+leads"];
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!email || !name) fail("Uso: criar-token.mjs <email> <nome> [escopo] [expira-em-ISO]");
if (!SCOPES.includes(scope)) fail(`Escopo inválido. Use: ${SCOPES.join(", ")}`);
if (expiresAt && !(new Date(expiresAt) > new Date())) fail("A expiração precisa ser uma data futura (ISO).");
if (!url || !key) fail("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.");

const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
const owner = email.trim().toLowerCase();
const now = new Date().toISOString();

const active = await fetch(
  `${url}/rest/v1/mcp_tokens?select=id&owner_email=eq.${encodeURIComponent(owner)}&revoked_at=is.null&or=(expires_at.is.null,expires_at.gt.${now})`,
  { headers },
);
if (!active.ok) fail(`Erro ao ler tokens: ${active.status} ${await active.text()}`);
if ((await active.json()).length >= 5) fail("Limite de 5 tokens ativos. Revogue um antes.");

const token = `anz_${randomBytes(32).toString("base64url")}`;
const res = await fetch(`${url}/rest/v1/mcp_tokens`, {
  method: "POST",
  headers: { ...headers, Prefer: "return=minimal" },
  body: JSON.stringify({
    owner_email: owner,
    name: name.trim().slice(0, 80),
    prefix: token.slice(0, 8),
    token_hash: createHash("sha256").update(token).digest("hex"),
    scope,
    expires_at: expiresAt,
  }),
});
if (!res.ok) fail(`Erro ao criar token: ${res.status} ${await res.text()}`);

console.log(`Token criado (${scope}${expiresAt ? `, expira ${expiresAt}` : ", sem expiração"}). Ele não será mostrado de novo:\n\n${token}\n`);
console.log("Claude Code:  claude mcp add --transport http anzol https://<studio>/api/mcp --header \"Authorization: Bearer <token>\"");
