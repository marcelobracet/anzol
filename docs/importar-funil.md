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

## Mapeamento captura -> etapas (decidido pelo Vitral, a pedido do Marcelo)

Código: `src/features/importacao/mapear.ts` (função pura `mapearCaptura`). O schema do Anzol não tem rota por resposta e só usa mídia do Cloudinary, então:

| Tela capturada | Etapa do Anzol | Observação |
|---|---|---|
| Tem campos e algum é nome, e-mail ou telefone | `leadForm` | Só os campos achados ficam habilitados (rótulo = placeholder). Sem `consent`. Botão = último botão da tela. Aviso: a captura parou aqui. |
| Tem campos, nenhum é dado pessoal | `info` + `[SEM EQUIVALENTE: campo livre X]` | |
| 2 ou mais opções (arestas `opcao` com rótulos distintos) | `question`, escolha única, `autoAdvance`, lista | Título = 1º texto; subtítulo = 2º; demais textos viram rodapé. Opções na ordem da tela, até 12. Pontos 0, sem tags. |
| Leva ao nó de checkout | `result` (sem variantes) | Botão = rótulo da aresta. Nenhuma oferta é criada e nenhum link copiado; aviso para criar a oferta no Studio. |
| Sem botão e sem campo, texto de carregamento ou animação | `loading` | Mensagens = textos depois do título; duração = maior animação dividida pelas mensagens (padrão 2 s). |
| 2 ou mais imagens guardadas e conteúdo de depoimento | `socialProof` | `consentConfirmed: false` (a regra de depoimento já bloqueia a publicação). |
| Qualquer outra (um botão de continuar) | `info` | Corpo = textos restantes; botão = rótulo da aresta `continuar`. |

Marcações no nome da etapa (sem campo novo no schema; o título é cortado antes de a marcação ser):

| Marcação | Quando |
|---|---|
| `[IMG: NN-descricao]` | Cada imagem ou GIF da tela (até 3 por nome; `NN` sequencial no funil; descrição = nome do arquivo). A mídia entra no campo da etapa se já estiver guardada; senão o campo fica vazio e há aviso. |
| `[TROCAR]` | Texto com número de usuários, downloads, avaliação, estrelas, preço, prêmio, selo de imprensa, depoimento ou antes e depois. O aviso lista os textos. |
| `[SEM EQUIVALENTE: a, b]` | Vídeo (monte o VSL no Studio), Lottie, campo livre, ramificação (modo ramificar) ou etapa que não passou no schema. Uma só marcação por etapa, motivos separados por vírgula. |
| `[RAMO: opção]` | Modo ramificar: tela só alcançada por uma opção de uma pergunta que ramifica. Informativa (não trava). |

`IMG`, `TROCAR` e `SEM EQUIVALENTE` travam a publicação (`step-marked` em `publish-rules.ts`, só etapas visíveis).

Arestas, navegação e ramificação:

- A ordem é a do grafo: ordenação topológica (ordem de descoberta desempata; quem converge vem depois de todos os ramos; arestas de volta são ignoradas). Telas fora da seleção são puladas.
- **Encaixar na sequência:** todas as telas escolhidas entram em fila, sem marcação de ramo, com aviso de que a ramificação foi achatada. Serve para trazer telas para um quiz existente.
- **Manter ramificações:** mesma ordem, mas a pergunta que ramifica ganha `[SEM EQUIVALENTE: ramificação de N]` e os ramos `[RAMO: ...]`. O quiz não publica até alguém decidir. A estrutura (tela, opção, destino) sai também em `navegacao.ramificacoes`.
- `settings` do quiz novo: `showProgress` e `allowBack` ligados, modo `quiz`. Em quiz existente `settings`, tema e ofertas nunca mudam: só entram etapas.
- Animações CSS só têm equivalente na duração do `loading`; as outras viram aviso. Tracking e links de checkout não entram.
- Cada etapa sai no relatório como `igual`, `adaptada` ou `sem-suporte`.

Fluxos (`servico.ts`): quiz novo cria o rascunho vazio e grava o funil num salvamento de origem `importacao` (aparece no histórico e dá para desfazer), depois grava `capturas.quiz_id`. Quiz existente só gera uma proposta de origem `importacao`; aceitar fica com a pessoa no Studio.

Tradução (`traduzir.ts`): `Tradutor` com versão nula (mantém o texto) e versão Anthropic (`claude-haiku-5-5`, por `fetch`) usada só se `ANTHROPIC_API_KEY` existir. Cada texto distinto é traduzido uma vez, então opção e aresta continuam iguais. Falha na tradução não impede a importação: vira aviso.

Pendências: o upload das mídias para o Cloudinary (`subir_midia_de_url`) ainda não existe (`SubidorDeMidia` nulo: etapas saem sem mídia, com marcação e aviso); e o app só lê o `captura.json` quando `contagens.capturaJson` for um endereço https (hoje o worker grava caminho local).

## Perguntas para o Marcelo

- Número da migração.
- O mapeamento de tipos de tela para tipos de etapa do schema dele (o passo 5 depende disso).
