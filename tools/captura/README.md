# Captura de funil (passo 1 de `docs/mcp-anzol.md`)

Abre um quiz num navegador de celular, percorre as telas e grava tudo em `captura.json` + arquivos. Pacote isolado: não depende do app e não toca em `src/` nem no `package.json` da raiz. TypeScript rodando com `tsx`.

## Instalar e usar

```powershell
cd tools/captura
npm install
npm run navegador          # baixa o Chromium do Playwright
npm run captura -- <url> --saida <pasta> [--max-telas 40] [--max-caminhos 200] [--max-arquivo-mb 10] [--visivel]
npm test                   # sobe as fixtures num servidor local e roda o Chromium de verdade
```

Nunca aponte para sites de terceiros em teste; os testes só usam `fixtures/`.

## O que sai na pasta

```
captura.json     # validado por zod (src/esquema.ts)
fonte/definicao.json   # só se achou a definição do funil (JSON da rede ou __NEXT_DATA__), já limpa
prints/NNN-<id>.png    # página inteira, uma por tela
arquivos/<hash16>.<ext># imagens, GIFs, vídeos, Lottie, fontes
```

## Esquema de `captura.json` (resumo)

`versao`, `origem`, `capturadoEm`, `idioma{detectado,metodo}`, `viewport`, `limites`, `fonte` (ou `null`), `telas[]`, `grafo{inicio,nos[],arestas[]}`, `midias[]`, `fontes[]`, `cores[]`, `checkoutsEncontrados[]` (só domínios), `avisos[]`.

- **tela:** `id` (assinatura do conteúdo), url, título, `textos` visíveis em ordem, `clicaveis`, `campos`, `midias`, `animacoes` (CSS animation/transition + duração), `cores`, `fontes`, `print`.
- **grafo:** nós `tela` ou `checkout` (só o domínio); arestas `{de, para, rotulo, acao: opcao|continuar|formulario}` = "a opção X leva à tela Y". Telas repetidas são reconhecidas pela assinatura, então caminhos que convergem apontam para o mesmo nó.
- **midia:** URL limpa, tipo, tamanho exibido (px), arquivo baixado e bytes.

## Como decide

1. Grava a rede; se achar um JSON com lista de etapas (ou `__NEXT_DATA__`), salva em `fonte/` e marca `fonte.principal`. O percurso tela por tela roda mesmo assim, para ter prints, grafo e animações.
2. Busca em largura: cada tela é reaberta repetindo o caminho de ações desde o início (funciona em SPA sem URL por tela).
3. Formulário: se algum campo pede dado pessoal ou de pagamento (e-mail, telefone, nome, documento, cartão, endereço), a captura para nessa tela sem preencher nem enviar, e registra um aviso; as telas depois dele ficam de fora, como manda o playbook. Campos do próprio quiz (idade, peso, altura) são preenchidos com valores neutros e a captura segue.
4. Checkout (domínios de pagamento ou caminhos `/checkout`, `/pagamento`…): vira nó `checkout` com o domínio; a requisição é abortada, nunca abre nem preenche.
5. Rastreamento (Pixel, GTM, Clarity etc.) é bloqueado na rede, então a captura não suja as métricas do original. Parâmetros de afiliado/UTM saem de todas as URLs gravadas; chaves como `pixelId` e `checkoutUrl` saem da definição.

## Limites e o que não faz

- Só um clique por tela por vez: perguntas de múltipla escolha ("marque vários e confirme") são tratadas como opções separadas.
- Tela é identificada por texto + rótulos + campos; telas com conteúdo aleatório ou contagem regressiva podem virar nós diferentes (cai nos limites `--max-telas`/`--max-caminhos`, com aviso).
- Links para fora do domínio do funil são ignorados (aviso). Sem login, CAPTCHA ou tela atrás de pagamento.
- Animações: só CSS (`animation`/`transition`). GIF/vídeo/Lottie entram como mídia; não grava trecho em vídeo, nem a duração de GIF/Lottie.
- Mídia acima de `--max-arquivo-mb` não é baixada (fica registrada com aviso). `data:`/`blob:` ficam de fora.
- Idioma: atributo `lang` do HTML; sem ele, heurística simples (pt/es/en).
- Não captura anúncio do Swipe Offers nem transcreve VSL.
- Sem proxy, sem anti-detecção: sites que bloqueiam automação vão falhar.
