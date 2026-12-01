// Contas do Studio. Não há dados por usuário: todos editam o mesmo workspace. A conta só guarda
// quem pode entrar e a senha.
export type StudioUser = { email: string; passwordHash: string; createdAt: Date };

export interface StudioUserRepository {
  findByEmail(email: string): Promise<StudioUser | null>;
  /** false se o e-mail já tem conta (índice único no banco decide em caso de corrida). */
  create(user: StudioUser): Promise<boolean>;
}

// Tentativas de login erradas, por chave ("email:..." ou "ip:..."), para o rate limit.
// Fica no banco porque as funções da Vercel não compartilham memória entre instâncias.
export interface LoginFailureRepository {
  count(key: string, since: Date): Promise<number>;
  record(key: string, at: Date): Promise<void>;
  clear(key: string): Promise<void>;
}
