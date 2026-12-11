import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { toToolError, type ToolError } from "./errors";
import { READ_TOOLS, type ReadDeps, type ToolDef } from "./read-tools";
import type { AuditEntry, McpAuditRepository } from "./repository";
import { canSeeLeads, canWrite, type Principal, type TokenService } from "./token-service";
import { WRITE_TOOLS, type WriteAudit, type WriteDeps, type WriteToolDef } from "./write-tools";

export type McpHandlerDeps = {
  tokens: TokenService;
  audit: McpAuditRepository;
  read: ReadDeps;
  write: WriteDeps;
  /** Origens aceitas quando o cabeçalho `Origin` vem (clientes de linha de comando não mandam). */
  allowedOrigins: string[];
};

const json = (status: number, body: object, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

const UNAUTHORIZED = () =>
  json(401, { ok: false, codigo: "nao_autorizado", mensagem: "Token inválido" } satisfies ToolError, { "WWW-Authenticate": 'Bearer realm="anzol"' });

export const methodNotAllowed = () => json(405, { ok: false, codigo: "nao_suportado", mensagem: "Use POST" }, { Allow: "POST" });

const MAX_BODY = 1_000_000;

function buildServer(principal: Principal, deps: McpHandlerDeps): McpServer {
  const server = new McpServer({ name: "anzol", version: "1.0.0" }, { capabilities: { tools: {} } });
  for (const [name, def] of Object.entries(READ_TOOLS) as [string, ToolDef][]) {
    server.registerTool(name, { description: def.description, inputSchema: def.input, annotations: { readOnlyHint: true } }, async (args: Record<string, unknown>) => {
      const started = Date.now();
      const quizId = typeof args.quizId === "string" ? args.quizId : null;
      let result: object;
      try {
        result = { ok: true, ...(await def.run(args as never, { principal, deps: deps.read })) };
        // A contagem diária é só estatística: se o banco falhar, a leitura que deu certo volta mesmo assim.
        await countReadBestEffort(principal, deps, name);
        // Lead completo: cada chamada fica no registro com o número de linhas. Sem registro, sem dado pessoal.
        if (name === "ver_respostas" && canSeeLeads(principal.scope)) {
          const rows = (result as { respostas: { tem_lead: boolean }[] }).respostas.filter((r) => r.tem_lead).length;
          await deps.audit.record({ tokenId: principal.tokenId, ownerEmail: principal.ownerEmail, tool: name, quizId, outcome: "ok", durationMs: Date.now() - started, rowsReturned: rows });
        }
      } catch (error) {
        result = toToolError(error);
        if ((result as ToolError).codigo === "erro_interno") console.error(`[mcp] ${name}`, error);
      }
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }], isError: !(result as { ok: boolean }).ok };
    });
  }
  for (const [name, def] of Object.entries(WRITE_TOOLS) as [string, WriteToolDef][]) {
    server.registerTool(name, { description: def.description, inputSchema: def.input, annotations: { readOnlyHint: false, destructiveHint: false } }, async (args: Record<string, unknown>) => {
      const result = await runWrite(name, def, args, principal, deps);
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }], isError: !result.ok };
    });
  }
  return server;
}

async function countReadBestEffort(principal: Principal, deps: McpHandlerDeps, tool: string): Promise<void> {
  try {
    await deps.audit.countRead(principal.tokenId, principal.ownerEmail, deps.read.now().toISOString().slice(0, 10));
  } catch (error) {
    console.error(`[mcp] contagem de leitura falhou (${tool})`, error);
  }
}

const OUTCOME: Partial<Record<ToolError["codigo"], AuditEntry["outcome"]>> = {
  conflito_de_revisao: "conflito",
  sem_permissao: "negado",
  nao_suportado: "negado",
  limite: "limite",
};

/** Escopo, limite de escritas, execução e uma linha no registro por chamada (sem os argumentos). */
async function runWrite(name: string, def: WriteToolDef, args: Record<string, unknown>, principal: Principal, deps: McpHandlerDeps): Promise<{ ok: boolean } | ToolError> {
  const started = Date.now();
  const audit: WriteAudit = { quizId: typeof args.quizId === "string" ? args.quizId : null, revisionBefore: typeof args.revisao === "number" ? args.revisao : null, revisionAfter: null };
  const base = { tokenId: principal.tokenId, ownerEmail: principal.ownerEmail, tool: name };
  if (!canWrite(principal.scope)) {
    await deps.audit.record({ ...base, quizId: audit.quizId, outcome: "negado", errorCode: "sem_permissao" });
    return { ok: false, codigo: "sem_permissao", mensagem: "Este token é só de leitura" } satisfies ToolError;
  }
  const rate = await deps.tokens.consumeWrite(principal, name);
  if (!rate.ok) return { ok: false, codigo: "limite", mensagem: "Limite de escritas atingido", detalhes: { tentar_em_segundos: rate.retryAfter } } satisfies ToolError;

  let result: { ok: boolean } | ToolError;
  try {
    result = { ok: true, ...(await def.run(args as never, { principal, deps: deps.write, audit })) };
  } catch (error) {
    result = toToolError(error);
    if ((result as ToolError).codigo === "erro_interno") console.error(`[mcp] ${name}`, error);
  }
  const codigo = result.ok ? null : (result as ToolError).codigo;
  await deps.audit.record({
    ...base,
    quizId: audit.quizId,
    revisionBefore: audit.revisionBefore,
    revisionAfter: audit.revisionAfter,
    outcome: codigo ? (OUTCOME[codigo] ?? "erro") : "ok",
    errorCode: codigo,
    durationMs: Date.now() - started,
  });
  return result;
}

/** POST /api/mcp: origem, token e limite antes do SDK; um servidor por requisição, sem sessão, resposta em JSON. */
export function createMcpHandler(deps: McpHandlerDeps) {
  return async function handle(request: Request): Promise<Response> {
    if (request.method !== "POST") return methodNotAllowed();
    const origin = request.headers.get("origin");
    if (origin && !deps.allowedOrigins.includes(origin)) {
      return json(403, { ok: false, codigo: "sem_permissao", mensagem: "Origem não permitida" });
    }

    const principal = await deps.tokens.authenticate(request.headers.get("authorization"));
    if (!principal) return UNAUTHORIZED();

    const rate = await deps.tokens.consume(principal, "*chamada");
    if (!rate.ok) {
      return json(429, { ok: false, codigo: "limite", mensagem: "Limite de chamadas atingido", detalhes: { tentar_em_segundos: rate.retryAfter } }, { "Retry-After": String(rate.retryAfter) });
    }

    const body = await request.text();
    if (body.length > MAX_BODY) return json(413, { ok: false, codigo: "limite", mensagem: "Corpo maior que 1 MB" });
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return json(400, { jsonrpc: "2.0", error: { code: -32700, message: "JSON inválido" }, id: null });
    }

    const server = buildServer(principal, deps);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      return await transport.handleRequest(request, { parsedBody: parsed });
    } finally {
      void server.close();
    }
  };
}
