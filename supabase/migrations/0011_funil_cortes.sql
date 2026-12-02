-- Funil por corte (docs/plano-vitral.md, fase 5): cada sessão entra no grupo do seu primeiro evento
-- (dispositivo, país, variante do teste A/B ou UTM do primeiro toque) e as contagens seguem o formato do funnel_stats.
create or replace function public.funnel_breakdown(
  p_quiz_id uuid,
  p_version_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_dimension text
)
returns table (value text, type text, step_id text, sessions bigint)
language sql
stable
set search_path = ''
as $$
  with scoped as (
    select e.*
    from public.events e
    where e.quiz_id = p_quiz_id
      and (p_version_id is null or e.version_id = p_version_id)
      and e.created_at >= p_from and e.created_at < p_to
  ),
  firsts as (
    select distinct on (s.session_id)
      s.session_id,
      case p_dimension
        when 'device' then s.device
        when 'country' then s.country
        when 'ab_variant' then s.ab_variant
        when 'utm_source' then s.utm ->> 'utm_source'
        when 'utm_campaign' then s.utm ->> 'utm_campaign'
        when 'utm_content' then s.utm ->> 'utm_content'
      end as value
    from scoped s
    order by s.session_id, s.id
  )
  select coalesce(f.value, ''), s.type, s.step_id, count(distinct s.session_id)
  from scoped s
  join firsts f on f.session_id = s.session_id
  group by 1, 2, 3;
$$;

revoke execute on function public.funnel_breakdown(uuid, uuid, timestamptz, timestamptz, text) from public, anon, authenticated;
