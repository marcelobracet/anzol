-- Teste A/B por versão do quiz (docs/ab-por-versao.md).
-- Cada variante é uma versão publicada (imutável). O sorteio é feito na página, pelo cookie do visitante;
-- o banco só guarda o experimento. A versão vista vai em events.version_id e, pelo xcod, na compra.

create table public.experiments (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  status text not null default 'running' check (status in ('running', 'stopped')),
  -- [{ "key": "A", "versionId": "...", "weight": 50, "label": "Quiz + VSL" }]
  variants jsonb not null check (jsonb_typeof(variants) = 'array' and jsonb_array_length(variants) between 2 and 3),
  winner_version_id uuid references public.quiz_versions(id) on delete set null,
  started_at timestamptz not null default now(),
  stopped_at timestamptz
);

-- No máximo um experimento rodando por quiz.
create unique index experiments_running_idx on public.experiments (quiz_id) where status = 'running';
create index experiments_quiz_idx on public.experiments (quiz_id, started_at desc);
alter table public.experiments enable row level security;
