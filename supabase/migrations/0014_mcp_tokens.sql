-- MCP do Anzol (docs/mcp-contrato.md, fase 1): token pessoal e registro de uso.
-- O token em si nunca é guardado: só o hash SHA-256 e os 8 primeiros caracteres para a lista.

create table public.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_email text not null references public.studio_users (email) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  prefix text not null check (char_length(prefix) = 8),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- 'leitura' ou 'leitura+escrita', mais '+leads' quando o token pode ver o lead completo
  -- (nome, e-mail, telefone) em ver_respostas.
  scope text not null check (scope in ('leitura', 'leitura+escrita', 'leitura+leads', 'leitura+escrita+leads')),
  created_at timestamptz not null default now(),
  -- Sem expiração por padrão (decidido); a data é opcional na criação.
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index mcp_tokens_owner on public.mcp_tokens (owner_email) where revoked_at is null;

-- Toda negação (auth, escopo, limite) vira uma linha. Leitura bem-sucedida não: entra na contagem
-- agregada por token e dia (outcome 'ok', tool '*leitura', calls somando). Nunca guarda argumentos.
create table public.mcp_audit (
  id bigint generated always as identity primary key,
  token_id uuid references public.mcp_tokens (id) on delete set null,
  owner_email text,
  tool text not null,
  quiz_id uuid,
  revision_before integer,
  revision_after integer,
  outcome text not null check (outcome in ('ok', 'erro', 'conflito', 'negado', 'limite')),
  error_code text,
  duration_ms integer,
  -- Linhas de lead completo devolvidas (ver_respostas com o escopo leads).
  rows_returned integer,
  -- Linhas de leitura agregada: dia e total de chamadas.
  day date,
  calls integer not null default 1,
  created_at timestamptz not null default now()
);
create index mcp_audit_created on public.mcp_audit (created_at);
create unique index mcp_audit_leitura_dia on public.mcp_audit (token_id, day, tool) where day is not null;

-- Limite de chamadas (60/min, 2.000/dia por token). Contadores por janela, compartilhados entre
-- instâncias da Vercel; linhas velhas são apagadas junto com a retenção.
create table public.mcp_rate (
  token_id uuid not null references public.mcp_tokens (id) on delete cascade,
  bucket text not null, -- 'm:2026-12-10T14:03' ou 'd:2026-12-10'
  hits integer not null default 0,
  primary key (token_id, bucket)
);

-- Incrementa as duas janelas de uma vez e devolve os totais.
create or replace function public.mcp_hit(p_token_id uuid, p_minute text, p_day text)
returns table (minute_hits integer, day_hits integer)
language sql
as $$
  with m as (
    insert into public.mcp_rate (token_id, bucket, hits) values (p_token_id, p_minute, 1)
    on conflict (token_id, bucket) do update set hits = mcp_rate.hits + 1
    returning hits
  ), d as (
    insert into public.mcp_rate (token_id, bucket, hits) values (p_token_id, p_day, 1)
    on conflict (token_id, bucket) do update set hits = mcp_rate.hits + 1
    returning hits
  )
  select (select hits from m), (select hits from d);
$$;

-- Soma a leitura do dia na linha agregada do token.
create or replace function public.mcp_count_read(p_token_id uuid, p_owner text, p_day date)
returns void
language sql
as $$
  insert into public.mcp_audit (token_id, owner_email, tool, outcome, day, calls)
  values (p_token_id, p_owner, '*leitura', 'ok', p_day, 1)
  on conflict (token_id, day, tool) where day is not null do update set calls = mcp_audit.calls + 1;
$$;

-- Retenção de 180 dias do registro (e limpeza dos contadores). Rodar por cron (pg_cron) ou à mão.
create or replace function public.mcp_cleanup()
returns void
language sql
as $$
  delete from public.mcp_audit where created_at < now() - interval '180 days';
  delete from public.mcp_rate where bucket < 'd:' || to_char(now() - interval '2 days', 'YYYY-MM-DD')
    or (bucket like 'm:%' and bucket < 'm:' || to_char(now() - interval '10 minutes', 'YYYY-MM-DD"T"HH24:MI'));
$$;

alter table public.mcp_tokens enable row level security;
alter table public.mcp_audit enable row level security;
alter table public.mcp_rate enable row level security;
