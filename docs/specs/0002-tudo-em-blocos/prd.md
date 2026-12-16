# PRD 0002 — Tudo em blocos

Status: em revisão · Dono: Vitral · Revisor: Marcelo · Atualizado: 2026-12-15

## Problema
Só a etapa Blocos tem estilo completo de texto e imagem. Pergunta, formulário, carregamento e as outras são fixas: não dá para mudar a ordem, o visual nem juntar elementos. Faltam também elementos comuns nos funis que modelamos: barra de avisos, preload com a logo e porcentagens animadas.

## Objetivo
Todo elemento de toda página é um bloco, com personalização completa, inclusive botão, voltar e barra de progresso.

## Métricas de sucesso
| Métrica | Hoje | Meta |
| --- | --- | --- |
| Tipos de etapa que viram Blocos sem perder nada | 0 | todos |
| Quizzes publicados que mudam sem ninguém editar | — | 0 |
| Funil e Respostas de etapa convertida | — | contam junto com o histórico |

## Escopo
- Dentro: blocos interativos, topo compartilhado, botão em bloco, estilo e regras comuns, barra de avisos, preload, porcentagens animadas, converter etapa.
- Fora: mais de um bloco interativo por etapa, conversão automática de quizzes existentes.

## Requisitos
| # | Requisito | Prioridade |
| --- | --- | --- |
| R1 | Cada tipo de etapa tem um bloco equivalente; no máximo um interativo por etapa | deve |
| R2 | "Converter em Blocos" não perde campo e mantém o `stepId` | deve |
| R3 | Barra de avisos, voltar e barra de progresso são blocos do quiz todo; dá para escolher em quais etapas aparecem | deve |
| R4 | Todo bloco tem as abas Conteúdo, Estilo e Regras; o estilo vem do tema, depois do tipo, depois do bloco | deve |
| R5 | Porcentagens em card com círculo, barra ou círculo único; o número sobe junto, do vermelho ao amarelo e ao verde | deve |
| R6 | Preload com fundo e logo do app, sem segurar a página | deve |
| R7 | Copiar estilo, voltar ao tema e aplicar em todos do mesmo tipo | pode |
| R8 | Blocos Espaço, Divisor, Colunas e Selo fixo | pode |

## Desenho
Aprovado pelo Vitral em 15/12/2026, no canvas "Anzol Studio · Telas" (https://claude.ai/artifact/D61PbRcM1itcJjJxMW3E6w): "tudo é bloco", "barra de avisos e preload", "bloco de porcentagens animadas" e "estilo e regras de qualquer bloco".

## Riscos e restrições
- Mexe no schema e no player, área do Marcelo. Campos novos sempre opcionais.
- A primeira tela não pode ficar mais lenta.

## Perguntas abertas
As 4 do fim de [blocos-interativos.md](../../blocos-interativos.md), todas para o Marcelo:
- [ ] Um interativo por etapa?
- [ ] Extrair os `*Core` (uma fonte só) ou duplicar?
- [ ] Quem faz o player?
- [ ] Algum problema em manter o `stepId` com versões e A/B?
