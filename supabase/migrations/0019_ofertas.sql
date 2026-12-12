-- Coletor de ofertas do Swipe Offers (tools/captura, src/ofertas): o app grava o pedido (um link) e o
-- worker baixa anúncios e arquivos do funil, guarda os links e enfileira a captura do quiz em `capturas`.
-- Mesmo desenho da fila de capturas (0016): só a service key acessa; nada é público.
-- (O pedido original falava em 0018_ofertas; o 0018 já é capturas_resultado, então esta é a 0019.)

create table public.ofertas (
  id uuid primary key default gen_random_uuid(),
  fonte text not null default 'swipeoffers' check (fonte in ('swipeoffers')),
  fonte_id text not null, -- id do swipe file na fonte (último segmento de /swipe-files/<id>)
  url text not null,
  titulo text,
  status text not null default 'na_fila'
    check (status in ('na_fila', 'coletando', 'pronta', 'parou', 'falhou', 'cancelada')),
  -- Por que parou/falhou. 'sessao_expirada' = o Swipe Offers pediu login de novo.
  motivo text,
  -- {funilUrl (limpo), funilUrlOriginal, checkoutUrl, libraryUrl, libraryPageId, libraryUrlCanonica, contentUrl}
  links jsonb not null default '{}'::jsonb,
  publico jsonb, -- JSON bruto de /api/swipes/<id>/publico (formato não garantido)
  -- {passo, passos[], arquivosFeitos, arquivosTotal, bytesBaixados}: o que a tela "Coletando" mostra.
  progresso jsonb not null default '{}'::jsonb,
  avisos jsonb not null default '[]'::jsonb,
  worker text,
  tentativas integer not null default 0,
  pego_em timestamptz,
  batimento_em timestamptz,
  captura_id uuid references public.capturas (id) on delete set null,
  criado_por text references public.studio_users (email) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  total_bytes bigint not null default 0,
  unique (fonte, fonte_id)
);
create index ofertas_fila on public.ofertas (criado_em, id) where status = 'na_fila';
create index ofertas_coletando on public.ofertas (batimento_em) where status = 'coletando';

create table public.ofertas_arquivos (
  id uuid primary key default gen_random_uuid(),
  oferta_id uuid not null references public.ofertas (id) on delete cascade,
  pasta text not null, -- 'ADS', 'FUNIL', ou qualquer nome de pasta da oferta
  nome text not null, -- último segmento do path da origem, decodificado
  tipo text not null, -- video | imagem | audio | documento | outro
  bytes bigint not null default 0,
  url_origem text not null, -- sem o parâmetro k (token da sessão)
  chave_armazenamento text, -- onde o arquivo ficou no armazenamento; nulo se não baixou
  preview jsonb, -- {poster, gif, thumb} vindos de `previews` do Swipe Offers
  status text not null default 'ok' check (status in ('ok', 'falhou')),
  erro text,
  unique (oferta_id, pasta, nome)
);
create index ofertas_arquivos_oferta on public.ofertas_arquivos (oferta_id, pasta, nome);

-- Pega a oferta mais antiga da fila. `for update skip locked`: dois workers nunca pegam a mesma.
create or replace function public.pegar_proxima_oferta(p_worker text)
returns setof public.ofertas
language plpgsql
as $$
begin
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

-- `coletando` sem batimento há mais de p_limite: com tentativas esgotadas vira 'falhou'; senão volta
-- para 'na_fila' (arquivos parciais apagados do banco; o worker baixa tudo de novo).
create or replace function public.devolver_ofertas_travadas(p_limite interval, p_max integer)
returns table (devolvidas integer, falhadas integer)
language plpgsql
as $$
declare
  v_falhadas integer;
  v_devolvidas integer;
begin
  with f as (
    update public.ofertas
    set status = 'falhou', motivo = 'Sem batimento do worker; tentativas esgotadas', atualizado_em = now()
    where status = 'coletando'
      and coalesce(batimento_em, pego_em) < now() - p_limite
      and tentativas >= p_max
    returning 1
  )
  select count(*) into v_falhadas from f;

  with t as (
    select id from public.ofertas
    where status = 'coletando'
      and coalesce(batimento_em, pego_em) < now() - p_limite
      and tentativas < p_max
    for update skip locked
  ), apagados as (
    delete from public.ofertas_arquivos where oferta_id in (select id from t)
  ), u as (
    update public.ofertas
    set status = 'na_fila', worker = null, pego_em = null, batimento_em = null,
        progresso = '{}'::jsonb, total_bytes = 0, atualizado_em = now()
    where id in (select id from t)
    returning 1
  )
  select count(*) into v_devolvidas from u;

  return query select v_devolvidas, v_falhadas;
end;
$$;

alter table public.ofertas enable row level security;
alter table public.ofertas_arquivos enable row level security;
-- Sem políticas: só a service key (que ignora RLS) lê e grava. As funções ficam fechadas ao resto.
revoke execute on function public.pegar_proxima_oferta(text) from public, anon, authenticated;
revoke execute on function public.devolver_ofertas_travadas(interval, integer) from public, anon, authenticated;
