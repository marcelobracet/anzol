-- Fila de capturas de funil (tools/captura, modo fila): o app grava o pedido e os workers
-- (2 VPS em Docker) pegam da mesma tabela. Só a service key acessa; nada é público.

create table public.capturas (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  idioma text,
  nome_interno text,
  limites jsonb not null default '{}'::jsonb, -- {maxTelas, maxCaminhos, maxArquivoMb}
  status text not null default 'na_fila'
    check (status in ('na_fila', 'capturando', 'pronta', 'parou_no_limite', 'falhou', 'cancelada')),
  worker text,
  tentativas integer not null default 0,
  pego_em timestamptz,
  batimento_em timestamptz,
  avisos jsonb not null default '[]'::jsonb,
  -- {telas, arestas, midias, capturaJson}: totais e onde o captura.json completo foi guardado.
  contagens jsonb not null default '{}'::jsonb,
  erro text, -- motivo quando status = 'falhou'
  quiz_id uuid references public.quizzes (id) on delete set null,
  criado_por text references public.studio_users (email) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- Fila: só os pedidos esperando, do mais antigo ao mais novo.
create index capturas_fila on public.capturas (criado_em, id) where status = 'na_fila';
-- Varredura de travadas.
create index capturas_capturando on public.capturas (batimento_em) where status = 'capturando';

create table public.capturas_telas (
  captura_id uuid not null references public.capturas (id) on delete cascade,
  ordem integer not null, -- 0 = tela inicial, na ordem em que foram descobertas
  dados jsonb not null,
  print_url text,
  unique (captura_id, ordem)
);

-- Pega o pedido mais antigo da fila. `for update skip locked` garante que dois workers
-- chamando ao mesmo tempo nunca recebem o mesmo. Devolve 0 linhas se a fila está vazia.
create or replace function public.pegar_proxima_captura(p_worker text)
returns setof public.capturas
language plpgsql
as $$
begin
  return query
  update public.capturas c
  set status = 'capturando', worker = p_worker, tentativas = c.tentativas + 1,
      pego_em = now(), batimento_em = now(), atualizado_em = now()
  where c.id = (
    select f.id from public.capturas f
    where f.status = 'na_fila'
    order by f.criado_em, f.id
    for update skip locked
    limit 1
  )
  returning c.*;
end;
$$;

-- `capturando` sem batimento há mais de p_limite: com tentativas esgotadas vira 'falhou';
-- senão volta para 'na_fila' (as telas parciais são apagadas e a captura recomeça do zero).
create or replace function public.devolver_capturas_travadas(p_limite interval, p_max integer)
returns table (devolvidas integer, falhadas integer)
language plpgsql
as $$
declare
  v_falhadas integer;
  v_devolvidas integer;
begin
  with f as (
    update public.capturas
    set status = 'falhou', erro = 'Sem batimento do worker; tentativas esgotadas', atualizado_em = now()
    where status = 'capturando'
      and coalesce(batimento_em, pego_em) < now() - p_limite
      and tentativas >= p_max
    returning 1
  )
  select count(*) into v_falhadas from f;

  with t as (
    select id from public.capturas
    where status = 'capturando'
      and coalesce(batimento_em, pego_em) < now() - p_limite
      and tentativas < p_max
    for update skip locked
  ), apagadas as (
    delete from public.capturas_telas where captura_id in (select id from t)
  ), u as (
    update public.capturas
    set status = 'na_fila', worker = null, pego_em = null, batimento_em = null,
        avisos = '[]'::jsonb, atualizado_em = now()
    where id in (select id from t)
    returning 1
  )
  select count(*) into v_devolvidas from u;

  return query select v_devolvidas, v_falhadas;
end;
$$;

alter table public.capturas enable row level security;
alter table public.capturas_telas enable row level security;
-- Sem políticas: só a service key (que ignora RLS) lê e grava. As funções ficam fechadas ao resto.
revoke execute on function public.pegar_proxima_captura(text) from public, anon, authenticated;
revoke execute on function public.devolver_capturas_travadas(interval, integer) from public, anon, authenticated;
