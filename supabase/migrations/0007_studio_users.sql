-- Login próprio do Studio (substitui o Cloudflare Access). Um workspace só: a conta não é dona de dados,
-- só diz quem entra. Quem pode se cadastrar vem de STUDIO_ALLOWED_EMAILS, não do banco.
create table public.studio_users (
  email text primary key check (email = lower(email) and position('@' in email) > 1),
  password_hash text not null check (password_hash like 'scrypt$%'),
  created_at timestamptz not null default now()
);

-- Tentativas de login erradas para o rate limit (chave "email:..." ou "ip:..."). Linhas antigas não
-- atrapalham a contagem (filtra por janela); limpe de vez em quando se crescer.
create table public.studio_login_failures (
  id bigint generated always as identity primary key,
  key text not null,
  at timestamptz not null default now()
);
create index studio_login_failures_key_at on public.studio_login_failures (key, at desc);

-- Só o servidor (service role) lê e escreve. Sem policies: anon e authenticated não veem nada.
alter table public.studio_users enable row level security;
alter table public.studio_login_failures enable row level security;
