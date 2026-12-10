import { methodNotAllowed } from "@/features/mcp/handler";
import { mcpHandler } from "@/features/mcp/server";

// MCP do Anzol (docs/mcp-contrato.md). Só POST, sem sessão, resposta em JSON. O token é checado antes do SDK.
export async function POST(request: Request) {
  return (await mcpHandler())(request);
}

// Sem sessão nem streaming: GET e DELETE respondem 405 (vale para as versões 2025-11-25 e 2026-07-28 do protocolo).
export async function GET() {
  return methodNotAllowed();
}

export async function DELETE() {
  return methodNotAllowed();
}
