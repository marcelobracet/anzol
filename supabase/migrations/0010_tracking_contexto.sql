-- Contexto do visitante em cada evento e na sessão de checkout (docs/plano-vitral.md, fase 7).
-- visitor_id: cookie anzol_vid (1 ano, entre sessões). device: derivado do user agent.
-- referrer e fbclid: só no quiz_start (primeiro toque). ab_variant: chave da variante do teste A/B.
alter table public.events
  add column if not exists visitor_id text,
  add column if not exists device text check (device in ('mobile', 'tablet', 'desktop')),
  add column if not exists country text,
  add column if not exists referrer text,
  add column if not exists fbclid text,
  add column if not exists ab_variant text;
create index if not exists events_visitor_idx on public.events (quiz_id, visitor_id);

alter table public.checkout_sessions
  add column if not exists visitor_id text,
  add column if not exists ab_variant text;
