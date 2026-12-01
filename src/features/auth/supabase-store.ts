import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { LoginFailureRepository, StudioUserRepository } from "./repository";

const UNIQUE_VIOLATION = "23505";

function check(error: PostgrestError | null): void {
  if (error) throw new Error(`Supabase: ${error.message}`);
}

export function createSupabaseAuthStore(db: SupabaseClient): { users: StudioUserRepository; failures: LoginFailureRepository } {
  return {
    users: {
      async findByEmail(email) {
        const { data, error } = await db.from("studio_users").select("email, password_hash, created_at").eq("email", email).maybeSingle();
        check(error);
        return data ? { email: data.email, passwordHash: data.password_hash, createdAt: new Date(data.created_at) } : null;
      },
      async create(user) {
        const { error } = await db
          .from("studio_users")
          .insert({ email: user.email, password_hash: user.passwordHash, created_at: user.createdAt.toISOString() });
        if (error?.code === UNIQUE_VIOLATION) return false;
        check(error);
        return true;
      },
    },
    failures: {
      async count(key, since) {
        const { count, error } = await db
          .from("studio_login_failures")
          .select("id", { count: "exact", head: true })
          .eq("key", key)
          .gte("at", since.toISOString());
        check(error);
        return count ?? 0;
      },
      async record(key, at) {
        check((await db.from("studio_login_failures").insert({ key, at: at.toISOString() })).error);
      },
      async clear(key) {
        check((await db.from("studio_login_failures").delete().eq("key", key)).error);
      },
    },
  };
}
