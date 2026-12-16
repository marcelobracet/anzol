# PRD 0003 — Captura confiável e visível

Status: em revisão · Dono: Vitral · Revisor: Marcelo · Atualizado: 2026-12-15

## Problema
Em 15/12/2026 uma captura foi pega por um worker chamado `vps-marcelo`, com código antigo. Saíram 15 telas repetidas com o título "15%" e sem print. O mesmo quiz, no código novo, saiu certo. No Studio, só aparecia a palavra "imagem", sem explicar o motivo.

## Objetivo
Toda captura roda num worker em dia, e dá para conferir tela por tela o que veio.

## Requisitos
| # | Requisito | Prioridade |
| --- | --- | --- |
| R1 | O banco não entrega trabalho para worker desatualizado nem sem armazenamento no R2 | deve |
| R2 | Oferta do Swipe Offers só vai para worker com a sessão do site | deve |
| R3 | Print grande, textos e mídias de cada tela, durante e depois da captura | deve |
| R4 | Sem print ou mídia, a tela diz o motivo | deve |
| R5 | A ficha da oferta mostra o andamento da captura do Funil de Vendas e permite capturar de novo | deve |

## Fora
Entender e montar telas com IA: [PRD 0001](../0001-modelagem-inteligente/prd.md).

## Perguntas abertas
- [ ] Onde roda o `vps-marcelo`? Precisa atualizar ou desligar. — Marcelo
