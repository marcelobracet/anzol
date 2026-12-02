# Teste A/B por versão do quiz

Desenho da fase 2 do [plano](plano-vitral.md). Status: **proposta para o Marcelo validar**, nada implementado.

Segue a sugestão do Marcelo (02/12/2026): a variante é uma **versão publicada** do quiz, não um conjunto de steps. Assim o A/B quase não encosta no editor, e o funil e as respostas, que já filtram por versão, servem para ler o resultado.

## Os três formatos cabem como versões

O formato já é do documento do quiz (`settings.mode` e os steps), então cada formato vira uma versão do mesmo quiz:

| Variante | Como montar a versão |
|---|---|
| A · Quiz + VSL (controle) | `mode: "quiz"` com step `vsl` antes do checkout |
| B · Só quiz | `mode: "quiz"` sem VSL, terminando em `offerTimer` ou resultado com botão de checkout |
| C · Só VSL | `mode: "vsl"` (só o primeiro step VSL aparece) |

Todas precisam de **oferta com `productId`**, senão não há checkout para medir. Hoje o Yoga Facial não tem oferta.

## Como o visitante cai numa versão

1. **Id de visitante.** O `proxy.ts` grava o cookie `anzol_vid` (aleatório, 1 ano, `SameSite=Lax`) quando não existe. Não consulta banco.
2. **Sorteio determinístico.** A página pública lê o experimento ativo do quiz (cacheado, como hoje) e escolhe a versão por `hash(anzol_vid + experiment_id)` contra os pesos. A mesma pessoa cai sempre na mesma versão, sem gravar nada e sem depender de sessão.
3. **Forçar variante por link.** `?ab=B` força a variante B e fica gravado no cookie. Serve para testar cada versão e para rodar o plano original do organograma (uma campanha por variante), se for preciso.
4. **Sem experimento ativo**, nada muda: vale a versão publicada (`published_version_id`).

O cache continua por versão: `loadPublishedQuiz(host, slug)` ganha um irmão `loadQuizVersion(versionId)` com a mesma tag do quiz. A página passa a ler cookie, então deixa de ser estática; o documento em si continua em cache.

## O que muda no rastreamento

Hoje o `track-service` recarrega a versão **publicada** a cada evento, então gravaria a versão errada para quem caiu na B ou na C.

- `TrackRequest` ganha `versionId` (opcional, para não quebrar quem está com a página aberta durante o deploy).
- O servidor aceita o `versionId` só se for a publicada ou uma versão do experimento ativo; senão usa a publicada.
- `events`, `leads` e `checkout_sessions` gravam essa versão. A compra herda a versão pelo `xcod` (PR #29).
- GA4 e Meta recebem a variante como parâmetro (`ab_variant`), para cruzar com o gerenciador de anúncios.

## Banco (migration 0009)

```sql
create table public.experiments (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  name text not null,
  status text not null default 'running' check (status in ('running', 'stopped')),
  variants jsonb not null,  -- [{ "key": "A", "versionId": "...", "weight": 34, "label": "Quiz + VSL" }]
  started_at timestamptz not null default now(),
  stopped_at timestamptz
);
-- No máximo um experimento rodando por quiz.
create unique index experiments_running_idx on public.experiments (quiz_id) where status = 'running';

alter table public.quiz_versions add column if not exists label text;  -- nome legível da versão
```

## Studio

- **Versões:** cada versão ganha um nome ("Quiz + VSL", "Só VSL"). Novo botão "Testar A/B": escolhe 2 ou 3 versões e a divisão (padrão igual), e mostra o link de cada uma com `?ab=`.
- **Encerrar teste:** escolhe a vencedora, que vira a publicada. Os dados ficam guardados no experimento.
- **Painel do experimento (fase 5):** por variante, do início do teste até agora: visitantes, chegaram à VSL ou à oferta, cliques no checkout, compras, receita, conversão e a chance de cada uma ser a melhor.

## Quando dá para declarar vencedora

O organograma pede 10 vendas e ROI ≥ 1,8 por variante. Com 10 vendas, uma diferença como 10 contra 6 ainda é ruído. Proposta:

- O painel mostra a **chance de ser a melhor** (bayesiana, beta-binomial) para compra e para clique no checkout.
- Regra de decisão: vencedora com **≥ 95% de chance de ser a melhor em compra**, ou, se a compra ainda for pouca, ≥ 95% em clique no checkout com pelo menos 300 visitantes por variante, confirmada pelo ROI no gerenciador.
- Mínimo de 7 dias de teste, para pegar dias úteis e fim de semana.

## Arquivos que serão tocados

| Arquivo | Dono hoje | Mudança |
|---|---|---|
| `src/proxy.ts` | — | grava `anzol_vid` |
| `src/app/r/[host]/[[...slug]]/` | — | escolhe a versão |
| `src/features/runtime/load-published.ts` | — | `loadQuizVersion` |
| `src/features/runtime/components/quiz-player.tsx` | **Marcelo** | passar `versionId` ao `useTracker` (uma linha) |
| `src/features/tracking/*` | Vitral | `versionId` no evento |
| `src/features/versions/*`, telas de versões | — | nome da versão e "Testar A/B" |
| `src/features/experiments/` (novo) | Vitral | sorteio, regras e painel |

Nada no schema do documento do quiz nem em `primitives.ts`. O único arquivo do Marcelo é o `quiz-player.tsx`, com uma linha.

## Perguntas para o Marcelo

1. De acordo com o sorteio na página (cookie de visitante) em vez de três campanhas? O `?ab=` mantém o plano de três campanhas possível.
2. Ok passar `versionId` ao tracker no `quiz-player.tsx`?
3. Migration `0009` livre?
