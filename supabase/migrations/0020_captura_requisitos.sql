-- Captura confiável (docs/specs/0003-captura-confiavel): o banco só entrega trabalho a worker em dia.
-- Em 15/12/2026 um worker antigo (`vps-marcelo`) pegou uma captura e gerou 15 telas ruins, sem print.
-- Agora quem pega informa a versão, onde guarda os arquivos e (para ofertas) se tem a sessão do Swipe
-- Offers. Worker antigo chama as funções de 1 argumento, que passam a devolver 0 linhas.
-- Seguro de aplicar antes ou depois de publicar o worker novo (o worker novo cai para a função
-- de 1 argumento enquanto a migration não existe). Ordem de publicação: ver o PR.

create table public.captura_requisitos (
  id boolean primary key default true check (id), -- uma linha só
  versao_minima integer not null default 1 check (versao_minima >= 1),
  atualizado_em timestamptz not null default now()
);
insert into public.captura_requisitos (id, versao_minima) values (true, 1);
alter table public.captura_requisitos enable row level security;
-- Sem políticas: só a service key. Para exigir um worker mais novo: update captura_requisitos set versao_minima = N.

-- Worker antigo: sem versão, sem armazenamento. Nunca recebe trabalho.
create or replace function public.pegar_proxima_captura(p_worker text)
returns setof public.capturas
language plpgsql
as $$
begin
  return;
end;
$$;

create or replace function public.pegar_proxima_captura(p_worker text, p_versao integer, p_armazenamento text)
returns setof public.capturas
language plpgsql
as $$
declare
  v_min integer;
begin
  select versao_minima into v_min from public.captura_requisitos where id;
  if p_versao is null or p_versao < coalesce(v_min, 1) or p_armazenamento is distinct from 'r2' then
    return;
  end if;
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

create or replace function public.pegar_proxima_oferta(p_worker text)
returns setof public.ofertas
language plpgsql
as $$
begin
  return;
end;
$$;

-- Oferta também exige a sessão do Swipe Offers no worker (p_sessao).
create or replace function public.pegar_proxima_oferta(p_worker text, p_versao integer, p_armazenamento text, p_sessao boolean)
returns setof public.ofertas
language plpgsql
as $$
declare
  v_min integer;
begin
  select versao_minima into v_min from public.captura_requisitos where id;
  if p_versao is null or p_versao < coalesce(v_min, 1) or p_armazenamento is distinct from 'r2' or p_sessao is not true then
    return;
  end if;
  return query
  update public.ofertas o
  set status = 'coletando', worker = p_worker, tentativas = o.tentativas + 1,
      pego_em = now(), batimento_em = now(), atualizado_em = now(), motivo = null
  where o.id = (
    select f.id from public.ofertas f
    where f.status = 'na_fila'
    order by f.criado_em, f.id
    for update skip locked
    limit 1
  )
  returning o.*;
end;
$$;

revoke execute on function public.pegar_proxima_captura(text) from public, anon, authenticated;
revoke execute on function public.pegar_proxima_captura(text, integer, text) from public, anon, authenticated;
revoke execute on function public.pegar_proxima_oferta(text) from public, anon, authenticated;
revoke execute on function public.pegar_proxima_oferta(text, integer, text, boolean) from public, anon, authenticated;
