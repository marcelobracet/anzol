import type { LoginFailureRepository, StudioUser, StudioUserRepository } from "./repository";

// Testes e `next dev` sem Supabase.
export function createInMemoryAuthStore(): { users: StudioUserRepository; failures: LoginFailureRepository } {
  let users: ReadonlyMap<string, StudioUser> = new Map();
  let failures: ReadonlyArray<{ key: string; at: Date }> = [];

  return {
    users: {
      async findByEmail(email) {
        return users.get(email) ?? null;
      },
      async create(user) {
        if (users.has(user.email)) return false;
        users = new Map(users).set(user.email, user);
        return true;
      },
    },
    failures: {
      async count(key, since) {
        return failures.filter((f) => f.key === key && f.at >= since).length;
      },
      async record(key, at) {
        failures = [...failures, { key, at }];
      },
      async clear(key) {
        failures = failures.filter((f) => f.key !== key);
      },
    },
  };
}
