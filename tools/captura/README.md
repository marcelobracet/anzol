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

## Modo fila (worker)

Em vez de rodar um comando por funil, workers (2 VPS em Docker) puxam pedidos da tabela `capturas` do Supabase (migração `supabase/migrations/0016_capturas.sql`; o número vem depois). Uma captura por vez por worker; vários workers podem rodar juntos porque `pegar_proxima_captura` usa `for update skip locked`.

```
npm run worker      # tsx src/fila/cli.ts
```

| Env | Obrigatória | Para quê |
|---|---|---|
| `SUPABASE_URL` | sim | URL do projeto (`https://xxx.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | sim | service key; as tabelas não têm política pública |
| `WORKER_NOME` | não | nome gravado em `capturas.worker` (padrão: hostname) |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL` | não (todas ou nenhuma) | as mesmas do app: com as 5 definidas o worker grava no R2; faltando qualquer uma, usa a pasta local |
| `ARMAZENAMENTO_DIR` | não | pasta local quando não há R2 (padrão: temp do sistema; na imagem, `/dados`) |
| `CAPTURA_SEM_SANDBOX` | não | `1` liga `--no-sandbox` e `--disable-dev-shm-usage` no Chromium (a imagem já define) |

Status: `na_fila` -> `capturando` -> `pronta` | `parou_no_limite` (bateu `maxTelas`/`maxCaminhos`) | `falhou` | `cancelada`.

- **Pedido:** linha em `capturas` com `url` e, opcionalmente, `limites` (`{"maxTelas":40,"maxCaminhos":200,"maxArquivoMb":10}`).
- **Telas:** cada tela vai para `capturas_telas` (`ordem` 0 = inicial) assim que é capturada, junto com o `batimento_em`. `contagens.capturaJson` aponta para o `captura.json` completo (grafo, mídias, cores).
- **Quem pode pegar (migração 0020):** o worker informa versão (`VERSAO_WORKER`), armazenamento (`r2`/`local`) e, para ofertas, se tem `SWIPE_SESSAO`. O banco só entrega a worker com versão ≥ `captura_requisitos.versao_minima`, armazenamento `r2` e, nas ofertas, sessão. Worker antigo (sem esses dados) recebe 0 linhas. Antes da migração o worker novo cai na função antiga sozinho. Detalhes: `docs/specs/0003-captura-confiavel/spec.md`.
- **Cancelar:** `update capturas set status = 'cancelada'`. O worker confere a cada tela (e a cada 30 s) e fecha o navegador.
- **Travada:** sem batimento há 3 min, o pedido volta para `na_fila` (telas parciais apagadas) e é refeito do zero; até 2 tentativas, depois `falhou`. A varredura roda em cada worker, a cada 30 s.
- **Armazenamento:** interface `Armazenamento` em `src/fila/armazenamento.ts`, com duas implementações. `ArmazenamentoR2` (usada quando as 5 `R2_*` existem; o worker loga qual está ativa) faz PUT S3 com SigV4 via `fetch`, sem SDK, lendo o arquivo em stream do disco com `Content-Length` (não carrega o arquivo na memória). Capturas ficam em `capturas/<capturaId>/...` e `contagens.capturaJson`/`printUrl` guardam a URL pública `R2_PUBLIC_BASE_URL/<chave>` (o bucket precisa de domínio público). `ArmazenamentoLocal` copia para `ARMAZENAMENTO_DIR` e devolve o caminho; em Docker, monte um volume em `/dados`.
- **Encerrar:** o 1º `SIGTERM`/`SIGINT` termina a captura em andamento e sai; o 2º sai na hora (o pedido fica `capturando` e volta pela regra de travada). Use `--stop-timeout=300`.

### Docker

```bash
docker build -t anzol-captura-worker tools/captura
docker run -d --restart=unless-stopped --init --memory=1.5g --stop-timeout=300 \
  -e WORKER_NOME=vps1 -e SUPABASE_URL=https://xxx.supabase.co -e SUPABASE_SERVICE_ROLE_KEY=... \
  -v anzol-capturas:/dados anzol-captura-worker
```

**Teto de memória: `--memory=1.5g`** por worker (um Chromium por vez). Se o contêiner for morto por falta de memória, o pedido volta pela regra de travada.

## Coletor de ofertas do Swipe Offers (`src/ofertas/`)

Sem IA. O pedido é um link `https://www.swipeoffers.com.br/swipe-files/<id>` na tabela `ofertas` (migração `supabase/migrations/0019_ofertas.sql`; o plano falava em 0018, mas esse número já é `capturas_resultado`). O **mesmo worker** da fila de capturas pega ofertas também, uma coisa por vez, com o mesmo limite de memória.

1. **Sessão.** O site exige login e a API devolve 401 a quem a chama direto (o token é da página). Por isso o coletor abre a página com Playwright usando uma sessão salva e **intercepta** `GET /api/swipes/<id>/content` e `/publico`; os arquivos são baixados por `context.request` (herda a sessão).
   ```powershell
   $env:SWIPE_SESSAO = "C:\segredos\swipe-sessao.json"   # fora do repositório
   npm run swipe:login        # abre o navegador visível; entre no site; a sessão é salva ali
   ```
   Para o worker, defina a mesma `SWIPE_SESSAO` (sem ela o worker só captura quizzes). O arquivo é segredo (cookies/tokens): o `.gitignore` bloqueia `swipe-sessao*.json`, mas guarde-o fora do repo. Sessão expirada (redirecionou para `/login`, 401/403 ou sem arquivo) deixa a oferta em `parou` com `motivo = 'sessao_expirada'`; quando o arquivo de sessão muda (novo `swipe:login`), o worker devolve essas ofertas à fila sozinho.
2. **Fluxo** (`coletar.ts`): abrir a oferta -> ler `content` (links e pastas) -> baixar cada arquivo (pausa aleatória de 1 a 3 s entre downloads) -> enfileirar a captura do quiz em `capturas` com o `funnelUrl` limpo (sem `utm_*`, `fbclid`, `sw`, `site_source_name`, `placement`, `step` e parâmetros com `{{...}}`) e gravar `captura_id` -> concluir. Nome do arquivo = último segmento do path decodificado; `url_origem` é gravada **sem** o parâmetro `k`. Um arquivo que falha fica registrado (`status = 'falhou'`) e a oferta segue; se nenhum baixa, a oferta falha.
3. **Armazenamento.** Os arquivos vão para `ofertas/<id>/<pasta>/<nome>` no mesmo `Armazenamento` do worker (R2 ou local, ver acima). Em `chave_armazenamento` vai a chave `ofertas/<id>/<pasta>/<nome>`, não a URL: o arquivo é privado e o Studio gera um link assinado de 1 h com as `R2_*` do app. Se o worker rodou com armazenamento local, o link assinado aponta para um objeto que não existe no bucket; use R2 no worker.
4. **Cancelar / travada:** igual às capturas (checagem a cada arquivo e a cada 30 s; sem batimento por 3 min volta à fila, até 2 tentativas). Cada arquivo é baixado inteiro em memória antes de gravar: com `--memory=1.5g`, arquivos de centenas de MB por vez ainda cabem, mas não rode dois workers no mesmo contêiner.

Testes (`test/ofertas.test.ts`): limpeza de URL, parse do `content` (fixture sem `k` real em `test/dados/`), coleta com navegador falso (sucesso, sessão expirada, arquivo que falha, cancelamento) e o repositório Supabase.
