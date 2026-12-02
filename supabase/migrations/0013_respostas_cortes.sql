-- Respostas filtradas por um grupo do corte (docs/plano-vitral.md, fase 5), ex.: só "mobile" ou só uma campanha.
-- O grupo de cada sessão é o do seu primeiro evento, igual ao funnel_breakdown (0011).

-- Sessões do período com o valor do corte no primeiro evento.
create or replace function public.session_segment(
  p_quiz_id uuid, p_version_id uuid, p_from timestamptz, p_to timestamptz, p_dimension text
)
returns table (session_id text, value text)
language sql
stable
set search_path = ''
as $$
  select distinct on (e.session_id)
    e.session_id,
    coalesce(case p_dimension
      when 'device' then e.device
      when 'country' then e.country
      when 'ab_variant' then e.ab_variant
      when 'utm_source' then e.utm ->> 'utm_source'
      when 'utm_campaign' then e.utm ->> 'utm_campaign'
      when 'utm_content' then e.utm ->> 'utm_content'
    end, '')
  from public.events e
  where e.quiz_id = p_quiz_id
    and (p_version_id is null or e.version_id = p_version_id)
    and e.created_at >= p_from and e.created_at < p_to
  order by e.session_id, e.id;
$$;

create or replace function public.session_depth_segment(
  p_quiz_id uuid, p_version_id uuid, p_from timestamptz, p_to timestamptz, p_dimension text, p_value text
)
returns table (viewed integer, sessions bigint)
language sql
stable
set search_path = ''
as $$
  select per_session.viewed, count(*)
  from (
    select e.session_id, count(distinct e.step_id)::integer as viewed
    from public.events e
    join public.session_segment(p_quiz_id, p_version_id, p_from, p_to, p_dimension) g
      on g.session_id = e.session_id and g.value = coalesce(p_value, '')
    where e.quiz_id = p_quiz_id
      and e.type = 'step_view'
      and (p_version_id is null or e.version_id = p_version_id)
      and e.created_at >= p_from and e.created_at < p_to
    group by e.session_id
  ) per_session
  group by per_session.viewed;
$$;

create or replace function public.answer_distribution_segment(
  p_quiz_id uuid, p_version_id uuid, p_from timestamptz, p_to timestamptz, p_dimension text, p_value text
)
returns table (step_id text, option_id text, sessions bigint)
language sql
stable
set search_path = ''
as $$
  select a.step_id, opt.option_id, count(distinct a.session_id)
  from public.latest_answers(p_quiz_id, p_version_id, p_from, p_to) a
  join public.session_segment(p_quiz_id, p_version_id, p_from, p_to, p_dimension) g
    on g.session_id = a.session_id and g.value = coalesce(p_value, '')
  cross join lateral unnest(a.option_ids) as opt(option_id)
  group by grouping sets ((a.step_id, opt.option_id), (a.step_id));
$$;

-- Mesmo resultado do recent_responses (0006), só com as sessões do grupo.
create or replace function public.recent_responses_segment(
  p_quiz_id uuid, p_version_id uuid, p_from timestamptz, p_to timestamptz,
  p_dimension text, p_value text, p_search text, p_limit integer, p_offset integer
)
returns table (
  session_id text, started_at timestamptz, last_at timestamptz, steps_viewed integer,
  answers jsonb, lead_name text, lead_email text, lead_phone text, utm jsonb, total bigint
)
language sql
stable
set search_path = ''
as $$
  with segment as (
    select g.session_id
    from public.session_segment(p_quiz_id, p_version_id, p_from, p_to, p_dimension) g
    where g.value = coalesce(p_value, '')
  ),
  sessions as (
    select e.session_id,
           min(e.created_at) as started_at,
           max(e.created_at) as last_at,
           count(distinct e.step_id) filter (where e.type = 'step_view')::integer as steps_viewed,
           (array_agg(e.utm order by e.id))[1] as utm
    from public.events e
    join segment s on s.session_id = e.session_id
    where e.quiz_id = p_quiz_id
      and (p_version_id is null or e.version_id = p_version_id)
      and e.created_at >= p_from and e.created_at < p_to
    group by e.session_id
  ),
  answers as (
    select a.session_id, jsonb_object_agg(a.step_id, to_jsonb(a.option_ids)) as answers
    from public.latest_answers(p_quiz_id, p_version_id, p_from, p_to) a
    join segment s on s.session_id = a.session_id
    group by a.session_id
  ),
  leads as (
    select distinct on (l.session_id) l.session_id, l.name, l.email, l.phone_e164
    from public.leads l
    where l.quiz_id = p_quiz_id
    order by l.session_id, l.created_at desc
  ),
  joined as (
    select s.session_id, s.started_at, s.last_at, s.steps_viewed,
           coalesce(a.answers, '{}'::jsonb) as answers,
           l.name as lead_name, l.email as lead_email, l.phone_e164 as lead_phone, s.utm
    from sessions s
    left join answers a on a.session_id = s.session_id
    left join leads l on l.session_id = s.session_id
    where (a.session_id is not null or l.session_id is not null or s.steps_viewed > 1)
      and (
        coalesce(p_search, '') = ''
        or l.name ilike '%' || p_search || '%'
        or l.email ilike '%' || p_search || '%'
        or l.phone_e164 ilike '%' || p_search || '%'
      )
  )
  select j.*, count(*) over () as total
  from joined j
  order by j.last_at desc
  limit least(greatest(p_limit, 1), 500) offset greatest(p_offset, 0);
$$;

revoke execute on function public.session_segment(uuid, uuid, timestamptz, timestamptz, text) from public, anon, authenticated;
revoke execute on function public.session_depth_segment(uuid, uuid, timestamptz, timestamptz, text, text) from public, anon, authenticated;
revoke execute on function public.answer_distribution_segment(uuid, uuid, timestamptz, timestamptz, text, text) from public, anon, authenticated;
revoke execute on function public.recent_responses_segment(uuid, uuid, timestamptz, timestamptz, text, text, text, integer, integer) from public, anon, authenticated;
