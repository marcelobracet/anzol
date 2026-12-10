export const SCOPES = ["leitura", "leitura+escrita", "leitura+leads", "leitura+escrita+leads"] as const;
export type Scope = (typeof SCOPES)[number];

export type McpToken = {
  id: string;
  ownerEmail: string;
  name: string;
  prefix: string;
  tokenHash: string;
  scope: Scope;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

export type AuditOutcome = "ok" | "erro" | "conflito" | "negado" | "limite";
export type AuditEntry = {
  tokenId: string | null;
  ownerEmail: string | null;
  tool: string;
  quizId?: string | null;
  outcome: AuditOutcome;
  errorCode?: string | null;
  durationMs?: number | null;
  /** Revisão do rascunho antes e depois de uma escrita. */
  revisionBefore?: number | null;
  revisionAfter?: number | null;
  /** Linhas de lead completo devolvidas. */
  rowsReturned?: number | null;
};

export interface McpTokenRepository {
  create(token: Omit<McpToken, "id" | "lastUsedAt" | "revokedAt">): Promise<McpToken>;
  findByHash(tokenHash: string): Promise<McpToken | null>;
  listByOwner(ownerEmail: string): Promise<McpToken[]>;
  revoke(id: string, at: string): Promise<boolean>;
  touch(id: string, at: string): Promise<void>;
}

export interface McpAuditRepository {
  record(entry: AuditEntry): Promise<void>;
  /** Soma uma leitura bem-sucedida na linha agregada do token no dia (YYYY-MM-DD). */
  countRead(tokenId: string, ownerEmail: string, day: string): Promise<void>;
  /** Incrementa e devolve as chamadas do token no minuto e no dia. */
  hit(tokenId: string, minute: string, day: string): Promise<{ minute: number; day: number }>;
}

/** Marca de quiz criado pelo MCP (colunas `origem_mcp` e `aberto_no_studio_em` em `quizzes`). */
export interface McpQuizFlagRepository {
  markCreatedByMcp(quizId: string): Promise<void>;
  /** Criado pelo MCP e ainda não aberto no editor do Studio. */
  directEditable(quizId: string): Promise<boolean>;
  /** Só a primeira abertura conta; quiz que não veio do MCP fica como está. */
  markOpenedInStudio(quizId: string, at: string): Promise<void>;
}
