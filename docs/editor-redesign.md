# Editor: proposta de redesenho

Proposta visual do editor de quiz, aprovada pelo Vitral em 02/12/2026 no Claude Design (canvas "Anzol Studio · Telas", linha "Editor completo"). O editor é área do Marcelo: este documento é para ele revisar antes de qualquer código. Nada aqui muda schema, player ou `primitives.ts`.

Link do canvas: https://claude.ai/artifact/D61PbRcM1itcJjJxMW3E6w (privado; o Vitral compartilha).

## O que muda (só organização visual; os campos são os mesmos de hoje)

### Topo
- Caminho "anzol / Quizzes / nome do quiz" com o selo "Publicado · vN".
- Na linha das abas, à direita: status do salvamento ("Salvo · rascunho com mudanças"), "Ver no ar ↗" e "Publicar vN+1" (o número da próxima versão no botão).

### Coluna de etapas (esquerda)
- "Tema, navegação e Pixel" e "Ofertas (N)" como cartões no topo, com ● vermelho quando têm erro.
- Cada etapa ganha um ícone pelo tipo (Pergunta ?, Informação i, Prova social ★, Carregamento ◐, Captura de lead @, Resultado ✓, Blocos ▦, VSL ▶, Oferta com prazo ⏳).
- Subtítulo mostra o tipo e, quando houver, a queda no funil ("Pergunta · −61% no funil").
- Ocultar / Duplicar / Excluir continuam no hover; etapa oculta fica com 50% de opacidade e "oculta" no subtítulo.
- "+ Adicionar etapa" abre um menu em grade com os 9 tipos e ícones; VSL e Oferta com prazo apagados até existir oferta ("Crie uma oferta primeiro").

### Prévia (centro)
- Mesma moldura de celular, com a linha "Prévia ao vivo · etapa N de M" acima.
- Em Blocos: alternância "Montar / Testar como a pessoa" acima do celular, bloco ativo com contorno azul e zona "Soltar aqui".

### Painel de edição (direita)
- Cabeçalho com ícone, tipo (em caixa alta) e nome da etapa.
- Campos em grupos separados por linha: identificação (Nome interno, Selo, Pergunta, Subtítulo, Imagem), Respostas (Escolha única/Múltipla como controle segmentado, Layout e Estilo lado a lado, opções em linhas compactas Emoji · Texto · Pontos).
- Campos pouco usados recolhidos: "Rótulo, rodapé e legenda" e "Fundo desta etapa". Tags e imagem por opção ficam em "mais" na linha da opção.
- Blocos: Modelos em grade 2×2, lista de blocos com o ativo expandido, tipos de bloco como chips "+ Tipo" arrastáveis.
- Tema: modelos prontos como amostras de cor (5 numa linha), cores em grade 2 colunas, Fonte e Arredondamento lado a lado, Fundo e "Quiz + VSL / Só VSL" como controles segmentados.
- Ofertas: cada oferta num grupo com "Usada por N etapas" no título; erro de validação em vermelho abaixo do campo.

### Pendências ao publicar
- O popover vira lista de itens clicáveis com ● e "ir →", título "N pendências".

### Celular (abaixo de 1024px)
- Sem mudança de comportamento: uma coluna por vez e barra Etapas / Editar / Prévia; só o visual novo.

## Pranchetas
- Editor · Pergunta
- Editor · Blocos (montar)
- Editor · Tema e navegação
- Editor · Ofertas + pendências
- Editor · Adicionar etapa, popover e celular

## Perguntas para o Marcelo
1. Topa a queda do funil no subtítulo da etapa? Precisa ler o funil no editor (uma consulta a mais).
2. Recolher "Rótulo, rodapé e legenda" e "Fundo desta etapa" atrapalha algum fluxo seu?
3. Prefere implementar você ou que o Vitral faça em PRs pequenos por região (topo, coluna de etapas, painel)?
