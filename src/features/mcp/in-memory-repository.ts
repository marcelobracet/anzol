import type { AuditEntry, McpAuditRepository, McpQuizFlagRepository, McpToken, McpTokenRepository } from "./repository";

// Testes e `next dev` sem Supabase.
export function createInMemoryMcpStore(): {
  tokens: McpTokenRepository & { rows: McpToken[] };
  audit: McpAuditRepository & { entries: AuditEntry[]; reads: Map<string, number> };
  quizFlags: McpQuizFlagRepository & { opened: Map<string, string | null> };
} {
  // quizId -> aberto_no_studio_em, só para quiz criado pelo MCP.
  const opened = new Map<string, string | null>();
  const rows: McpToken[] = [];
  const entries: AuditEntry[] = [];
  const reads = new Map<string, number>();
  const hits = new Map<string, number>();
  const bump = (key: string) => {
    const n = (hits.get(key) ?? 0) + 1;
    hits.set(key, n);
    return n;
  };

  return {
    tokens: {
      rows,
      async create(token) {
        const row: McpToken = { ...token, id: crypto.randomUUID(), lastUsedAt: null, revokedAt: null };
        rows.push(row);
        return { ...row };
      },
      async findByHash(tokenHash) {
        const row = rows.find((t) => t.tokenHash === tokenHash);
        return row ? { ...row } : null;
      },
      async listByOwner(ownerEmail) {
        return rows.filter((t) => t.ownerEmail === ownerEmail).map((t) => ({ ...t }));
      },
      async revoke(id, at) {
        const row = rows.find((t) => t.id === id && !t.revokedAt);
        if (!row) return false;
        row.revokedAt = at;
        return true;
      },
      async touch(id, at) {
        const row = rows.find((t) => t.id === id);
        if (row) row.lastUsedAt = at;
      },
    },
    audit: {
      entries,
      reads,
      async record(entry) {
        entries.push(entry);
      },
      async countRead(tokenId, _ownerEmail, day) {
        const key = `${tokenId}|${day}`;
        reads.set(key, (reads.get(key) ?? 0) + 1);
      },
      async hit(tokenId, minute, day) {
        return { minute: bump(`${tokenId}|${minute}`), day: bump(`${tokenId}|${day}`) };
      },
    },
    quizFlags: {
      opened,
      async markCreatedByMcp(quizId) {
        opened.set(quizId, null);
      },
      async directEditable(quizId) {
        return opened.has(quizId) && opened.get(quizId) === null;
      },
      async markOpenedInStudio(quizId, at) {
        if (opened.get(quizId) === null) opened.set(quizId, at);
      },
    },
  };
}
