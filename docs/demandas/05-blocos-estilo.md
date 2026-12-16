# 05 · Botão em bloco e estilo comum

Desenho: "Editor · estilo e regras de qualquer bloco".

- O botão da etapa vira bloco (`ctaLabel` continua valendo nas etapas antigas).
- Todo bloco ganha o mesmo painel, em três abas: Conteúdo, Estilo e Regras.
  - Estilo: fonte, cores (com toque e desativado), tamanho, espaço, cantos, borda, sombra, posição, animação.
  - Regras: mostrar sempre ou conforme a resposta; aparecer depois de X segundos.
- Ordem do estilo: tema, padrão do tipo, bloco. O mais específico vence.
- "Copiar estilo", "Voltar ao tema" e "Usar em todos".
- Blocos novos: Espaço, Divisor, Colunas, Selo fixo.

Ponto de partida: `steps/blocks/style.ts`, que já faz isso para texto e imagem.

**Pronto quando:** qualquer bloco muda de estilo sem código, e mudar o tema atualiza o que não foi personalizado.
