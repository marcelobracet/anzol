-- Atribuição de compras: liga a compra da Hotmart à sessão do quiz pelo xcod (= session_id).
-- Ver docs/rastreamento-server-side.md. Os dados de navegação vêm SEMPRE do navegador do lead,
-- gravados no clique do checkout; nunca do webhook (o IP do webhook é da Hotmart).

create table public.checkout_sessions (
  xcod text primary key check (xcod ~ '^[A-Za-z0-9_-]{8,64}$'),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  version_id uuid not null references public.quiz_versions(id) on delete cascade,
  pixel_id text,
  -- Consentimento no momento do clique: sem ele o Purchase não vai para a Meta.
  capi_allowed boolean not null default false,
  fbp text,
  fbc text,
  ip text,
  user_agent text,
  country text,
  source_url text,
  utm jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index checkout_sessions_created_idx on public.checkout_sessions (created_at);
alter table public.checkout_sessions enable row level security;

-- Retenção curta: dados de navegação só servem para casar a compra (janela da Meta é de 7 dias).
create or replace function public.purge_checkout_sessions(p_days integer default 30)
returns integer
language sql
set search_path = ''
as $$
  with gone as (
    delete from public.checkout_sessions where created_at < now() - make_interval(days => p_days) returning 1
  )
  select count(*)::integer from gone;
$$;

alter table public.purchases
  add column if not exists xcod text,
  add column if not exists version_id uuid references public.quiz_versions(id) on delete set null,
  add column if not exists utm jsonb not null default '{}'::jsonb;
create index if not exists purchases_xcod_idx on public.purchases (xcod) where xcod is not null;

-- Nova assinatura: grava a atribuição na primeira vez; reenvios só atualizam status e completam o que faltava.
drop function if exists public.record_purchase(text, uuid, text, text, text, text, text, numeric, text, timestamptz);
create or replace function public.record_purchase(
  p_order_id text,
  p_quiz_id uuid,
  p_product_id text,
  p_status text,
  p_first_name text,
  p_city text,
  p_country text,
  p_amount numeric,
  p_currency text,
  p_created_at timestamptz,
  p_xcod text default null,
  p_version_id uuid default null,
  p_utm jsonb default '{}'::jsonb
)
returns void
language sql
set search_path = ''
as $$
  insert into public.purchases (order_id, quiz_id, product_id, status, first_name, city, country, amount, currency, created_at, xcod, version_id, utm)
  values (p_order_id, p_quiz_id, p_product_id, p_status, p_first_name, p_city, p_country, p_amount, p_currency, p_created_at, p_xcod, p_version_id, coalesce(p_utm, '{}'::jsonb))
  on conflict (order_id) do update
    set status = excluded.status,
        quiz_id = coalesce(public.purchases.quiz_id, excluded.quiz_id),
        xcod = coalesce(public.purchases.xcod, excluded.xcod),
        version_id = coalesce(public.purchases.version_id, excluded.version_id),
        utm = case when public.purchases.utm = '{}'::jsonb then excluded.utm else public.purchases.utm end;
$$;

revoke execute on function public.record_purchase(text, uuid, text, text, text, text, text, numeric, text, timestamptz, text, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.purge_checkout_sessions(integer) from public, anon, authenticated;
