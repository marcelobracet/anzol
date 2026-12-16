# 01 · Núcleo dos blocos

**Meta geral (Vitral, 15/12/2026):** todo elemento de toda página é um bloco, e tudo é muito personalizável. Base técnica: [blocos-interativos.md](../blocos-interativos.md).

Primeiro PR, só refatoração:

- Extrair os `*Core` dos schemas das etapas (Pergunta, Formulário, Carregamento, VSL, Contador, Resultado, Depoimentos).
- Criar `interactiveOf(step)`, que devolve o núcleo interativo de uma etapa antiga ou de um bloco.
- Trocar os `step.type === "question"` (e parecidos) listados na proposta por `interactiveOf`.

**Pronto quando:** nenhum documento existente muda de resultado ao ser lido, o player e os dados (Funil, Respostas, CSV, GA4) se comportam igual, e há testes disso.

**Decisões:** um bloco interativo por etapa; converter mantém o `stepId`. O Marcelo ainda precisa confirmar as 4 perguntas no fim da proposta.
