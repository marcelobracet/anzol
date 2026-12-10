-- MCP do Anzol (docs/mcp-contrato.md, fase 2): edição direta de quiz novo.
-- Um quiz criado pelo MCP (origem_mcp) pode ser editado direto pelo MCP até alguém abri-lo no
-- editor do Studio (aberto_no_studio_em). Daí em diante, só proposta (fase 3).
alter table public.quizzes
  add column origem_mcp boolean not null default false,
  add column aberto_no_studio_em timestamptz;

-- Escritas têm contador próprio (20/min): buckets 'wm:<minuto>' e 'wd:<dia>'. A limpeza passa a
-- cobrir os dois.
create or replace function public.mcp_cleanup()
returns void
language sql
as $$
  delete from public.mcp_audit where created_at < now() - interval '180 days';
  delete from public.mcp_rate where bucket < 'd:' || to_char(now() - interval '2 days', 'YYYY-MM-DD')
    or (bucket like 'm:%' and bucket < 'm:' || to_char(now() - interval '10 minutes', 'YYYY-MM-DD"T"HH24:MI'))
    or (bucket like 'wd:%' and bucket < 'wd:' || to_char(now() - interval '2 days', 'YYYY-MM-DD'))
    or (bucket like 'wm:%' and bucket < 'wm:' || to_char(now() - interval '10 minutes', 'YYYY-MM-DD"T"HH24:MI'));
$$;
