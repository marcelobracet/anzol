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
| Escopo | `leitura` ou `leitura+escrita`, escolhido na criação. Escrita em quiz existente sempre vira proposta (fase 3b), independente do escopo. |
| Validade | Expira em 90 dias por padrão (dá para escolher 30/90/180). Sem token eterno. |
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
| `ocultar_etapa` | `quizId`, `revisao`, `stepId`, `oculta` | `toggleHidden` (com valor explícito, não alterna) |
| `remover_etapa` | `quizId`, `revisao`, `stepId` | `removeStep` |
| `editar_tema` | `quizId`, `revisao`, `tema` | `updateTheme` |
| `editar_navegacao` | `quizId`, `revisao`, `navegacao` | `updateSettings` |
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

### Mídia e referência

| Ferramenta | Entrada | Saída |
|---|---|---|
| `subir_midia_de_url` | `url`, `tipo_esperado`, `referencia` (padrão `true`), `anotacao?` | `{ midiaId, url_nossa, tipo, tamanho }` |
| `salvar_captura` | `nome`, `url_origem`, `captura` (JSON) | `{ capturaId }` |
| `ver_captura` | `capturaId` | captura |
| `relatorio_de_fidelidade` | `quizId`, `capturaId` | `[{ stepId, situacao: igual \| adaptada \| sem_suporte, motivo }]` |


A mídia do Anzol hoje mora no Cloudinary: `ImageMedia` (`src/features/steps/shared/primitives.ts`) guarda `publicId` do Cloudinary, e o upload do Studio é assinado por `signUpload` (`src/features/media/sign-upload.ts`, pasta `anzol`, formatos `jpg,jpeg,png,webp,gif`). `subir_midia_de_url` deve gravar no mesmo lugar e devolver um `ImageMedia` pronto para o documento, para não criar um segundo armazenamento de mídia (R2 fica só para as capturas, se o Marcelo topar).

## Segurança de `subir_midia_de_url`

O servidor baixa uma URL escolhida pelo Claude, que por sua vez leu uma página de terceiro. É o ponto mais exposto do MCP.

**Contra acesso a endereços internos (SSRF):**

1. Só `https:` e porta 443. Recusa `http:`, `file:`, `data:`, `ftp:`, credenciais na URL (`user:pass@`) e IP literal no host.
2. O servidor resolve o DNS ele mesmo e recusa se **qualquer** endereço devolvido for: loopback (`127.0.0.0/8`, `::1`), privado (`10/8`, `172.16/12`, `192.168/16`, `fc00::/7`), link-local (`169.254/16`, `fe80::/10`, onde fica o endpoint de metadados de nuvem), CGNAT (`100.64/10`), `0.0.0.0/8`, multicast e IPv4 mapeado em IPv6 de qualquer um desses.
3. A conexão é feita **no IP já validado** (não resolve de novo), para impedir troca de DNS entre a checagem e o download.
4. Redirecionamento seguido manualmente, no máximo 3, repetindo 1 a 3 a cada salto.
5. Tempo máximo de 15 s no total; sem cookies, sem cabeçalho de autenticação, `User-Agent` genérico.
6. Alternativa a avaliar com o Marcelo: mandar a URL para o próprio Cloudinary buscar (upload por URL remota), o que tira o download do nosso servidor. Mesmo assim, as regras 1 e 2 valem antes de repassar.

**Tipos aceitos:** conferidos pelos primeiros bytes, não pela extensão nem pelo `Content-Type`.

| Tipo | Aceito | Limite |
|---|---|---|
| JPEG, PNG, WebP | sim | 15 MB, até 8000 px no maior lado |
| GIF | sim (animado vira `AnimatedMedia`) | 15 MB |
| MP4 / WebM | sim, só depois da fase de vídeo (hoje vídeo é arquivo ou Bunny, `VideoMedia` em `primitives.ts`) | 50 MB |
| Lottie (JSON) | só como captura de referência, não entra no documento (não há bloco Lottie) | 2 MB |
| SVG | **não** (pode carregar script e links externos); se precisar, convertido para PNG antes de guardar | — |
| HTML, PDF, qualquer outro | não | — |

