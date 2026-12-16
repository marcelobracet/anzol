---
name: sdd
description: Spec-Driven Development do Anzol. Use para escrever PRD, spec ou tarefas de uma funcionalidade, ou antes de implementar qualquer mudança que não seja trivial (schema, migration, MCP, worker, editor, runtime).
---

# SDD no Anzol

Processo completo: `docs/sdd/README.md`. Modelos: `docs/sdd/templates/`. Índice: `docs/specs/README.md`.

## Antes de qualquer coisa
1. Procure em `docs/specs/` (e nos documentos antigos de `docs/`) a spec relacionada ao pedido. Leia inteira.
2. Identifique a fase pedida: PRD, spec, tarefas ou implementação. Se o pedido é implementar algo sem spec e não é trivial, proponha escrever o PRD primeiro.

## PRD
- Copie `docs/sdd/templates/prd.md` para `docs/specs/NNNN-slug/prd.md` (próximo número livre do índice).
- Preencha com o que o pedido diz. O que faltar vira pergunta aberta com dono; pergunte ao usuário só o que bloqueia (problema, métrica de sucesso, escopo).
- Sem solução técnica no PRD. Atualize o índice.

## Spec
- Leia o PRD e o código envolvido antes de escrever. Cite caminhos reais de arquivo.
- Preencha todas as seções do modelo; seção que não se aplica fica com "não se aplica" e o motivo.
- Critérios de aceite como "dado/quando/então", um por requisito do PRD.
- Funcionalidade com IA: modelo, prompt em arquivo versionado, saída em zod, custo, evals e falha.
- Registre decisões com alternativas descartadas.

## Tarefas
- PRs pequenos e independentes, cada um passando em `typecheck`, `lint` e `test`.
- Ordem: dados e contratos primeiro, depois lógica, depois tela.

## Implementação
- Implemente uma tarefa por vez. Releia a seção da spec antes.
- Se precisar divergir da spec, atualize a spec no mesmo PR e diga no PR o que mudou e por quê.
- Marque a tarefa como feita em `tarefas.md` e atualize o status no índice.
- No PR, preencha o template (`.github/pull_request_template.md`) citando a spec e os critérios de aceite cobertos.
