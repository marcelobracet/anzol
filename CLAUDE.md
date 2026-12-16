# Anzol — instruções para agentes

Leia também `AGENTS.md` (regras do Next.js desta versão).

## Como trabalhamos: Spec-Driven Development (SDD)

Toda mudança que não é trivial passa por documentos antes do código. O processo completo está em `docs/sdd/README.md`; os modelos estão em `docs/sdd/templates/`.

1. **PRD** (`docs/specs/NNNN-slug/prd.md`): o problema, para quem, o que é sucesso e o que fica de fora. Sem código.
2. **Spec** (`spec.md`): como o sistema muda — dados, schema, contratos (MCP, rotas, server actions), estados, erros, segurança e critérios de aceite testáveis.
3. **Tarefas** (`tarefas.md`): a spec quebrada em PRs pequenos, cada um com seus testes.
4. **Implementação**: uma tarefa por vez, citando a spec no PR. Se a implementação divergir da spec, **atualize a spec no mesmo PR**.

Quando pular o SDD: correção de bug pequena, texto, estilo ou ajuste que cabe num PR de poucas linhas sem mudar dados nem contratos. Na dúvida, escreva pelo menos o PRD.

Antes de começar qualquer tarefa, procure em `docs/specs/` a spec relacionada e leia. Não invente comportamento que a spec não define: pergunte ou proponha a mudança na spec.

## Regras do repositório

- Código, nomes de domínio e documentos em português, como o resto do projeto.
- Toda escrita no documento do quiz passa por `parseDocument` (`src/features/quiz/document/schema.ts`); publicação passa por `validateForPublish`.
- Arquivos de uso comum (schema do quiz, player do runtime, formulário de ofertas): avisar antes e só somar campos.
- Migrations: combinar o número antes de criar.
- Segredos nunca em código, log, prompt ou documento.
- `npm run typecheck`, `npm run lint` e `npm test` passam antes de abrir PR.
