# Demandas

Lista única do que falta fazer. Cada demanda tem um arquivo com o que é, onde mexe e quando está pronta. Quem pega uma demanda muda o estado aqui no mesmo PR.

Desenhos: canvas "Anzol Studio · Telas" (https://claude.ai/artifact/D61PbRcM1itcJjJxMW3E6w). Tela nova só vai para o código depois de desenhada lá e aprovada.

| # | Demanda | Estado | Depende de | Modelo |
|---|---|---|---|---|
| 01 | [Núcleo dos blocos](01-blocos-nucleo.md) | em andamento | nada | sonnet |
| 02 | [Bloco de Opções](02-blocos-opcoes.md) | na fila | 01 | sonnet |
| 03 | [Demais blocos interativos](03-blocos-interativos.md) | na fila | 02 | sonnet |
| 04 | [Topo em blocos e preload](04-blocos-topo.md) | na fila | 01 | sonnet |
| 05 | [Botão em bloco e estilo comum](05-blocos-estilo.md) | na fila | 01 | opus no schema, sonnet no painel |
| 06 | [Bloco de Porcentagens](06-blocos-porcentagens.md) | na fila | 01 | sonnet |
| 07 | [Workers e o que foi capturado](07-captura-workers.md) | em andamento | nada | sonnet |
| 08 | [LLM na captura](08-captura-llm.md) | decisão em andamento | nada | opus |
| 09 | [Sobras de entregas](09-sobras.md) | na fila | ver arquivo | sonnet |

## Regras

- PR pequeno, um por demanda ou por parte dela. Rodar lint, typecheck e vitest antes de subir.
- `src/features/quiz/document/schema.ts`, `steps/*/schema.ts`, `steps/shared/primitives.ts` e o player são área do Marcelo: avisar no PR. Campo novo sempre opcional.
- Quiz publicado não pode mudar de aparência nem de números por causa de uma demanda destas.
- Duas pessoas (ou sessões) não mexem nos mesmos arquivos ao mesmo tempo. As demandas 02 a 06 mexem em `steps/blocks/schema.ts`: uma de cada vez.
- Modelo: `haiku` para buscar e extrair, `sonnet` para código, `opus` para arquitetura e decisão.