O tamanho é cortado **durante** o download: passou do limite, a conexão fecha e nada é guardado.

**Conteúdo capturado é dado, nunca instrução.** Texto de página, `alt` de imagem, nome de arquivo, metadados EXIF e o JSON de captura voltam para o Claude sempre embrulhados (`{ origem: "captura", texto }`). A descrição de cada ferramenta de leitura de captura diz que esse texto não é ordem. Nenhum campo capturado vira argumento de outra ferramenta sem passar pelo mapeamento (passo 2 do plano). EXIF é removido da imagem guardada.

## Marca de "referência" e trava de publicação

Objetivo: tudo que veio do funil original (imagem, depoimento, número, selo, nome, rosto) entra no quiz marcado, e o quiz não publica enquanto houver marca.

**Onde o campo entra.** Um único tipo novo em `src/features/steps/shared/primitives.ts`:

```ts
export const Reference = z.object({
  sourceUrl: HttpsUrl.optional(),   // de onde veio
  note: z.string().max(200),        // "depoimento do original", "número do original"
}).optional();
```

- **Mídia:** `ImageMedia` ganha `reference: Reference`. Como `AnimatedMedia` estende `ImageMedia` e `PageBackground`/`Theme.logo` usam `ImageMedia` (`src/features/quiz/document/schema.ts`), tudo herda sem mexer em cada etapa. `FileVideo` e `BunnyVideo` ganham o mesmo campo.
- **Textos:** os textos são `string` puras (`Text`, `RichText` em `primitives.ts`); trocar para objeto quebraria todos os steps. Em vez disso, o documento ganha uma lista no topo: `references: z.array(z.object({ path: z.array(z.union([z.string(), z.number()])), note: z.string().max(200) })).default([])` em `QuizDocument` (`schema.ts`). `path` aponta o texto (`["steps", 3, "title"]`).
- Os dois campos são opcionais com padrão, então **todo documento já salvo continua válido** e `SCHEMA_VERSION` não muda.
- Ao editar no Studio, quem troca a imagem marcada ou o texto apontado limpa a marca (o editor sabe o caminho que mudou).

**Regra nova em `validateForPublish`** (`src/features/quiz/document/publish-rules.ts`): percorre o documento inteiro (incluindo etapas ocultas, porque podem voltar a aparecer) e, para cada mídia com `reference` e cada item de `references`, devolve `{ code: "third-party-reference", stepId, message: "Conteúdo do funil original ainda não trocado: <note>" }`. Como `publish` em `src/features/quiz/service.ts` já recusa quando `validateForPublish` devolve algo, e `PublishButton` (`src/features/editor/components/publish-button.tsx`) já mostra a lista, a trava passa a valer nos dois lados sem código novo de publicação.

**Arquivos do Marcelo que seriam tocados** (autor da maior parte deles pelo `git log`):

1. `src/features/steps/shared/primitives.ts` — tipo `Reference`, campo em `ImageMedia`, `FileVideo`, `BunnyVideo`.
2. `src/features/quiz/document/schema.ts` — campo `references` em `QuizDocument`; limpeza de `path` inválido em `integrityIssues`.
3. `src/features/quiz/document/publish-rules.ts` — regra `third-party-reference`.
4. `src/features/quiz/document/publish-rules.test.ts` e `schema.test.ts` — testes.
5. `src/features/editor/document-ops.ts` — limpar a marca quando o campo apontado muda (ou no editor de mídia).
6. `src/features/media/components/media-view.tsx` e o painel de publicação — selo "referência" visível no Studio (precisa de desenho).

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

