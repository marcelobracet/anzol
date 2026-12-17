# Spec NNNN — <nome>

Status: rascunho · PRD: `./prd.md` · Autor: <nome> · Revisor: <nome> · Atualizado: AAAA-MM-DD

## Resumo técnico
Como o sistema muda, em um parágrafo.

## Contexto no código
Arquivos e módulos envolvidos hoje, com caminho, e o que cada um faz.

## Desenho
Componentes, fluxo e responsabilidades. Diagrama se ajudar.

## Dados
- Migrations (número combinado): tabelas, colunas, índices, RLS.
- Mudanças no `QuizDocument` (`schema.ts`): campos novos, valores padrão, compatibilidade com documentos antigos.

## Contratos
Rotas, server actions, ferramentas do MCP, mensagens da fila: entrada, saída e erros (códigos fechados).

## Estados e erros
Máquina de estados, retentativas, o que o usuário vê em cada falha.

## IA (se houver)
Modelo e motivo, prompt versionado em arquivo, saída validada por zod, custo estimado por execução, gabarito/evals para medir qualidade, comportamento quando a IA falha ou sai do formato.

## Segurança e privacidade
Segredos, dados pessoais, permissões, o que nunca aparece em log ou prompt.

## Critérios de aceite
- [ ] Dado …, quando …, então …

## Testes
Unitários, integração, e o que se confere à mão no navegador.

## Decisões
| Decisão | Alternativas descartadas | Motivo |
| --- | --- | --- |

## Perguntas abertas
- [ ] Pergunta — dono
