# Spec-Driven Development no Anzol

Por que: o Anzol é construído por pessoas e por agentes (Claude Code no chat, workers na VPS, MCP). O agente acerta mais quando o pedido chega com contexto escrito: o que queremos, por quê, e qual é o contrato. SDD transforma esse contexto em arquivos versionados no repositório, que qualquer pessoa ou agente lê antes de mexer no código.

## O fluxo

```
ideia ──► PRD ──► Spec ──► Tarefas ──► PRs (1 por tarefa) ──► Spec atualizada
          por quê   como     ordem       código + testes        fonte da verdade
```

| Fase | Arquivo | Responde | Quem aprova |
| --- | --- | --- | --- |
| PRD | `prd.md` | Qual problema, para quem, o que é sucesso, o que fica de fora | Marcelo ou Vitral (dono da área) |
| Spec | `spec.md` | Dados, schema, contratos, estados, erros, segurança, critérios de aceite | O outro (revisão cruzada) |
| Tarefas | `tarefas.md` | Ordem dos PRs, dependências, testes de cada um | Quem implementa |
| Implementação | PRs | Código que cumpre a spec | Revisão normal de PR |

Regra de ouro: **a spec é a fonte da verdade.** Se o código precisou mudar o combinado, o mesmo PR atualiza a spec. Spec desatualizada é bug.

## Onde fica

```
docs/
  sdd/
    README.md            este processo
    templates/           prd.md, spec.md, tarefas.md
  specs/
    README.md            índice de todas as specs com status
    0001-modelagem-inteligente/
      prd.md
      spec.md
      tarefas.md
```

Numeração sequencial de 4 dígitos + slug curto. O status vive no topo de cada arquivo: `rascunho`, `em revisão`, `aprovado`, `implementado`, `substituído por NNNN`.

## Quando usar

| Situação | O que escrever |
| --- | --- |
| Funcionalidade nova, mudança de schema, migration, contrato do MCP, fluxo do worker | PRD + Spec + Tarefas |
| Mudança média dentro de uma funcionalidade existente | Atualizar a spec existente + tarefa |
| Bug pequeno, texto, estilo, refatoração sem mudar comportamento | Nada: só o PR |

## Como pedir ao Claude

A skill `.claude/skills/sdd` guia o agente em cada fase. Exemplos de pedido:

- "Escreva o PRD para importar quizzes com imagens modeladas." → gera `docs/specs/NNNN-slug/prd.md` a partir do modelo e pergunta o que faltar.
- "Faça a spec da 0001." → lê o PRD, o código envolvido e escreve `spec.md`.
- "Quebre a 0001 em tarefas." → `tarefas.md` com PRs pequenos.
- "Implemente a tarefa 2 da 0001." → lê a spec, implementa só aquela tarefa, com testes, e cita a spec no PR.

## Boas práticas

- PRD sem solução técnica; spec sem justificar o negócio de novo (aponta para o PRD).
- Critérios de aceite escritos como teste: "dado X, quando Y, então Z".
- Toda decisão com alternativa descartada registrada em "Decisões" da spec, com o motivo. Evita rediscutir o mesmo assunto.
- Perguntas abertas ficam no fim do arquivo com dono; a spec só vai para `aprovado` sem perguntas abertas.
- Funcionalidade com IA: a spec define modelo, formato de saída (schema zod), custo esperado, como medir qualidade (gabarito/evals) e o que acontece quando a IA falha.
