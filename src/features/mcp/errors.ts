// Códigos fechados do contrato. Mensagens em português, curtas, sem stack nem SQL.
export const ERROR_CODES = [
  "nao_autorizado",
  "sem_permissao",
  "nao_encontrado",
  "conflito_de_revisao",
  "documento_invalido",
  "limite",
  "midia_recusada",
  "nao_suportado",
  "erro_interno",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export type ToolError = { ok: false; codigo: ErrorCode; mensagem: string; detalhes?: unknown };
export type ToolResult<T extends object = object> = ({ ok: true } & T) | ToolError;

export class McpToolError extends Error {
  constructor(
    readonly codigo: ErrorCode,
    mensagem: string,
    readonly detalhes?: unknown,
  ) {
    super(mensagem);
  }
}

export const notFound = (what = "Quiz") => new McpToolError("nao_encontrado", `${what} não encontrado`);

export function toToolError(error: unknown): ToolError {
  if (error instanceof McpToolError) {
    return { ok: false, codigo: error.codigo, mensagem: error.message, ...(error.detalhes === undefined ? {} : { detalhes: error.detalhes }) };
  }
  return { ok: false, codigo: "erro_interno", mensagem: "Erro interno. Tente de novo." };
}
