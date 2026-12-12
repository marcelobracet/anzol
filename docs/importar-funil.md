# Importar funil pelo Studio

Tela aprovada no Claude Design (canvas "Anzol Studio · Telas", fileira "Importar funil", 4 estados: Link, Capturando, Resultado, Rascunho e comparação). Mesmo motor do MCP: a captura é `tools/captura/` e a montagem usa as mesmas regras de `docs/mcp-contrato.md` (marcações `[IMG]`, `[TROCAR]`, `[SEM EQUIVALENTE]`, para no formulário de dados pessoais, não entra no checkout).

## Onde o navegador roda

Pesquisa de 10/12/2026 (docs da Vercel):

- Vercel Function com Fluid compute: Hobby até 300 s; Pro até 800 s (GA) e 1800 s em beta. `after()`/`waitUntil` dividem o mesmo limite.
- Chromium numa função: `@sparticuz/chromium` com `playwright-core`, memória de 2 a 4 GB, pacotes em `serverExternalPackages`. A doc oficial só mostra Puppeteer; Playwright funciona na prática, mas precisa de um teste.
- Vercel Workflow (WDK): roda passos com retry e estado salvo; cada passo respeita o limite da função. Custo desprezível no nosso volume.
- Vercel Sandbox: microVM com Chromium normal, até 24 h por sessão no Pro.
- Navegador remoto (Browserbase, Browserless etc.): resolve bundle, mas cobra por hora e deixa cada clique mais lento.

**Decisão (10/12/2026):** o time está no Hobby e não vai pagar a Vercel. A captura roda num **worker na nossa VPS**: um processo Node com `playwright-core` + Chromium normal, sem limite de tempo nem de bundle. O Studio (na Vercel) só grava o pedido em `capturas` com status `na_fila`; o worker pega o próximo pedido no banco, captura e grava tela a tela. Sem endpoint público na VPS: ela só fala com o Supabase e o R2. Se um dia formos para a VPS inteira, o worker vai junto sem mudança.

**Dois workers, um em cada VPS** (a Shell VPS do Vitral e a do Marcelo), pegando da mesma fila:

- Pegar pedido é atômico: função no Postgres com `for update skip locked`, que marca `capturando`, grava `worker` (nome da VPS) e `pego_em`. Dois workers nunca pegam o mesmo pedido.
- Cada worker faz uma captura por vez, com teto de 1,5 GB de memória no container (a Shell VPS tem ~2,4 GB livres).
- Batimento: o worker atualiza `batimento_em` a cada tela. Pedido `capturando` sem batimento há 3 min volta para a fila (até 2 tentativas; depois `falhou`).
- Se uma VPS cair, a outra segue sozinha. A tela mostra em qual VPS a captura está rodando.
- Mesma imagem Docker nas duas, com `WORKER_NOME` diferente. Credenciais (Supabase service key, R2) só no `.env` de cada VPS, escrito pelo dono.

Descartados: função da Vercel (5 min no Hobby), Sandbox (cota pequena), navegador remoto (pago).

## Dados

Uma migração nova (número a combinar com o Marcelo):

- `capturas`: id, url, idioma, nome_interno, limites (jsonb), status (`na_fila`, `capturando`, `pronta`, `parou_no_limite`, `falhou`, `cancelada`), contagens, avisos (jsonb), quiz_id do rascunho criado, criado_por, datas.
- `capturas_telas`: captura_id, ordem, dados da tela (jsonb no formato de `tools/captura`), print e mídias (URLs no R2), arestas.

Mídias e prints vão para o R2 que o Anzol já usa (`src/features/media/r2.ts`), com o mesmo filtro de segurança de `subir_midia_de_url` (sem SVG, tipo conferido pelos bytes, tamanho máximo).

Progresso ao vivo: a tela lê `capturas_telas` por polling curto (ou Supabase Realtime, se já estiver ligado). O usuário pode sair; a captura segue no Workflow.

## Entregas (PRs pequenos)

1. Migração + repositório das capturas (com testes em memória, como `src/features/mcp`).
2. Worker em `tools/captura` (modo fila): pega pedido no banco, captura, grava tela a tela; roda com systemd ou Docker na VPS.
4. Telas 1 e 2 (Link e Capturando), com o botão de entrada em "Novo quiz".
5. Passo de mapeamento (captura → etapas do Anzol) e tela 3 (Resultado). O mesmo mapeamento serve ao MCP.
6. Criar rascunho e tela 4 (comparar com a referência), com a trava de publicação das marcações.

## Perguntas para o Marcelo

- Número da migração.
- O mapeamento de tipos de tela para tipos de etapa do schema dele (o passo 5 depende disso).

## Tradução e cópia de etapas para um quiz existente

- **Tradução** (`src/features/importacao/traduzir.ts`): interface `Tradutor`, `tradutorNulo` e um tradutor da Anthropic por `fetch` (modelo `claude-haiku-5-5`), usado só se `ANTHROPIC_API_KEY` existir. Cada texto distinto (título, textos, rótulos, placeholders, rótulos de aresta) é traduzido uma vez, então a opção continua igual à aresta que leva a ela. Só traduz quando o idioma é pedido e é de outra língua que a detectada na captura (es-419 numa captura `es` não traduz); sem `idioma` o texto fica como veio. Falha do tradutor vira aviso e o texto segue no original. Ligado ao `criar_quiz` do MCP (parâmetro `idioma`) e à cópia de etapas.
- **Copiar etapas** (`copiar.ts`): `copiarEtapas` recorta a captura nas telas escolhidas (o caminho que passava por uma tela de fora é religado), usa o mesmo `mapearCaptura` e abre uma **proposta de origem `importacao`** no quiz. O rascunho não muda; só etapas entram (tema, ofertas, navegação e tracking ficam como estão). `aposEtapa` escolhe o ponto de inserção (null = fim). Modo `encaixar` põe tudo na ordem, sem ramos; `ramificar` mantém as telas de ramo ocultas e marcadas. Entradas: server action `copiarEtapasAction` (Studio, `requireStudioUser`) e ferramenta MCP `copiar_etapas`, que sempre vira proposta, mesmo em quiz criado pelo MCP e ainda não aberto no Studio.
