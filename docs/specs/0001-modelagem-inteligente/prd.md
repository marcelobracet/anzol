# PRD 0001 — Modelagem inteligente de funis com IA

Status: em revisão · Dono: Marcelo · Revisor: Vitral · Atualizado: 2026-12-15

## Problema
A importação de funil (`docs/importar-funil.md`) já captura o quiz inteiro (53 telas no da Mimika) e monta um rascunho, mas o rascunho ainda pede horas de trabalho manual:

1. O mapeamento por regras (`src/features/importacao/mapear.ts`) não enxerga a tela: cards com imagem, sliders, prova social e resultado com gráfico viram "adaptada" ou "sem equivalente".
2. A tradução é frase a frase (`traduzir.ts`): perde o tom, não localiza e carrega números e depoimentos do concorrente para o nosso quiz (ex.: "+2 millones … eligieron Juvena").
3. Nenhuma imagem é produzida: cada `[IMG]` vira trabalho manual.

Quem sente: o time (Marcelo, Vitral, Harus) a cada oferta nova modelada.

## Objetivo
Colar o link da oferta (Swipe Offers ou do quiz) e a língua alvo, e receber um rascunho em etapas Blocos com copy localizada e imagens modeladas, pronto para revisão humana, para o time gastar o tempo em criativos e VSL.

## Métricas de sucesso
| Métrica | Hoje | Meta |
| --- | --- | --- |
| Tempo do link ao quiz publicado | horas | < 30 min de trabalho humano |
| Telas mapeadas sem marcação `[SEM EQUIVALENTE]` | baixo (a medir) | ≥ 90% no gabarito |
| Imagens resolvidas sem trabalho manual | 0% | ≥ 70% |
| Custo de IA por funil | — | ≤ US$ 4 |

## Escopo
- Dentro: entender telas pelo print, adaptar a copy do funil inteiro, modelar imagens, montar em Blocos, revisar contra o original, registrar custo por passo.
- Fora: criativos e VSL (skills `video-remake`, `elevenlabs-voiceover`), checkout e Hotmart, publicar sem humano.

## Fluxo do usuário
1. No Studio, em "Importar funil", cola o link e escolhe a língua (e a oferta nossa, para a copy).
2. Acompanha o progresso por passo: capturar → entender → adaptar copy → imagens → montar → revisar.
3. Abre a proposta: vê lado a lado original e nosso, com as marcações `[REVISAR]` e `[TROCAR]` que faltam.
4. Resolve as marcações, aprova e publica.

## Requisitos
| # | Requisito | Prioridade |
| --- | --- | --- |
| R1 | Cada passo é um status da fila de `capturas`, com resultado salvo e retomada no passo que falhou | deve |
| R2 | Entender tela: tipo de etapa, blocos e papel de cada imagem, com saída validada por zod | deve |
| R3 | Copy do funil inteiro adaptada numa chamada, com glossário e tom consistentes | deve |
| R4 | Número sem fonte, depoimento do concorrente, antes e depois, promessa de idade ou prazo e nome do concorrente viram `[REVISAR]` e travam a publicação | deve |
| R5 | Imagens: Pexels para foto de pessoa, geração com referência para ilustração; antes e depois nunca é gerado | deve |
| R6 | Rascunho em etapas Blocos, respeitando um bloco interativo por etapa | deve |
| R7 | Revisão automática compara prints do original e da nossa prévia e propõe ajustes pelo MCP (até 2 voltas) | pode |
| R8 | Custo, tokens e duração de cada passo gravados por captura | deve |
| R9 | Gabarito de telas anotadas (Mimika + 4 quizzes) e evals rodando antes de mudar prompt ou modelo | deve |

## Riscos e restrições
- Propriedade intelectual: nunca reaproveitar mídia, pessoas ou marca do concorrente; a estrutura pode ser modelada, o conteúdo não.
- Políticas da Meta (antes e depois, atributos pessoais, promessas): tratadas por R4.
- Custo de IA: teto por funil (R8) e aviso no Studio ao passar dele.
- Sites que bloqueiam automação continuam falhando na captura (limite já conhecido).

## Perguntas abertas
- [ ] Passos de IA com chave de API (custo por uso) ou com a assinatura do Claude no worker (teto de uso)? — Marcelo e Vitral
- [ ] "Tudo é bloco" aprovado? Se sim, o passo de montar gera só Blocos. — Marcelo
- [ ] Língua e país padrão quando o pedido não diz. — Marcelo
- [ ] Limite de imagens geradas por funil antes de pedir aprovação. — Vitral