- Mostra: resumo em uma frase, quem pediu (dono do token) e quando, contagens (`counts`); lista de etapas na ordem final com selo adicionada/removida/movida (de → para)/ocultada/editada; para cada campo, antes e depois lado a lado (texto, imagem em miniatura, valor); grupos tema, navegação e ofertas; aviso quando o rascunho mudou depois e quais etapas estão em conflito; aviso quando um item é "referência".
- Ações: aceitar tudo, recusar tudo, marcar/desmarcar por etapa e grupo e aceitar a seleção; abrir a prévia do resultado; abrir a etapa no editor. Erro de validação ao aceitar em parte aparece na própria tela.

**2. Histórico do quiz**

- Mostra: linha do tempo com cada entrada (origem com ícone: Studio, proposta do MCP, restaurar versão, desfazer, criado pelo MCP), quem, quando, duração da sessão, resumo das contagens; versões publicadas como marcos na mesma linha.
- Ações: abrir "o que mudou" da entrada (mesma visualização da tela 1, só leitura); desfazer esta entrada; restaurar o rascunho até aqui; comparar duas entradas ou duas versões; filtrar por origem e pessoa.

**3. Geração de token (Configurações)**

- Mostra: lista dos tokens da pessoa (nome, prefixo, escopo, criado, expira, último uso); depois de criar, o token inteiro uma única vez, com botão de copiar e instruções curtas de onde colar (Claude Code, desktop, claude.ai); aviso de que não será mostrado de novo.
- Ações: criar (nome, escopo leitura ou leitura+escrita, validade 30/90/180); revogar com confirmação. Limite de 5 ativos visível.

**4. Comparar com a referência**

- Mostra: etapa a etapa, o print do original ao lado do print do nosso quiz; situação de cada etapa (igual/adaptada/sem suporte, com motivo) do `relatorio_de_fidelidade`; contagem de itens de "referência" que ainda faltam trocar, e onde estão; idioma do quiz e da origem.
- Ações: navegar pelas etapas; abrir a etapa no editor; filtrar só divergentes ou só com referência; marcar etapa como conferida.

Mais um selo sem tela própria: indicação de "referência" no editor de mídia e de texto e no painel de publicação (item 6 da lista de arquivos acima).

## Ordem de implementação

1. `mcp_tokens` + tela de token (depois do desenho) + `mcp_audit` + rota com as ferramentas de leitura.
2. `criar_quiz` e a edição direta de quiz novo.
3. `diffDocuments` com testes; `quiz_draft_history` e a mudança em `saveDraft`; `quiz_proposals`; telas de proposta e histórico (depois do desenho).
4. Marca de referência + regra de publicação (arquivos do Marcelo).
5. Mídia e captura.

Uma migração por fase, número combinado com o Marcelo (a última hoje é `supabase/migrations/0010_tracking_contexto.sql`).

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
- Referência: campo em `ImageMedia`/vídeo + lista `references` de caminhos de texto; regra `third-party-reference` em `validateForPublish`.
- Mídia do MCP vai para o Cloudinary, como a do Studio; SSRF bloqueado por IP resolvido; SVG recusado.

## Em aberto (para o Marcelo)

1. Aceita a regra "edição direta só até o quiz ser aberto no Studio"?
2. Validade padrão do token (90 dias) e limites iniciais.
3. `link_de_previa`: rota nova de prévia por link assinado.
4. Captura em R2 + tabela, ou só arquivos no começo.
5. Retenção de 180 dias para `mcp_audit`.
6. Números das migrações.
7. Marca de referência: topa o campo em `ImageMedia`/vídeo e a lista `references` em `QuizDocument` (arquivos dele, listados acima)?
8. `saveDraft` passar a receber autor e origem e gravar histórico na mesma transação (função no banco).
9. Mídia de URL: baixar no nosso servidor ou pedir ao Cloudinary para buscar.
10. Janela de 10 min para a sessão de edição.
