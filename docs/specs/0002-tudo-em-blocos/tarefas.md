# Tarefas 0002 — Tudo em blocos

Status: rascunho · Spec: a escrever (base técnica em [blocos-interativos.md](../../blocos-interativos.md))

As tarefas 2 a 7 mexem em `steps/blocks/schema.ts`: uma de cada vez.

| # | Tarefa | Depende de | Modelo | Estado |
| --- | --- | --- | --- | --- |
| 0 | Escrever a `spec.md` | — | opus | em revisão (marcelobracet/anzol#97) |
| 1 | Extrair os `*Core` das etapas e criar `interactiveOf(step)`. Só refatoração | — | sonnet | em revisão (marcelobracet/anzol#99) |
| 3 | Botão em bloco, Selo no fluxo e estilo comum (abas Estilo e Regras) | spec, 1 | sonnet | em revisão (feat/blocos-3-botao-estilo) |
| 2 | Bloco Opções, converter Pergunta, Funil, Respostas, CSV, GA4 e `track-service.ts` | 1, 3 | sonnet | em revisão (feat/blocos-2-opcoes) |
| 4 | Topo compartilhado: avisos, voltar, progresso. Preload. `editar_navegacao` do MCP sem apagar o topo | spec, 3 | sonnet | em revisão (feat/blocos-4-topo-preload) |
| 5 | Bloco Porcentagens | 3 | sonnet | em revisão (feat/blocos-5-porcentagens) |
| 6 | Formulário, Carregamento e Contador em bloco | 2 | sonnet | em revisão (branch) |
| 7 | Vídeo, Resultado e Depoimentos em bloco; converter Informação (`externalImage`) | 6 | sonnet | em revisão (branch) |
| 8 | Espaço, Divisor, Colunas e Selo nos cantos; tirar os tipos antigos do menu | 7 | sonnet | em revisão (branch) |

A 3 vem antes da 2 porque converter uma Pergunta pode gerar um bloco Botão e um Selo.

Toda tarefa sai com teste de que os documentos existentes continuam iguais.
