-- Propostas do MCP e histórico do rascunho (docs/mcp-contrato.md, "Propostas e histórico").
-- Só a service key acessa; nada é público (RLS ligada, sem políticas), como em 0014/0015.

-- Mudança proposta num quiz que o MCP não pode editar direto. O rascunho só muda quando uma pessoa aceita.
create table public.quiz_propostas (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  -- draft_revision sobre a qual a proposta foi gerada.
  revisao_base integer not null check (revisao_base >= 0),
  -- E-mail do dono do token (origem 'mcp') ou da pessoa (origem 'editor').
  autor text not null,
  origem text not null check (origem in ('mcp', 'importacao', 'editor')),
  -- 'aberta' tem item pendente; 'parcial' = parte aceita, parte recusada ou obsoleta.
  status text not null default 'aberta' check (status in ('aberta', 'aceita', 'recusada', 'parcial', 'obsoleta')),
  resumo text not null default '' check (char_length(resumo) <= 200),
  -- [{ id, tipo, alvo, acao, rotulo, antes, depois, apos?, campos?, status, motivo? }]
  -- tipo: etapa | ordem | tema | navegacao | oferta; status: pendente | aceito | recusado | obsoleto.
  itens jsonb not null default '[]'::jsonb,
  -- Rascunho em revisao_base e documento proposto (já validado): servem para acrescentar operações e para a prévia.
  documento_base jsonb not null,
  documento_proposto jsonb not null,
  criado_em timestamptz not null default now(),
  decidido_em timestamptz,
  decidido_por text
);
create index quiz_propostas_quiz on public.quiz_propostas (quiz_id, status, criado_em desc);
create index quiz_propostas_abertas on public.quiz_propostas (quiz_id) where status = 'aberta';

-- Toda alteração do rascunho, de qualquer origem. O Studio agrupa por sessão de edição (10 min): a mesma
-- entrada vai sendo atualizada (revisao_depois, documento_depois, atualizado_em) enquanto ninguém mais grava.
create table public.quiz_historico (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  revisao_antes integer not null,
  revisao_depois integer not null,
  autor text not null,
  origem text not null check (origem in ('editor', 'mcp', 'proposta', 'desfazer', 'restaurar', 'importacao')),
  resumo text not null default '',
  -- Estado antes e depois da entrada: é o que "desfazer" e "restaurar até aqui" usam. Com até 60 etapas por
  -- documento, dois por entrada cabem; se pesar, guarda-se só o depois e o antes vem da entrada anterior.
  documento_antes jsonb not null,
  documento_depois jsonb not null,
  proposta_id uuid references public.quiz_propostas (id) on delete set null,
  -- Entrada que esta desfez (origem 'desfazer').
  desfaz_id uuid references public.quiz_historico (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index quiz_historico_quiz on public.quiz_historico (quiz_id, criado_em desc, revisao_depois desc);

alter table public.quiz_propostas enable row level security;
alter table public.quiz_historico enable row level security;
