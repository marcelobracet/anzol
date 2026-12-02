-- Duplicar versão: cria a próxima versão com o mesmo documento, sem mudar a que está no ar
-- (ex.: teste A/A, ou ter duas variantes iguais antes de ajustar uma pelo rascunho).
create or replace function public.duplicate_quiz_version(p_quiz_id uuid, p_version_id uuid, p_created_by text)
returns table (version_id uuid, version_number integer)
language plpgsql
set search_path = ''
as $$
declare
  v_document jsonb;
  v_schema integer;
  v_number integer;
  v_id uuid;
begin
  -- Trava o quiz para a numeração não colidir com uma publicação simultânea.
  perform 1 from public.quizzes q where q.id = p_quiz_id and q.status <> 'archived' for update;
  if not found then
    raise exception 'quiz_not_found';
  end if;

  select qv.document, qv.schema_version into v_document, v_schema
  from public.quiz_versions qv
  where qv.id = p_version_id and qv.quiz_id = p_quiz_id;
  if not found then
    raise exception 'version_not_found';
  end if;

  select coalesce(max(qv.version_number), 0) + 1 into v_number
  from public.quiz_versions qv
  where qv.quiz_id = p_quiz_id;

  insert into public.quiz_versions (quiz_id, version_number, schema_version, document, created_by)
  values (p_quiz_id, v_number, v_schema, v_document, p_created_by)
  returning id into v_id;

  return query select v_id, v_number;
end;
$$;

revoke execute on function public.duplicate_quiz_version(uuid, uuid, text) from public, anon, authenticated;
