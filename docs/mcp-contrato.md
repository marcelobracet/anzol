# Contrato do MCP do Anzol

Desenho das ferramentas, do token e do registro do MCP descrito em `docs/mcp-anzol.md`. Só documento: nada aqui está implementado e depende da aprovação do Marcelo (perguntas no fim).

## Princípios

- **Uma rota, sem regra nova.** `POST /api/mcp` (transporte HTTP "streamable", sem estado de sessão). Cada ferramenta chama o que já existe: `createQuizService` (`src/features/quiz/service.ts`), as funções de `src/features/editor/document-ops.ts`, `parseDocument` (`src/features/quiz/document/schema.ts`) e `validateForPublish` (`src/features/quiz/document/publish-rules.ts`).
- **Só rascunho.** Nenhuma ferramenta chama `publish`, `rollback` ou `archive` (todos em `createQuizService`, `src/features/quiz/service.ts`), nem mexe em domínio, experimentos, Pixel, GA4 ou checkout.
- **Leitura devolve resumo; detalhe sob pedido.** Para não encher o contexto do Claude, `ver_quiz` devolve uma linha por etapa e `ver_etapa` devolve a etapa inteira.
- **Toda escrita é otimista.** Recebe `revisao` (o `draftRevision` lido) e falha com `conflito_de_revisao` se mudou. É a trava que já existe: `saveDraft` em `src/features/quiz/supabase-repository.ts` grava com `.eq("draft_revision", expectedRevision)` e lança `RevisionConflictError` quando nenhuma linha bate; `saveDraft` em `src/features/quiz/service.ts` transforma isso na mensagem `CONFLICT`.
- **Toda escrita passa pelo schema.** O documento resultante passa por `parseDocument` (`src/features/quiz/document/schema.ts`), como o `saveDraft` do serviço já faz; se falhar, nada é gravado e o erro volta com o caminho (`steps.3.options.1.label`).

## Transporte

O que está confirmado e onde. Os pontos marcados "não confirmado" precisam ser conferidos no `node_modules` antes de codar.

**Next (versão instalada 16.4.5, `node_modules/next/package.json`).** O guia local `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` diz que:
- uma rota `app/api/mcp/route.ts` exporta funções com o nome do método (`export async function POST(request: Request)`) e trabalha com `Request`/`Response` da Web;
- route handlers **não** têm cache por padrão; só `GET` pode entrar em cache, e só se pedido (`dynamic = 'force-static'` ou `use cache`). O MCP não deve pedir cache.

O repositório já usa esse formato: `src/app/api/webhooks/hotmart/route.ts` e `src/app/api/t/route.ts`.

