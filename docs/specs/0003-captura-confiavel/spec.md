# Spec 0003 — Captura confiável (parte A: R1 e R2)

PRD: `docs/specs/0003-captura-confiavel/prd.md` (branch `docs/demandas`). A parte B (R3, R4, R5: telas do Studio) só entra depois do desenho aprovado.

## Regra
O banco só entrega trabalho a worker que diga quem é:

| Quem pega | Exige |
| --- | --- |
| Captura (`pegar_proxima_captura`) | versão ≥ `captura_requisitos.versao_minima` e armazenamento `r2` |
| Oferta (`pegar_proxima_oferta`) | o mesmo, mais `p_sessao = true` (worker com `SWIPE_SESSAO`) |

Worker antigo chama as funções de 1 argumento (`p_worker`), sem esses dados. Elas continuam existindo e devolvem **0 linhas**: o pedido fica na fila para um worker em dia.

## Banco (`supabase/migrations/0020_captura_requisitos.sql`)
- `captura_requisitos`: uma linha, `versao_minima` (começa em 1). Para barrar workers mais velhos, subir esse número. RLS ligada, sem políticas (só a service key).
- Funções novas: `pegar_proxima_captura(p_worker, p_versao, p_armazenamento)` e `pegar_proxima_oferta(p_worker, p_versao, p_armazenamento, p_sessao)`. Mesma lógica de antes (`for update skip locked`) depois da checagem.
- Execução revogada para `public, anon, authenticated` nas quatro funções.

## Worker (`tools/captura`)
- `src/fila/capacidades.ts`: `VERSAO_WORKER = 1` e `Capacidades {versao, armazenamento, sessaoSwipe}`. O `cli.ts` monta isso a partir de R2 e `SWIPE_SESSAO`.
- Os dois repositórios Supabase mandam as capacidades. Se o banco responde `404 PGRST202` (função nova ainda não existe), caem na função de 1 argumento. Qualquer outro erro é erro.
- Sem R2 o worker avisa no log que não vai receber trabalho.

## Antes e depois da migration
| Worker \ Banco | sem 0020 | com 0020 |
| --- | --- | --- |
| antigo | pega tudo (como hoje) | **não pega nada** |
| novo | cai na função de 1 argumento e pega | pega só se versão/R2/sessão estiverem ok |

Por isso a ordem é: publicar o worker novo em `vps-vitral`, depois aplicar a 0020. O `vps-marcelo` (ou qualquer worker antigo) para de receber trabalho no momento da migration; atualizar ou desligar é a pergunta aberta do PRD.

## Testes
- `tools/captura/test/capacidades.test.ts`: RPC com capacidades, fallback sem migration, worker antigo recebe zero, erro 500 não cai no fallback.
- `src/lib/supabase/captura-requisitos.test.ts`: trava as regras do SQL (versão, R2, sessão, funções antigas sem `update`, revokes).
- A checagem real no Postgres só acontece quando a migration for aplicada (não foi aplicada neste PR).
