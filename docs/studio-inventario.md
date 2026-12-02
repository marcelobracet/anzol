# Inventário do Studio — 02/12/2026

Revisão de design e acessibilidade de todas as telas depois do rebranding (PRs #34 a #44).

**Como foi feito**
- As telas foram capturadas em 1440 e 768 px, em modo claro e escuro, com o quiz "Yoga Facial 28 Días", que tem 55 etapas e um teste A/B encerrado.
- Uma checagem automática procurou campos sem rótulo, botões sem nome, imagens sem `alt`, ordem dos títulos e idioma da página.
- O contraste foi medido nas cores do tema.

**Prioridade:** **P1** atrapalha o uso ou a acessibilidade · **P2** é estranho, mas dá para usar · **P3** é acabamento.

## O que está bom

- **Tema:** claro e escuro funcionam em todas as telas. Os cartões, os gráficos e o fluxo continuam legíveis no escuro.
- **Contraste**, todos acima do mínimo de 4,5:1 (padrão WCAG AA):

  | Elemento | Modo claro | Modo escuro |
  |---|---|---|
  | Texto secundário | 5,95:1 | 6,56:1 |
  | Botão principal | 6,73:1 | — |
  | Aviso âmbar | 5,62:1 | — |

- **Estrutura:**
  - Todas as páginas declaram `lang="pt-BR"`.
  - Não há imagem sem `alt` nem botão sem nome.
- **Formulários:** os de Configurações e o de Novo quiz têm rótulo em todos os campos.
- **Tablet:** em 768 px, o editor troca para as abas de baixo (Steps, Editor e Prévia), e Configurações empilha título e formulário sem cortar nada.

## Problemas por tela

| # | Tela | Problema | Prioridade | Sugestão |
|---|---|---|---|---|
| 1 | Versões e A/B | Os campos do teste A/B (nome, versão, rótulo e peso de A/B/C) não têm rótulo, só placeholder. O leitor de tela lê "caixa de edição" sem dizer qual. | P1 | `<label>` visível ou `aria-label` em cada campo. |
| 2 | Respostas | A busca de pessoas só tem placeholder, sem rótulo. | P1 | `aria-label="Pesquisar pessoas"`. |
| 3 | Editor | Há dois `<h1>` na página (nome do quiz e outro título interno). | P2 | Não corrigido: o segundo `h1` é do quiz renderizado na prévia (correto no quiz no ar; arquivos do Marcelo). |
| 4 | Página não encontrada | O 404 é a página padrão do Next, em inglês e sem cabeçalho nem logo do Studio. | P2 | `not-found.tsx` do Studio em português, com link para a lista de quizzes. Desenhar antes no Claude Design. |
| 5 | Funil (768 px) | Os 5 números do topo ficam em 2 colunas, e "Compras" sobra sozinho na última linha. | P2 | 3 colunas no tablet ou Compras ocupando a linha inteira. |
| 6 | Funil, Onde as pessoas saem (768 px) | Os 3 cartões ficam estreitos e o texto "depois de…" corta. | P3 | Feito: 1 coluna abaixo de 1024 px. |
| 7 | Funil, Fluxo | Os nomes internos das etapas aparecem no gráfico (ex.: "Abertura (loader) [IMG: ant…") e são cortados. | P2 | Feito: colchetes escondidos no gráfico, nome inteiro no tooltip. |
| 8 | Versões e A/B, Resultado | Teste sem dados vira uma tabela cheia de "0 · 0.0%". | P3 | Aviso "Ainda sem visitantes neste teste" no lugar da tabela. |
| 9 | Versões e A/B | O formulário do teste A/B aparece acima da lista de versões, mesmo para quem só quer duplicar ou voltar uma versão. | P3 | Formulário recolhido em "Novo teste A/B" quando não há teste rodando. |
| 10 | Respostas | Os títulos das perguntas ficam todos no mesmo nível (`h3`). Com 20 ou mais perguntas, não há como pular de uma para outra. | P3 | Índice das perguntas no topo ou filtro por pergunta. |
| 11 | Lista de quizzes | O formulário "Novo quiz" fica sempre aberto embaixo da lista, que é curta. | P3 | Abrir o formulário pelo botão "Novo quiz", em modal ou numa página própria. |
| 12 | Login | Não capturada (a sessão já estava logada). | — | Conferir em janela anônima. |

## Próximos passos

1. Corrigir os itens 1 e 2, os rótulos que faltam. São pequenos e entram num PR curto.
2. Fazer os itens 3, 4, 5 e 7 num segundo PR.
3. Os itens P3 ficam para quando o time revisar este inventário.