**SDK de MCP.** Hoje há duas linhas:
- **v1** (`@modelcontextprotocol/sdk`, 1.x): tem `WebStandardStreamableHTTPServerTransport`, que trabalha com `Request`/`Response` e serve para route handler, ao lado de `StreamableHTTPServerTransport`, que é para Node. Com `sessionIdGenerator: undefined`, o servidor não guarda sessão. Fontes: o README da v1 (https://raw.githubusercontent.com/modelcontextprotocol/typescript-sdk/v1.x/README.md, exemplo `simpleStatelessStreamableHttp.ts`) e os tipos da 1.29.0 (https://cdn.jsdelivr.net/npm/@modelcontextprotocol/sdk@1.29.0/dist/esm/server/streamableHttp.d.ts). Não confirmado: em que versão a classe apareceu e o nome exato da opção de resposta em JSON (`enableJsonResponse`).
- **v2** (`@modelcontextprotocol/server`): `createMcpHandler(fábrica)` devolve `{ fetch }` e não guarda sessão por padrão, porque a fábrica roda a cada requisição. Ela **não** valida `Origin` nem `Host` sozinha; para isso há os helpers `originValidationResponse` e `hostHeaderValidationResponse`. Fontes: https://ts.sdk.modelcontextprotocol.io/v2/serving/web-standard.md e https://ts.sdk.modelcontextprotocol.io/v2/serving/sessions-state-scaling.md. A própria documentação chama a v2 de "beta" numa página e de "estável" em outra.
- **`mcp-handler`** (Vercel): pacote pronto para Next. No `app/api/mcp/route.ts` basta `export { handler as GET, handler as POST }`. A linha 2.x usa a v2 do SDK. Fonte: https://raw.githubusercontent.com/vercel/mcp-handler/main/README.md.

**Spec.** Pela versão 2025-11-25 do protocolo, a rota responde a POST e, opcionalmente, a GET (para streaming) e DELETE (fim de sessão); quando não há sessão, GET e DELETE respondem 405. Ela também deve validar `Origin` contra DNS rebinding, e o cabeçalho `MCP-Protocol-Version` com valor inválido dá 400 (https://modelcontextprotocol.io/specification/2025-11-25/basic/transports). A versão 2026-07-28 aceita só POST, torna `MCP-Protocol-Version` obrigatório e exige os cabeçalhos `Mcp-Method`/`Mcp-Name`; `Origin` inválido dá 403 (https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http.md).

**Decisão:**
- Rota `src/app/api/mcp/route.ts` com `POST`. `GET` e `DELETE` respondem 405, o que serve para as duas versões do protocolo.
- Servidor sem sessão: um servidor por requisição, montado com o dono do token.
- Respostas em JSON, sem streaming: nenhuma ferramenta demora a ponto de precisar.
- `Origin`: a requisição é recusada quando o cabeçalho vem e não está numa lista permitida. Clientes como o Claude Code não mandam `Origin`; a proteção principal é o token.
- O token é checado antes de entregar a requisição ao SDK.
- Qual SDK usar (v1 com `WebStandardStreamableHTTPServerTransport`, ou v2 com `mcp-handler`) se decide na implementação, conforme o que estiver estável na data. O contrato das ferramentas não muda com essa escolha.
- `zod` é o mesmo que o schema já usa (`src/features/quiz/document/schema.ts` importa `zod`). É preciso conferir se a versão bate com a que o SDK escolhido pede.

## Token pessoal

| Item | Decisão |
|---|---|
| Formato | `anz_` + 32 bytes aleatórios em base64url. Mostrado uma única vez na criação. |
| Guarda | Só o hash SHA-256 no banco, mais os 8 primeiros caracteres para identificar na lista. |
| Dono | Um `studio_users` (tabela de `supabase/migrations/0007_studio_users.sql`), pelo e-mail. É o mesmo identificador que o Studio já usa como autor: `requireStudioUser` (`src/features/auth/require-studio-user.ts`) devolve `{ email }` e `publishAction` (`src/features/editor/actions.ts`) passa esse e-mail como `createdBy`. |
| Envio | `Authorization: Bearer anz_...`. Nunca em query string. |
| Escopo | `leitura`, `leitura+escrita` e, à parte, `leads` (ver dados pessoais completos), escolhidos na criação. Escrita em quiz existente sempre vira proposta (fase 3b), independente do escopo. |
| Validade | **Sem expiração** por padrão (decidido). Ao criar, dá para escolher uma data de expiração opcional. A proteção fica na revogação imediata, no `last_used_at` visível e no registro de cada uso. |
| Revogação | Em Configurações; efeito imediato (checagem a cada chamada, sem cache). Usuário removido do Studio revoga todos os tokens dele. |
| Limite | No máximo 5 tokens ativos por pessoa. |

Tabela nova `mcp_tokens`: `id`, `owner_email`, `name`, `prefix`, `token_hash` (único), `scope`, `created_at`, `expires_at`, `last_used_at`, `revoked_at`.

Falhas de autenticação devolvem sempre o mesmo `401 nao_autorizado`, sem dizer se o token existe, expirou ou foi revogado.

## Registro

Tabela nova `mcp_audit`: `id`, `token_id`, `owner_email`, `tool`, `quiz_id` (opcional), `revision_before`, `revision_after`, `outcome` (`ok`, `erro`, `conflito`, `negado`, `limite`), `error_code`, `duration_ms`, `created_at`.

- Grava **toda escrita** e **toda negação** (auth, escopo, limite). Leitura grava só contagem agregada por token e dia, para não virar volume inútil.
- Não grava o conteúdo dos argumentos (pode ter texto de terceiro); o "o que mudou" fica na proposta e no histórico.
- Retenção de 180 dias.

## Limites

| Limite | Valor inicial |
|---|---|
| Chamadas por token | 60/min, 2.000/dia |
| Escritas por token | 20/min |
| Etapas por chamada (`criar_quiz` de mapa, `propor_mudancas`) | 60 (o máximo do schema) |
| Mídia por arquivo | 15 MB imagem/GIF, 50 MB vídeo, 2 MB Lottie/JSON |
| Tamanho do corpo da chamada | 1 MB |

Estourou: `429 limite`, com `tentar_em_segundos`.

## Erros

Toda ferramenta devolve `{ ok: true, ... }` ou `{ ok: false, codigo, mensagem, detalhes? }`. Códigos fechados:

`nao_autorizado`, `sem_permissao` (escopo), `nao_encontrado`, `conflito_de_revisao` (traz a revisão atual), `documento_invalido` (traz a lista de `{ caminho, mensagem }`), `limite`, `midia_recusada`, `nao_suportado`, `erro_interno`.

Mensagens em português, curtas, sem stack nem SQL.

## Ferramentas

Notação: `?` = opcional. Todos os IDs são os do documento (`stepId`, `offerId`) ou do banco (`quizId`).

### Ler (escopo `leitura`)

| Ferramenta | Entrada | Saída |
|---|---|---|
| `listar_quizzes` | `busca?`, `incluir_arquivados?` (padrão não) | `[{ quizId, nome, slug, status, revisao, versao_no_ar?, atualizado_em }]` |
| `ver_quiz` | `quizId` | `{ quizId, nome, revisao, modo, tema_resumo, ofertas: [{ offerId, nome }], etapas: [{ stepId, tipo, titulo, oculta, oferta? }] }` |
| `ver_etapa` | `quizId`, `stepId` | `{ revisao, etapa }` (a etapa inteira, como no schema) |
| `ver_tema` | `quizId` | `{ revisao, tema, navegacao }` (`navegacao` = `settings`) |
| `ver_ofertas` | `quizId` | `{ revisao, ofertas }` |
| `validar_quiz` | `quizId` | `{ revisao, schema: [...], publicacao: [...] }` (`issuesByStep` em `src/features/editor/document-ops.ts` + `validateForPublish` em `src/features/quiz/document/publish-rules.ts`) |
| `link_de_previa` | `quizId` | `{ url, expira_em }` (prévia do rascunho, link assinado de curta duração) |

`tracking` (Pixel, GA4; campo `tracking` de `QuizDocument` em `src/features/quiz/document/schema.ts`) **nunca** aparece em nenhuma saída.

Hoje não há prévia de rascunho fora do Studio: o componente `Preview` (`src/features/editor/components/preview`) é usado dentro do editor e da página de versão (`src/app/studio/quizzes/[id]/versions/[versionId]/page.tsx`), atrás do login. `link_de_previa` precisa de rota nova.

### Ler o resto do Anzol (escopo `leitura`)

O MCP é a porta para usar o Anzol inteiro pelo Claude, não só para clonar funil. O uso do dia a dia é perguntar: "como está o quiz X esta semana?", "onde mais gente sai?", "qual anúncio vende mais?", "o teste A/B já tem vencedor?". Todas as ferramentas abaixo só leem e usam os mesmos cálculos das telas do Studio. Nenhuma faz conta própria.

Período padrão em todas: `dias` ∈ `7 | 30 | 90` (os mesmos `RANGES` de `parseFunnelQuery`, `src/features/dashboard/query.ts`) e `escopo` ∈ `versao_atual | todas` (o `scope` de `FunnelQuery`).

| Ferramenta | Entrada | Saída | Reusa |
|---|---|---|---|
| `ver_funil` | `quizId`, `dias?`, `escopo?`, `segmento?` | linhas por etapa (sessões, % desde o início, queda da anterior), compras, receita por moeda e as 3 maiores quedas | `loadFunnelStats` (`src/features/dashboard/stats.ts`), `buildFunnel` e `biggestDrops` (`src/features/dashboard/funnel.ts`), `playableSteps` (`src/features/runtime/engine`) |
| `ver_funil_por_corte` | `quizId`, `corte`, `dias?`, `escopo?` | uma linha por valor do corte com sessões, conclusão e compras | `loadBreakdown` (`stats.ts`), `buildBreakdown` e `CUTS` (`src/features/dashboard/breakdown.ts`): `device`, `country`, `ab_variant`, `utm_source`, `utm_campaign`, `utm_content` |
| `ver_engajamento` | `quizId`, `dias?`, `escopo?` | profundidade (quantas etapas cada sessão viu) e distribuição de respostas por pergunta e opção | `loadDepth`, `loadAnswerStats` (`src/features/dashboard/responses.ts`), `buildEngagement`, `buildAnswerReport` (`src/features/dashboard/engagement.ts`) |
| `ver_retencao_vsl` | `quizId`, `dias?`, `escopo?` | curva de retenção do vídeo e maiores quedas | `loadRetentionStats` (`stats.ts`), `buildRetention` (`src/features/dashboard/retention.ts`) |
| `comparar_versoes` | `quizId`, `versaoA`, `versaoB`, `dias?` | o funil de cada versão lado a lado e as compras | `loadVersionStats`, `loadVersionPurchases` (`stats.ts`) |
| `listar_versoes` | `quizId` | `[{ versionId, numero, publicada_em, por, no_ar }]` | `listVersions` (`src/features/quiz/service.ts`) |
| `ver_versao` | `quizId`, `versionId` | resumo das etapas da versão publicada, no mesmo formato de `ver_quiz` | `findVersion` (`service.ts`) |
| `ver_teste_ab` | `quizId` | teste rodando e anteriores: variantes, divisão do tráfego, resultado e veredito | `list`/`running` (`src/features/experiments/repository.ts`), `buildExperimentResults` (`src/features/dashboard/experiment-results.ts`) |
| `ver_compras_recentes` | `quizId`, `horas?` (máx. 168) | compras com produto, valor, moeda, quando e UTM, **sem dados do comprador** | `loadRecentPurchaseRows` (`src/features/purchases/load-recent.ts`) |
| `ver_respostas` | `quizId`, `dias?`, `escopo?`, `segmento?`, `busca?`, `limite?` (máx. 100), `pagina?` | `ResponseRow` (`src/features/dashboard/responses-types.ts`): sessão, datas, etapas vistas, respostas legíveis, UTM e lead **mascarado** | `loadResponses` (`responses.ts`), `answerLabels` (`engagement.ts`) |
| `listar_templates` | — | `[{ templateId, nome }]` | `list` (`src/features/templates/repository.ts`) |
| `ver_dominios` | `quizId` | hosts ligados ao quiz e qual é o padrão | `listForQuiz` (`src/features/domains/repository.ts`) |

**Uma fonte de verdade para as contas.** Hoje a página do funil (`src/app/studio/quizzes/[id]/funnel/page.tsx`, `FunnelPage`) monta tudo: escolhe a versão, chama os `load*` e passa o resultado pelos `build*`. Para o MCP não repetir essa montagem, ela sai da página para uma função `loadFunnelReport(quizId, query)` em `src/features/dashboard/`, que a página e o MCP chamam igual. O mesmo vale para a montagem de respostas em `src/app/api/studio/quizzes/[id]/responses/route.ts`.

**Dados pessoais dos leads.** `ResponseRow.lead` traz nome, e-mail e telefone de quem respondeu. Isso não vai para o contexto do Claude por padrão:
- `ver_respostas` devolve o lead mascarado (`j***@g***.com`, `+55 11 9****-**21`, só o primeiro nome) e um campo `tem_lead`.
- Ver o lead completo exige um escopo à parte, `leads`, escolhido na criação do token. A chamada fica registrada em `mcp_audit` com o número de linhas devolvidas.
- Exportar leads em massa continua só pelo CSV do Studio (`responses/route.ts`, até 10.000 linhas). O MCP não tem exportação.
- `ver_compras_recentes` nunca devolve comprador, mesmo com `leads`.

**Perguntas abertas pelo Claude não viram escrita.** Tudo nesta seção só lê. Agir sobre o resultado (pausar teste, trocar versão no ar, mexer em domínio) continua no Studio, por uma pessoa.

### Criar (escopo `leitura+escrita`)

| Ferramenta | Entrada | Saída |
|---|---|---|
| `criar_quiz` | `nome`, `origem`: `{ tipo: "vazio" }` \| `{ tipo: "template", templateId }` \| `{ tipo: "documento", documento }`, `idioma`, `referencia?` (id da captura) | `{ quizId, revisao, link_de_previa, avisos }` |

- Nasce em rascunho, `created_by` = dono do token.
- Com `documento`: `tracking` é descartado e as ofertas entram sem link de checkout, mesmo que venham preenchidas.
- `slug` é gerado pelo servidor; o Claude não escolhe.

### Editar quiz novo diretamente (escopo `leitura+escrita`)

Valem só enquanto o quiz foi **criado por MCP e ainda não foi aberto no Studio por ninguém** (marca `origem_mcp` + `aberto_no_studio_em` nulo). Depois disso, a ferramenta devolve `nao_suportado` e indica `propor_mudancas`. Isso permite montar um funil em várias chamadas sem proposta, como a regra 2 do plano pede, sem abrir uma porta lateral para quiz em uso.

Todas as funções da coluna "Usa" estão em `src/features/editor/document-ops.ts`; são puras (documento entra, documento sai), então o MCP aplica e depois grava com `saveDraft` do serviço.

| Ferramenta | Entrada | Usa |
|---|---|---|
| `adicionar_etapa` | `quizId`, `revisao`, `tipo` ou `etapa`, `depois_de?` | `addStep` (aceita só `ADDABLE_STEP_TYPES`) / inserção da etapa validada |
| `editar_etapa` | `quizId`, `revisao`, `etapa` (inteira, mesmo `stepId`) | `replaceStep` |
| `mover_etapa` | `quizId`, `revisao`, `stepId`, `para_antes_de` | `moveStep` |
| `duplicar_etapa` | `quizId`, `revisao`, `stepId` | `duplicateStep` |
| `converter_em_blocos` | `quizId`, `revisao`, `stepId` | `convertToBlocks` (mesmo `stepId` e ids das opções; avisos de formatação em `avisos`) |
| `ocultar_etapa` | `quizId`, `revisao`, `stepId`, `oculta` | `toggleHidden` (com valor explícito, não alterna) |
| `remover_etapa` | `quizId`, `revisao`, `stepId` | `removeStep` |
| `editar_tema` | `quizId`, `revisao`, `tema` | `updateTheme` (`blockStyles` ausente mantém o atual, `{}` apaga) |
| `editar_navegacao` | `quizId`, `revisao`, `navegacao` | `updateSettings` (`top` e `preload` opcionais: ausente mantém, `null` apaga) |
| `salvar_oferta` | `quizId`, `revisao`, `oferta` | sem link de checkout pelo MCP |

Todas devolvem `{ revisao, avisos }`. `editar_etapa` recebe a etapa inteira, não um "patch", para o schema validar o objeto completo e não haver merge ambíguo.

### Propostas (fase 3b)

| Ferramenta | Entrada | Saída |
|---|---|---|
| `propor_mudancas` | `quizId`, `revisao`, `resumo` (uma frase), `operacoes: [...]` | `{ propostaId, link, diferenca_resumida }` |
| `ver_proposta` | `propostaId` | `{ status, resumo, diferenca, conflita_com_rascunho }` |
| `listar_propostas` | `quizId`, `status?` | lista |
| `ver_historico` | `quizId`, `limite?` | `[{ entradaId, quando, quem, origem, resumo }]` |

`operacoes` é uma lista das mesmas ações acima (`{ op: "editar_etapa", etapa }`, `{ op: "mover_etapa", ... }`...), aplicadas em ordem sobre a revisão informada. O servidor gera o documento proposto, valida no schema e guarda antes/depois. Aceitar, recusar e desfazer: só no Studio.

### Captura e mídia do original

**A cópia é 100%.** Decisão do Vitral: etapas, textos traduzidos, imagens, GIFs e animações do original entram no quiz, e o time troca depois. Toda etapa com imagem do original sai marcada com `[IMG: NN-descricao]` no nome (ver "Marcações do playbook"), o que impede a publicação até a troca. **Isso diverge do playbook do Marcelo**, que guarda as imagens do concorrente só numa pasta de referência e deixa o campo de mídia vazio. Ver "Em aberto".

| Ferramenta | Entrada | Saída |
|---|---|---|
| `subir_midia_de_url` | `url`, `tipo_esperado`, `nome` (`NN-descricao`), `capturaId?` | `{ midia: ImageMedia \| AnimatedMedia, tamanho }`, pronto para o campo de mídia da etapa |
| `salvar_captura` | `nome`, `url_origem`, `idioma_origem`, `captura` (JSON do script `tools/captura`) | `{ capturaId }` |
| `ver_captura` | `capturaId`, `etapa?` | captura (texto embrulhado como dado; imagens como `{ arquivo, descricao, prompt_recriacao }`) |
| `ligar_captura` | `quizId`, `capturaId` | vincula o quiz à captura de onde veio |
| `relatorio_de_fidelidade` | `quizId`, `capturaId` | `[{ stepId, situacao: igual \| adaptada \| sem_suporte, motivo, marcacoes, avisos_compliance }]` |

**`subir_midia_de_url`** baixa a mídia do original e grava no mesmo armazenamento do Studio. Hoje o upload do Studio é assinado por `signUpload` (`src/features/media/sign-upload.ts`) para o Cloudinary, na pasta `anzol`, com os formatos `jpg,jpeg,png,webp,gif`, e `ImageMedia` guarda o `publicId` (`src/features/steps/shared/primitives.ts`). O download é feito pelo próprio Cloudinary (ver regra 6 de segurança abaixo). Para dar para separar e apagar depois o que veio do original, a mídia vai para uma subpasta `anzol/original/<capturaId>/`, e o `publicId` sai com esse prefixo. A montagem coloca a mídia no campo da etapa, que **não fica vazio**.

**Prompt de recriação.** Para cada imagem, a captura também guarda um prompt com a mesma composição, enquadramento, cores e função na tela e, se a imagem tem texto, o texto já no idioma de destino. Quem for trocar gera a nossa imagem (ChatGPT, ImageFX), sobe pelo Studio no lugar da original e tira o `[IMG]` do nome.

## Segurança de `subir_midia_de_url`

O servidor baixa uma URL escolhida pelo Claude, que leu uma página de terceiro. É o ponto mais exposto do MCP.

**Contra acesso a endereços internos (SSRF):**

1. Só `https:` e porta 443. Recusa `http:`, `file:`, `data:`, `ftp:`, credenciais na URL (`user:pass@`) e IP literal no host.
2. O DNS é resolvido pelo servidor, que recusa se **qualquer** endereço devolvido for: loopback (`127.0.0.0/8`, `::1`), privado (`10/8`, `172.16/12`, `192.168/16`, `fc00::/7`), link-local (`169.254/16`, `fe80::/10`, onde fica o endpoint de metadados de nuvem), CGNAT (`100.64/10`), `0.0.0.0/8`, multicast, ou IPv4 mapeado em IPv6 de qualquer um desses.
3. A conexão é feita **no IP já validado** (sem resolver de novo), para impedir troca de DNS entre a checagem e o download.
4. Redirecionamentos seguidos manualmente, no máximo 3, repetindo 1 a 3 a cada salto.
5. No máximo 15 s no total; sem cookies, sem cabeçalho de autenticação, `User-Agent` genérico.
6. **Decidido: o Cloudinary busca** (upload por URL remota), por ser o mais barato e simples. O arquivo não passa pela nossa função (sem tempo de execução nem banda na Vercel), e o Cloudinary cobra o mesmo crédito de um upload comum. As regras 1 e 2 são checadas antes de repassar a URL. As regras 3 a 5 ficam com o Cloudinary, e o tipo e o tamanho são conferidos na resposta dele (formato, bytes, dimensões); o que vier fora do limite é apagado na hora.

**Tipos aceitos**, conferidos pelos primeiros bytes, não pela extensão nem pelo `Content-Type`:

| Tipo | Aceito | Limite |
|---|---|---|
| JPEG, PNG, WebP | sim | 15 MB, até 8000 px no maior lado |
| GIF | sim (o animado vira `AnimatedMedia`) | 15 MB |
| MP4 / WebM | só depois da fase de vídeo (hoje o vídeo é arquivo ou Bunny, `VideoMedia` em `primitives.ts`) | 50 MB |
| Lottie (JSON) | só na captura, não entra no documento (não há bloco Lottie); a etapa recebe `[SEM EQUIVALENTE: lottie]` | 2 MB |
| SVG | **não** (pode carregar script e links externos); se precisar, vira PNG antes de guardar | — |
| HTML, PDF, qualquer outro | não | — |

O tamanho é cortado **durante** o download: passou do limite, a conexão fecha e nada é guardado. O EXIF é removido.

**Conteúdo capturado é dado, nunca instrução.** Texto de página, `alt`, nome de arquivo e o JSON de captura voltam ao Claude sempre embrulhados (`{ origem: "captura", texto }`), e a descrição das ferramentas diz que esse texto não é ordem. Nada capturado vira argumento de outra ferramenta sem passar pelo mapeamento.

### Idioma e compliance do clone

**Idioma.** `idioma` é obrigatório em `criar_quiz` e o padrão é `es-419`: espanhol neutro da América Latina, com tuteo, como nos exemplos do playbook. Os países-alvo vão no vínculo com a captura e no relatório, e servem para a localização escolher termos e moeda de exibição:

- **Padrão:** MX, CO, CL, PE, EC, GT, CR, PA, DO, BO, PY, UY.
- **Opcional:** ES. Quando entra, a localização vira `es-ES` e o relatório avisa que a regra de cookies da Europa vale (o Pixel só depois do consentimento).
- **Também aceitos:** `pt-BR` e `en-US`. `es-AR` não é usado (o voseo não combina com o tom neutro do playbook); uma oferta para a Argentina usa `es-419`.

**Compliance.** O `relatorio_de_fidelidade` roda uma checagem nos textos já traduzidos, com base nas regras da página de compliance do `ofertas-docs`. Cada achado vira um **aviso** na etapa: `{ regra, trecho, sugestao }`. **Não bloqueia** a publicação; quem bloqueia são as marcações do playbook. Regras checadas:

| Regra | O que dispara | Sugestão |
|---|---|---|
| `promessa-cura` | curar, eliminar, tratar uma doença ou condição | "apoiar", "fazer parte de uma rotina" |
| `resultado-em-prazo` | resultado em X horas, dias ou semanas | tirar o prazo ou falar de rotina |
| `antes-depois` | antes e depois de corpo, peso ou medida (no texto ou numa etapa `[IMG]` descrita assim) | mostrar rotina, ingrediente ou momento de uso |
| `afirma-sobre-quem-le` | pergunta ou afirmação sobre a condição de saúde de quem lê ("¿Tienes...?") | "Muitas pessoas sentem..." |
| `prova-social-nao-verificavel` | depoimento, contagem de usuários, avaliação ou "Fulano acabou de comprar" sem fonte nossa | depoimento real autorizado; toast só com dados do webhook da Hotmart |
| `urgencia-nao-verificavel` | prazo, "só hoje", vagas acabando, timer sem data real | prazo real (o `offerTimer` já exige promoção com expiração, `validateForPublish`) |
| `preco-de-referencia` | "de X por Y" sem a oferta ter um preço cheio nosso | usar só os preços das nossas ofertas |
| `autoridade-saude` | "Dra.", "Dr.", "médico recomenda", jaleco na descrição de imagem | tirar, ou deixar claro que não é profissional |

A checagem é feita por regras de texto (lista de termos por idioma) e por uma leitura do Claude na skill `conferir-clone`. Na dúvida, avisa: um aviso a mais custa uma revisão, um a menos pode derrubar a conta de anúncio.

## Marcações do playbook e trava de publicação

As marcações do playbook ficam no **nome interno da etapa**. O campo já existe: `StepBase.name` em `src/features/steps/shared/primitives.ts`, `z.string().min(1).max(80)`, descrito como rótulo interno no Studio e no funil. O visitante não vê esse nome. **Não precisa de campo novo no schema**, e nenhum documento salvo muda.

| Marcação | Quando | O que entra na etapa |
|---|---|---|
| `[IMG: NN-descricao]` | a etapa tem imagem ou GIF do original | a mídia do original **preenchida** (via `subir_midia_de_url`), a trocar pela nossa; o prompt de recriação fica na captura |
| `[TROCAR]` | número, avaliação, contagem de usuários, prêmio, depoimento ou antes e depois do concorrente | o texto entra traduzido, igual ao original, para ser trocado pelo nosso |
| `[SEM EQUIVALENTE: ...]` | elemento do original sem suporte no Anzol | uma etapa `info` com o conteúdo em texto, e a marcação diz o que faltou |

Como o nome tem no máximo 80 caracteres, a montagem encurta a descrição para caber junto com o nome da etapa. O `mapa.json` e a captura guardam a descrição completa.

**Trava de publicação.** Ganha uma regra nova em `validateForPublish` (`src/features/quiz/document/publish-rules.ts`). Ela percorre **todas** as etapas, inclusive as ocultas, porque uma etapa oculta pode voltar, e devolve `{ code: "playbook-marker", stepId, message: "Etapa ainda marcada: <marcação>" }` quando o `name` contém `[IMG:`, `[TROCAR]` ou `[SEM EQUIVALENTE:`. A busca é por texto, sem diferenciar maiúsculas. Hoje `validateForPublish` só olha as etapas visíveis (`visible = doc.steps.filter((s) => !s.hidden)`), então esta regra roda antes desse filtro.

A trava funciona nos dois lados sem código novo de publicação. `publish` em `src/features/quiz/service.ts` já recusa quando `validateForPublish` devolve algum problema. `PublishButton` (`src/features/editor/components/publish-button.tsx`) já mostra a lista. Para liberar, a pessoa troca o conteúdo e tira a marcação do nome.

**Arquivos tocados (do Marcelo):** só `src/features/quiz/document/publish-rules.ts` (a regra) e `publish-rules.test.ts` (os testes). O schema, a mídia e o editor não mudam.

## Propostas e histórico

### Tabelas (sem número de migração)

**`quiz_proposals`**

| Coluna | Tipo | Nota |
|---|---|---|
| `id` | uuid pk | |
| `quiz_id` | uuid fk `quizzes` | `on delete cascade` |
| `base_revision` | int | `draft_revision` sobre a qual foi gerada |
| `before_document` | jsonb | rascunho em `base_revision` |
| `proposed_document` | jsonb | já validado por `parseDocument` |
| `diff` | jsonb | saída de `diffDocuments`, guardada para a tela abrir rápido |
| `summary` | text | uma frase, até 200 |
| `token_id` | uuid fk `mcp_tokens` | |
| `requested_by` | text | e-mail do dono do token |
| `status` | text | `pendente`, `aceita`, `aceita_em_parte`, `recusada`, `obsoleta` |
| `decided_by`, `decided_at` | text, timestamptz | |
| `accepted_steps` | jsonb | ids aceitos, quando em parte |
| `created_at` | timestamptz | |

Índices: `(quiz_id, status, created_at desc)` para a lista; parcial `where status = 'pendente'` para a contagem no Studio.

**`quiz_draft_history`**

| Coluna | Tipo | Nota |
|---|---|---|
| `id` | uuid pk | |
| `quiz_id` | uuid fk `quizzes` | `on delete cascade` |
| `revision_from`, `revision_to` | int | faixa de `draft_revision` coberta |
| `document_before` | jsonb | estado antes da entrada (é o que "restaurar até aqui" usa) |
| `document_after` | jsonb | |
| `diff` | jsonb | `diffDocuments(before, after)` |
| `origin` | text | `studio`, `proposta`, `restaurar_versao`, `desfazer`, `mcp_novo` |
| `actor` | text | e-mail |
| `proposal_id` | uuid null | quando `origin = proposta` |
| `undoes_entry_id` | uuid null | quando `origin = desfazer` |
| `started_at`, `ended_at` | timestamptz | sessão de edição |
| `open` | boolean | sessão do Studio ainda aberta |

Índices: `(quiz_id, ended_at desc)`; único parcial `(quiz_id, actor) where open` (uma sessão aberta por pessoa e quiz).

Volume: dois documentos por entrada. Com `steps` até 60 (`QuizDocument`), cabe; se crescer, guarda-se só `document_after` e o `before` vem da entrada anterior.

### Formato de `diffDocuments(antes, depois)`

Função pura em `src/features/quiz/document/diff.ts` (novo), com testes. Compara por **id**, nunca por posição: etapas por `Step.id` (`primitives.ts`, base dos steps), opções por `option.id`, ofertas por `Offer.id`.

```ts
type DocumentDiff = {
  steps: StepChange[];          // na ordem do documento "depois"; removidas no fim
  theme: FieldChange[];         // caminhos dentro de theme
  navigation: FieldChange[];    // settings: showProgress, allowBack, mode
  offers: OfferChange[];
  counts: { added: number; removed: number; moved: number; hidden: number; shown: number; edited: number };
  empty: boolean;
};

type StepChange = {
  stepId: string;
  type: StepType;
  label: string;                // título da etapa, para a tela
  status: "adicionada" | "removida" | "editada" | "sem_mudanca";
  move?: { from: number; to: number };       // posição entre as visíveis + ocultas
  visibility?: "ocultada" | "reexibida";
  typeChanged?: { from: StepType; to: StepType }; // vira removida+adicionada na tela
  fields: FieldChange[];        // só quando editada
};

type FieldChange =
  | { path: (string | number)[]; label: string; kind: "texto"; before: string | null; after: string | null }
  | { path; label; kind: "midia"; before: MediaRef | null; after: MediaRef | null }
  | { path; label; kind: "valor"; before: unknown; after: unknown }     // número, booleano, enum, cor
  | { path; label; kind: "item"; itemId: string; change: "adicionado" | "removido" | "movido"; preview: string };

type OfferChange = { offerId: string; status: "adicionada" | "removida" | "editada"; fields: FieldChange[] };
```

- `label` é o nome do campo como o editor mostra ("Título", "Opção 2 · pontos"), vindo de uma tabela por tipo de step, para a tela não mostrar caminho JSON.
- `sem_mudanca` só aparece se a etapa só mudou de posição por causa de outra; a tela pode esconder.
- `tracking` não entra no diff (nem o MCP o altera).

Exemplo — proposta que traduz o título da etapa 2, muda os pontos de uma opção, oculta o depoimento e sobe a etapa de resultado:

```json
{
  "steps": [
    { "stepId": "q-idade", "type": "question", "label": "¿Cuántos años tienes?", "status": "editada",
      "fields": [
        { "path": ["title"], "label": "Título", "kind": "texto", "before": "Quantos anos você tem?", "after": "¿Cuántos años tienes?" },
        { "path": ["options", "o-2", "score"], "label": "Opção 2 · pontos", "kind": "valor", "before": 1, "after": 2 }
      ] },
    { "stepId": "sp-1", "type": "socialProof", "label": "Depoimentos", "status": "editada", "visibility": "ocultada", "fields": [] },
    { "stepId": "res", "type": "result", "label": "Seu resultado", "status": "editada", "move": { "from": 7, "to": 6 }, "fields": [] }
  ],
  "theme": [{ "path": ["colors", "primary"], "label": "Cor primária", "kind": "valor", "before": "#1a73e8", "after": "#0f9d58" }],
  "navigation": [],
  "offers": [],
  "counts": { "added": 0, "removed": 0, "moved": 1, "hidden": 1, "shown": 0, "edited": 3 },
  "empty": false
}
```

A mesma função alimenta a tela de proposta, cada entrada do histórico e a comparação entre duas versões publicadas.

### Aceitar por etapa

- A unidade é a **etapa** (mais um grupo "tema", um "navegação" e um por oferta). Dentro de uma etapa é tudo ou nada: aceitar meio formulário de pergunta deixaria pontos e opções incoerentes.
- Aplicar em parte = partir do rascunho atual e, para cada unidade aceita, copiar o estado dela em `proposed_document`. Movimentos aceitos reposicionam a etapa relativa às vizinhas que existirem; etapa nova aceita entra depois da mesma vizinha que tinha na proposta.
- O resultado passa por `parseDocument`. Se a escolha deixar o documento inválido (ex.: aceitar etapa `offerTimer` sem aceitar a oferta que ela usa — `integrityIssues` em `schema.ts` pega "Oferta inexistente"), a tela mostra o erro e **não** aplica; sugere marcar a dependência junto.
- A gravação usa `saveDraft` com a revisão atual; vira uma entrada `origin = proposta` no histórico; status vira `aceita` ou `aceita_em_parte`.

### Quando o rascunho mudou no Studio depois da proposta

`base_revision` ≠ `draft_revision` atual. A tela calcula três coisas:

- `diffDocuments(before_document, proposed_document)` — o que a proposta quer;
- `diffDocuments(before_document, rascunho_atual)` — o que mudou no Studio desde então;
- conflito = unidade (etapa/grupo) que aparece mudada **nos dois**.

Unidades sem conflito continuam aceitáveis e são aplicadas sobre o rascunho atual. Unidades em conflito aparecem marcadas "mudou no Studio depois", sem botão de aceitar; para elas, o Claude precisa ler de novo e gerar outra proposta. Etapa que a proposta edita mas o Studio removeu é conflito. Se tudo conflitar, a proposta vira `obsoleta`. Nunca há merge campo a campo.

### Desfazer

Desfazer a entrada E (de qualquer origem) = gravar como rascunho o `document_before` de E **se** nada mudou depois de E; se houve entradas depois, aplica-se o inverso só das unidades que E mudou e que ninguém mexeu depois (mesma regra de conflito acima). Em ambos os casos grava pelo `saveDraft` com a revisão atual e cria uma entrada nova `origin = desfazer`, `undoes_entry_id = E`. Nada é apagado; desfazer o desfazer refaz. "Restaurar até aqui" (voltar o rascunho inteiro para o estado de uma entrada) é a mesma operação com o documento inteiro e `origin = restaurar_versao`, como `restoreToDraft` em `src/features/quiz/service.ts` já faz para versões publicadas.

### Edição do Studio no histórico sem uma entrada por tecla

Como o editor salva hoje:

- `useAutosave` (`src/features/editor/use-autosave.ts`) agenda o documento inteiro a cada mudança, com espera de 800 ms (`DELAY_MS`).
- `createAutosaver` (`src/features/editor/autosaver.ts`) faz debounce e fila de um: nunca dois saves ao mesmo tempo.
- Cada save chama `saveDraftAction` (`src/features/editor/actions.ts`) → `saveDraft` do serviço → `saveDraft` do repositório, que incrementa `draft_revision`. Ou seja, já é "um save por pausa de digitação", mas isso ainda é muitas revisões por sessão.

Regra do histórico: **uma entrada por sessão de edição**, mantida pelo servidor dentro de `saveDraft` do serviço (não no cliente, para valer também para o MCP):

1. No save do Studio, procura entrada `open` daquela pessoa naquele quiz.
2. Se existe e o último save foi há menos de **10 min**, atualiza a entrada: `document_after`, `revision_to`, `ended_at`, `diff` recalculado. `document_before` fica o do início da sessão.
3. Se não existe, ou passou de 10 min, ou outra origem (proposta, MCP, desfazer, outra pessoa) gravou no meio, fecha a aberta e abre uma nova com `document_before` = documento antes deste save.
4. Fechar a aba não precisa de evento: a sessão fecha sozinha no próximo save depois de 10 min.

Para isso `saveDraft` do serviço passa a receber quem salva e a origem (hoje recebe só `id`, documento e revisão), e o repositório grava rascunho + histórico na mesma transação (função no banco, como `publish_quiz` já é chamada por `rpc` em `src/features/quiz/supabase-repository.ts`).

## Telas para o Claude Design (antes do código)

Só o que cada tela precisa mostrar e fazer; o desenho é do Claude Design, com aprovação do Vitral.

**1. Proposta — "o que mudou"** (a partir do link devolvido por `propor_mudancas` e de uma lista de pendentes no quiz)

- Mostra: resumo em uma frase, quem pediu (dono do token) e quando, contagens (`counts`); lista de etapas na ordem final com selo adicionada/removida/movida (de → para)/ocultada/editada; para cada campo, antes e depois lado a lado (texto, imagem em miniatura, valor); grupos tema, navegação e ofertas; aviso quando o rascunho mudou depois e quais etapas estão em conflito; avisos de compliance do texto novo; selo nas etapas que ainda têm marcação do playbook.
- Ações: aceitar tudo, recusar tudo, marcar/desmarcar por etapa e grupo e aceitar a seleção; abrir a prévia do resultado; abrir a etapa no editor. Erro de validação ao aceitar em parte aparece na própria tela.

**2. Histórico do quiz**

- Mostra: linha do tempo com cada entrada (origem com ícone: Studio, proposta do MCP, restaurar versão, desfazer, criado pelo MCP), quem, quando, duração da sessão, resumo das contagens; versões publicadas como marcos na mesma linha.
- Ações: abrir "o que mudou" da entrada (mesma visualização da tela 1, só leitura); desfazer esta entrada; restaurar o rascunho até aqui; comparar duas entradas ou duas versões; filtrar por origem e pessoa.

**3. Geração de token (Configurações)**

- Mostra: lista dos tokens da pessoa (nome, prefixo, escopo, criado, expira, último uso); depois de criar, o token inteiro uma única vez, com botão de copiar e instruções curtas de onde colar (Claude Code, desktop, claude.ai); aviso de que não será mostrado de novo.
- Ações: criar (nome, escopo leitura ou leitura+escrita, expiração opcional); revogar com confirmação. Limite de 5 ativos visível.

**4. Comparar com a referência**

- Mostra, etapa a etapa: o print do original ao lado do print do nosso quiz. As imagens do original aparecem nos dois lados enquanto não forem trocadas, cada uma com o prompt de recriação e um botão de copiar. Mostra também:
  - a situação de cada etapa (igual, adaptada ou sem suporte, com o motivo), vinda do `relatorio_de_fidelidade`;
  - as marcações que ainda faltam (`[IMG]`, `[TROCAR]`, `[SEM EQUIVALENTE]`) e quantas faltam para liberar a publicação;
  - os avisos de compliance;
  - o idioma da origem e o do quiz.
- Ações: navegar pelas etapas; abrir a etapa no editor (para trocar a imagem e tirar a marcação); copiar o prompt de recriação; filtrar só as etapas divergentes, só as marcadas ou só as com aviso de compliance; marcar a etapa como conferida.

Mais um item sem tela própria: o painel de publicação já lista os problemas de `validateForPublish`, e a regra `playbook-marker` entra ali sem desenho novo.

## Ordem de implementação

1. `mcp_tokens` + `mcp_audit` + tela de token (depois do desenho) + rota com as ferramentas de leitura: quizzes e o resto do Anzol (funil, cortes, engajamento, versões, A/B, compras, respostas mascaradas). Inclui tirar a montagem do funil da página para `loadFunnelReport`.
2. `criar_quiz` e a edição direta de quiz novo.
3. `diffDocuments` com testes; `quiz_draft_history` e a mudança em `saveDraft`; `quiz_proposals`; telas de proposta e histórico (depois do desenho).
4. Regra `playbook-marker` em `publish-rules.ts` (arquivo do Marcelo, sem mudança de schema).
5. Captura e referência no MCP (`salvar_captura`, `ver_captura`, `ligar_captura`, `relatorio_de_fidelidade` com compliance) e a tela "Comparar com a referência".

Migrações: o repositório numera os arquivos em sequência (`supabase/migrations/0001_...` até `0010_tracking_contexto.sql`). Quando duas pessoas abrem PRs com migração ao mesmo tempo, as duas pegariam o `0011`. Regra: a migração só ganha número na hora de abrir o PR, com o próximo livre em `main`, e quem mergear depois renumera a sua.

## Decidido neste documento

- Rota única `/api/mcp` em route handler, sem estado, em cima dos serviços atuais.
- Token `anz_` com hash, escopo, validade de 90 dias, revogação imediata, erro de auth sempre igual.
- Registro de toda escrita e negação, sem o conteúdo dos argumentos.
- Leitura em resumo + detalhe sob pedido; `tracking` nunca exposto.
- `editar_etapa` recebe a etapa inteira; trava de revisão em toda escrita.
- Quiz novo criado pelo MCP pode ser editado direto até alguém abri-lo no Studio; daí em diante, só proposta.
- `diffDocuments` compara por id, com o formato acima; aceitar é por etapa/grupo, nunca por campo; conflito com o Studio bloqueia a unidade, sem merge.
- Desfazer e restaurar viram entradas novas; nada é apagado.
- Histórico do Studio por sessão (10 min sem salvar fecha), gravado no servidor junto com o rascunho.
- O MCP lê o Anzol inteiro: funil, cortes, engajamento, retenção da VSL, versões, teste A/B, compras, respostas, templates e domínios. Tudo reusa os cálculos das telas, com uma função de relatório compartilhada pela página do funil e pelo MCP.
- Lead mascarado por padrão; o lead completo só com o escopo `leads`, registrado no `mcp_audit`; o MCP não exporta em massa; comprador nunca aparece.
- Marcações do playbook (`[IMG: NN-descricao]`, `[TROCAR]`, `[SEM EQUIVALENTE: ...]`) no `name` da etapa; trava `playbook-marker` em `validateForPublish`, sem campo novo no schema.
- Cópia 100%: imagens, GIFs e animações do original entram no quiz pela `subir_midia_de_url` (Cloudinary, subpasta `anzol/original/<capturaId>/`), com `[IMG: NN-descricao]` no nome da etapa e um prompt de recriação na captura; o time troca depois. **Diverge do playbook do Marcelo** (imagens do concorrente só numa pasta de referência, campo de mídia vazio); é decisão do Vitral e falta a confirmação do Marcelo.
- `subir_midia_de_url` com proteção contra SSRF (IP resolvido e validado), tipo conferido pelos bytes, limite de tamanho e SVG recusado.
- Idioma `es-419` por padrão, com os países-alvo do playbook; sem `es-AR`.
- Compliance como aviso no relatório de fidelidade, sem bloquear.

## Respondido

1. Edição direta de quiz criado pelo MCP só até ele ser aberto no Studio: **sim**.
2. Token: **sem expiração** por padrão, com expiração opcional; os limites de uso ficam como estão.
3. `link_de_previa` com rota nova de prévia por link assinado: **ok**.
4. Material da captura (prints, JSON, Lottie): **R2 + tabela**, tudo guardado.
5. Retenção de 180 dias para `mcp_audit`: **ok**.
6. Migrações: número dado na hora de abrir o PR (ver "Ordem de implementação").
7. `saveDraft` com autor e origem, gravando o histórico na mesma transação: **ok**.
8. Janela de 10 min da sessão de edição: **ok**.
9. `loadFunnelReport` compartilhada pela página do funil e pelo MCP: **ok**.
10. Lead mascarado por padrão e escopo `leads` à parte: **ok**.
11. `playbook-marker` olhando também as etapas ocultas: **ok**.
13. Mídia do original: **o Cloudinary busca** (o mais barato); subpasta `anzol/original/<capturaId>/`.

## Implementação das propostas e do histórico (fase 3b, só backend)

Código em `src/features/propostas/`; migração `supabase/migrations/0017_propostas_historico.sql` (número a combinar). Onde o contrato acima era omisso ou o PR divergiu, ficou assim:

- **Nomes das tabelas e colunas em português**: `quiz_propostas` e `quiz_historico` (no lugar de `quiz_proposals` e `quiz_draft_history`). `quiz_propostas` ganhou `documento_base` e `documento_proposto` (o contrato chama de `before_document` e `proposed_document`) e `quiz_historico` ganhou `documento_depois`, `desfaz_id` e `atualizado_em`. Não há `diff` guardado: os itens da proposta já são a diferença.
- **Itens no lugar de `diffDocuments`.** A proposta guarda `itens`: um por etapa, um para a ordem das etapas (`ordem:etapas`), tema, navegação e um por oferta. Cada item tem `id` estável (`etapa:<stepId>`, `oferta:<id>`, `tema`, `navegacao`), `tipo`, `alvo`, `acao` (`adicionar`, `remover`, `editar`), `rotulo`, `antes`, `depois`, `status` (`pendente`, `aceito`, `recusado`, `obsoleto`) e `motivo`. A unidade de aceite é o item (etapa inteira, nunca campo). `diffDocuments` com rótulos por campo, para a tela, continua sendo trabalho da fase das telas.
- **Mover etapa** é um item só, `ordem:etapas`, que reordena as etapas comuns às posições que elas ocupam. Etapa nova aceita entra depois da vizinha que tinha na proposta (a primeira que ainda existir).
- **Status da proposta**: `aberta` enquanto houver item pendente; depois `aceita` (tudo aceito), `parcial` (parte aceita), `recusada` ou `obsoleta` (nada aceito e todo o resto obsoleto). Aceitar e recusar trabalham sobre itens: dá para aceitar uma seleção e recusar o resto em seguida.
- **Conflito** (`revisao_base` diferente da atual): ao aceitar, cada item é comparado com o rascunho de hoje; se a unidade mudou no Studio (ou foi removida), o item vira `obsoleto` com o motivo, não vai para o rascunho e os demais entram sobre o rascunho atual. Seleção que deixa o documento inválido (ex.: remover a oferta sem remover a etapa que a usa) não aplica nada e devolve o erro.
- **Desfazer** reverte, numa revisão nova (`origem = desfazer`, `desfaz_id`), só as unidades que a entrada mudou e que ninguém mexeu depois; as outras voltam em `ignorados`. Se nada puder ser revertido, erro. "Restaurar até aqui" ainda não foi feito (a restauração de versão publicada já grava `origem = restaurar`).
- **Ferramentas do MCP.** Não existe `propor_mudancas`: as próprias ferramentas de escrita (`adicionar_etapa`, `editar_etapa`, `mover_etapa`, `duplicar_etapa`, `ocultar_etapa`, `remover_etapa`, `editar_tema`, `editar_navegacao`, `salvar_oferta`) aceitam qualquer quiz. Em quiz que não é "novo do MCP" (criado pelo MCP e ainda não aberto no Studio) devolvem `{ proposta_id, revisao_base, itens, avisos }` e o rascunho não muda. `proposta_id` opcional acrescenta a operação a uma proposta aberta do mesmo dono do token (com a `revisao` base dela); sem ele, cada chamada abre uma proposta. Novas ferramentas de leitura: `listar_propostas` (`quizId`, `status?`), `ver_proposta` (`propostaId`; devolve `conflita_com_rascunho` e o conflito por item) e `ver_historico` (`quizId`, `limite?`). **Aceitar, recusar e desfazer não existem no MCP**, como este documento já dizia: só server actions do Studio (`src/features/propostas/actions.ts`, atrás de `requireStudioUser`).
- **Histórico gravado em `saveDraft` do serviço do quiz** (`src/features/quiz/service.ts`), que recebe `{ autor, origem, resumo?, propostaId?, desfazId? }`. O Studio (`saveDraftAction`), a restauração de versão, o MCP em quiz novo, o aceite e o desfazer passam por ali. Salvar o mesmo documento não cria entrada. O Studio agrupa por sessão (mesma pessoa, 10 min, nenhuma outra origem no meio).
- **Sem transação por ora.** Rascunho e histórico são duas gravações seguidas, não uma função no banco; se o histórico falhar, o save do editor não é perdido (erro no log). Aceitar grava o rascunho e depois o status da proposta. Trocar por uma função SQL, como `publish_quiz`, fica para quando a migração tiver número.

## Em aberto (para o Marcelo)

12. Confirma a cópia 100% com as imagens do original no quiz (com `[IMG]` e trava de publicação), diferente do playbook, que as deixa só na pasta de referência? Decisão do Vitral, falta a confirmação do Marcelo.
