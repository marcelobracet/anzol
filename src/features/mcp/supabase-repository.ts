import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { McpAuditRepository, McpQuizFlagRepository, McpToken, McpTokenRepository, Scope } from "./repository";

function check(error: PostgrestError | null): void {
  if (error) throw new Error(`Supabase: ${error.message}`);
}

type Row = {
  id: string;
  owner_email: string;
  name: string;
  prefix: string;
  token_hash: string;
  scope: Scope;
  created_at: string;
  expires_at: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
};
const COLUMNS = "id, owner_email, name, prefix, token_hash, scope, created_at, expires_at, last_used_at, revoked_at";

const toToken = (r: Row): McpToken => ({
  id: r.id,
  ownerEmail: r.owner_email,
  name: r.name,
  prefix: r.prefix,
  tokenHash: r.token_hash,
  scope: r.scope,
  createdAt: r.created_at,
  expiresAt: r.expires_at,
  lastUsedAt: r.last_used_at,
  revokedAt: r.revoked_at,
});

export function createSupabaseMcpStore(db: SupabaseClient): { tokens: McpTokenRepository; audit: McpAuditRepository; quizFlags: McpQuizFlagRepository } {
  return {
    tokens: {
      async create(t) {
        const { data, error } = await db
          .from("mcp_tokens")
          .insert({
            owner_email: t.ownerEmail,
            name: t.name,
            prefix: t.prefix,
            token_hash: t.tokenHash,
            scope: t.scope,
            created_at: t.createdAt,
            expires_at: t.expiresAt,
          })
          .select(COLUMNS)
          .single();
        check(error);
        return toToken(data as Row);
      },
      async findByHash(tokenHash) {
        const { data, error } = await db.from("mcp_tokens").select(COLUMNS).eq("token_hash", tokenHash).maybeSingle();
        check(error);
        return data ? toToken(data as Row) : null;
      },
      async listByOwner(ownerEmail) {
        const { data, error } = await db.from("mcp_tokens").select(COLUMNS).eq("owner_email", ownerEmail).order("created_at", { ascending: false });
        check(error);
        return (data ?? []).map((r) => toToken(r as Row));
      },
      async revoke(id, at) {
        const { data, error } = await db.from("mcp_tokens").update({ revoked_at: at }).eq("id", id).is("revoked_at", null).select("id");
        check(error);
        return (data ?? []).length > 0;
      },
      async touch(id, at) {
        check((await db.from("mcp_tokens").update({ last_used_at: at }).eq("id", id)).error);
      },
    },
    audit: {
      async record(e) {
        const { error } = await db.from("mcp_audit").insert({
          token_id: e.tokenId,
          owner_email: e.ownerEmail,
          tool: e.tool,
          quiz_id: e.quizId ?? null,
          outcome: e.outcome,
          error_code: e.errorCode ?? null,
          revision_before: e.revisionBefore ?? null,
          revision_after: e.revisionAfter ?? null,
          duration_ms: e.durationMs ?? null,
          rows_returned: e.rowsReturned ?? null,
        });
        check(error);
      },
      async countRead(tokenId, ownerEmail, day) {
        check((await db.rpc("mcp_count_read", { p_token_id: tokenId, p_owner: ownerEmail, p_day: day })).error);
      },
      async hit(tokenId, minute, day) {
        const { data, error } = await db.rpc("mcp_hit", { p_token_id: tokenId, p_minute: minute, p_day: day });
        check(error);
        const row = (Array.isArray(data) ? data[0] : data) as { minute_hits: number; day_hits: number };
        return { minute: Number(row.minute_hits), day: Number(row.day_hits) };
      },
    },
    quizFlags: {
      async markCreatedByMcp(quizId) {
        check((await db.from("quizzes").update({ origem_mcp: true }).eq("id", quizId)).error);
      },
      async directEditable(quizId) {
        const { data, error } = await db.from("quizzes").select("origem_mcp, aberto_no_studio_em").eq("id", quizId).maybeSingle();
        check(error);
        return !!data?.origem_mcp && data.aberto_no_studio_em === null;
      },
      async markOpenedInStudio(quizId, at) {
        const { error } = await db.from("quizzes").update({ aberto_no_studio_em: at }).eq("id", quizId).eq("origem_mcp", true).is("aberto_no_studio_em", null);
        check(error);
      },
    },
  };
}
