# Spec 0002 — Tudo em blocos

Status: em revisão · PRD: `./prd.md` · Autor: Vitral (com Claude) · Revisor: Marcelo · Atualizado: 2026-12-16

As 4 perguntas ao Marcelo continuam abertas. Onde a spec depende de uma delas, ela usa a recomendação da proposta ([blocos-interativos.md](../../blocos-interativos.md)) e marca **(pendente P1 a P4)**. A lista está no fim.

## Resumo técnico

A etapa `blocks` passa a aceitar seis blocos interativos (no máximo um por etapa) e blocos novos de conteúdo. Todo bloco ganha dois campos opcionais, `style` e `rules`. O topo da página (avisos, voltar, progresso) e o preload ficam em `settings`, uma vez por quiz. O estilo padrão por tipo de bloco fica em `theme.blockStyles`. Quem hoje pergunta `step.type === "question"` passa a perguntar a `interactiveOf(step)`, e por isso Funil, Respostas, CSV e GA4 não mudam de formato. "Converter em Blocos" é uma função pura que mantém o `stepId` e os ids das opções. Não há migration de banco, e nenhum documento existente muda.

## Contexto no código

| Arquivo | Hoje |
| --- | --- |
| `src/features/steps/blocks/schema.ts` | 8 blocos de conteúdo e `BlocksStep` (`blocks` até 30, `ctaLabel` obrigatório) |
| `src/features/steps/blocks/style.ts` | `TextStyle` (título e texto), `MediaStyle`, variações por resposta, posição livre |
| `src/features/steps/blocks/blocks-view.tsx` | desenha os blocos em ordem, a camada de imagens livres e o botão preso embaixo |
| `src/features/steps/*/schema.ts` | schema de cada etapa. A tarefa 1 está separando os `*Core` |
| `src/features/steps/interactive.ts` | criado pela tarefa 1: `interactiveOf`, `optionsOf`, `videoOf`, `timerOf` |
| `src/features/quiz/document/schema.ts` | `Theme`, `settings` (`showProgress`, `allowBack`, `mode`) e integridade |
| `src/features/quiz/document/publish-rules.ts` | consentimento, prazo da oferta, modo VSL, etapa final |
| `src/features/runtime/engine.ts` | estado, avanço, pontos e tags |
| `src/features/runtime/components/quiz-player.tsx` | cabeçalho fixo, barra de progresso, eventos, faixa do VSL |
| `src/features/tracking/track-service.ts` | **valida no servidor** se a etapa aceita `answer`, `lead` e `vsl_progress` |
| `src/features/editor/document-ops.ts` | operações puras do editor |

Três fatos do código que a proposta não trazia e que mudam o desenho:

1. `track-service.ts` recusa `answer`, `lead` e `vsl_progress` quando a etapa não é `question`, `leadForm` ou `vsl`. Sem mudar isso, o bloco funciona na tela e o dado se perde.
2. `editar_navegacao` do MCP troca o `settings` inteiro por três campos. Como está, uma chamada apagaria o topo e o preload.
3. Os ids de opção são únicos **por etapa**, não no documento inteiro. A spec mantém assim.

## Desenho

```
QuizDocument
├─ theme
│   └─ blockStyles?      estilo padrão por tipo de bloco
├─ settings
│   ├─ showProgress, allowBack, mode     (iguais a hoje)
│   ├─ top?              avisos, voltar, progresso
│   └─ preload?
└─ steps[]
    ├─ section?          nome da seção (qualquer tipo de etapa)
    └─ type "blocks"
        ├─ blocks[]      conteúdo + no máximo 1 interativo
        └─ verticalAlign?, ctaLabel?
```

### Regra de compatibilidade

Vale para todo PR desta spec:

- Campo novo em objeto que já existe é `.optional()`, **nunca** `.default()`. O `default` grava a chave no documento e muda o resultado do parse.
- Regra nova que invalida documento (`superRefine`) só olha tipos novos. Exemplo: id de bloco repetido existe hoje em etapas duplicadas e não pode virar erro de schema.
- Sem campo novo, o código segue o caminho de hoje e gera o mesmo HTML.
- **Ler antes de gravar.** Schema e player de um tipo novo vão ao ar antes de o editor, o MCP ou a importação conseguirem criar esse tipo. Um documento publicado com tipo que o código não conhece falha em `parseDocument` e derruba a página. Por isso, depois de publicado o primeiro quiz com um tipo novo, não se volta o deploy para antes da leitura dele.

## Dados

Migrations: nenhuma. Mudanças no `QuizDocument`, com `SCHEMA_VERSION` ainda em 1.

### Campos comuns

```ts
// steps/blocks/style.ts
export const BlockPosition = z.discriminatedUnion("mode", [
  ...ImagePosition.options,                   // "fluxo" e "fixa" (livre), como hoje
  z.object({ mode: z.literal("rodape") }),    // presa embaixo
]);

// TextStyle já existe e é um subconjunto: título e texto antigos continuam válidos.
export const BlockStyle = TextStyle.extend({
  background: StyleColor.optional(),
  pressedBackground: StyleColor.optional(),   // "Ao tocar": botão e opções
  disabledBackground: StyleColor.optional(),  // "Desativado": botão
  width: z.number().int().min(20).max(100).optional(),      // %
  minHeight: z.number().int().min(24).max(400).optional(),  // px
  padding: z.number().int().min(0).max(64).optional(),
  radius: z.number().int().min(0).max(64).optional(),
  border: z.object({ width: z.number().int().min(0).max(8), color: StyleColor }).optional(),
  shadow: z.enum(["none", "sm", "md", "lg"]).optional(),
  position: BlockPosition.optional(),
  animation: z.enum(["none", "appear", "pulse", "glow", "shake", "bounce"]).optional(),
});

export const BlockRules = z.object({
  when: z.object({ stepId: Id, optionIds: z.array(Id).min(1).max(12) }).optional(),
  delaySec: z.number().int().min(0).max(120).optional(),
});

const Common = { style: BlockStyle.optional(), rules: BlockRules.optional() };
const CommonInteractive = { style: BlockStyle.optional(), rules: BlockRules.omit({ when: true }).optional() };
```

- Todos os blocos, novos e antigos, recebem `Common`. `title` e `text` mantêm `variants`.
- `media` já tem `radius`, `border`, `align` e `position` na raiz. Esses campos continuam lá e são a única fonte. O `style` da mídia não aceita `radius`, `border` nem `position`. Nela, os campos de texto do `style` valem para a legenda.
- `style` age na parte principal do bloco: em `options`, em cada opção; em `leadForm`, em cada campo; em `percentages` e `testimonials`, em cada item; nos demais, no bloco inteiro. Espaço acima e abaixo, largura e posição valem sempre para o bloco inteiro.
- As abas são as mesmas em todos (R4). No Espaço, a aba Estilo mostra só a altura. Nos blocos do topo, a aba Regras é a escolha das etapas.
- O bloco interativo não aceita `rules.when`, só `delaySec`. Uma pergunta que some para parte das pessoas mudaria a base do Funil.

### Blocos interativos (R1)

Os nomes são os de `Interactive["kind"]`, da tarefa 1.

```ts
z.object({ id: Id, type: z.literal("options"),  ...optionsBlockShape,  ...CommonInteractive })
z.object({ id: Id, type: z.literal("leadForm"), ...leadFormBlockShape, ...CommonInteractive })
z.object({ id: Id, type: z.literal("loading"),  ...loadingCoreShape,   ...CommonInteractive })
z.object({ id: Id, type: z.literal("video"),    ...vslCoreShape, video: VideoMedia.optional(), ...CommonInteractive })
z.object({ id: Id, type: z.literal("timer"),    ...timerBlockShape, title: Text.optional(), ...CommonInteractive })
z.object({ id: Id, type: z.literal("result"),   ...resultBlockShape,   ...CommonInteractive })
```

| Bloco | Campos | Diferença para o `*Core` |
| --- | --- | --- |
| `options` | `prompt`, `footnote`, `optionStyle`, `selection`, `layout`, `date`, `options` | `selection` de múltipla escolha sem `ctaLabel` |
| `leadForm` | `fields`, `consent` | sem `ctaLabel` |
| `loading` | `messages` | nenhuma |
| `video` | `banner`, `bannerStyle`, `pauseScreen`, `unmuteButton`, `aspect`, `accentColor`, `pageBackground`, `progressBar`, `cta`, `toast`, `liveViewers` | mais `video`, que ficou fora do Core |
| `timer` | `offerId`, `expiredText` | sem `ctaLabel`, mais `title` |
| `result` | `variants`, `fallback`, `voiceNote` | sem `ctaLabel` |

- **O texto do botão mora no bloco Botão.** Para quem já consome o `*Core` não mudar, `interactiveOf` devolve o `core` completo e preenche `ctaLabel` com o texto do botão principal. O bloco não guarda uma segunda cópia.
- **O `title` do contador fica dentro do bloco.** Ele some quando o prazo acaba e dá lugar a `expiredText`. Num bloco Título separado, "Sua oferta termina em" continuaria na tela depois do fim.
- As regras de hoje acompanham o bloco: layout de data exige caixas e escolha única, e `toast.leadSeconds` não passa de `cta.showAt`.
- As formas (`*Shape`) precisam ser exportadas pelos schemas das etapas. **(pendente P2)**

**Um interativo por etapa (pendente P1).** Regra de schema em `BlocksStep.superRefine`, com a mensagem "Só um bloco interativo por etapa". Só conta tipos novos, então não invalida documento existente. Colunas não aceitam interativo.

### Botão

```ts
z.object({
  id: Id,
  type: z.literal("button"),
  label: Text.min(1).optional(),   // sem texto: "Continuar" no idioma do quiz
  action: z.discriminatedUnion("type", [
    z.object({ type: z.literal("advance") }),
    z.object({ type: z.literal("checkout"), offerId: Id }),
  ]),
  ...Common,
})
```

`BlocksStep.ctaLabel` passa a ser opcional e continua funcionando como **botão automático** para as etapas de hoje.

**Quando a etapa tem bloco Botão com `advance`**, o automático não aparece. **Quando não tem**, vale a tabela:

| Interativo da etapa | Botão automático |
| --- | --- |
| nenhum | sim, com `ctaLabel` |
| `options` de toque único que avança sozinho | não |
| `options` múltipla, sem avanço automático ou de data | sim |
| `leadForm`, `timer`, `result` | sim |
| `loading`, `video` | não |

Comportamento do `advance`:

- Com `options`, fica desativado até `canAdvance`. No layout de data, até dia, mês e ano estarem preenchidos, como hoje. Com `leadForm`, envia o formulário. Nos outros casos, avança.
- Com `loading`, o botão não aparece, porque a etapa avança sozinha.
- Na última etapa não aparece, como hoje. A exceção é o `timer`: na última etapa, leva ao checkout da oferta dele.
- `checkout` registra `checkout_click` e abre a oferta em qualquer posição do quiz.
- **A pessoa nunca fica presa.** Se todos os botões `advance` sumirem por `rules.when`, o automático volta, com `ctaLabel` ou "Continuar". Um botão que só espera `delaySec` não dispara essa volta.

A ligação entre botão e interativo é um contexto React da etapa (`StepFlow`): o interativo registra `ready`, `busy` e `submit`, e o botão lê.

### Porcentagens (R5)

```ts
z.object({
  id: Id,
  type: z.literal("percentages"),
  format: z.enum(["cards", "bars", "ring"]),
  items: z.array(z.object({ id: Id, label: Text.min(1), value: z.number().int().min(0).max(100) })).min(1).max(6),
  caption: Text.optional(),        // embaixo do número, ex.: "compatible"
  durationMs: z.number().int().min(500).max(8000).default(3000),
  start: z.enum(["stagger", "together"]).default("stagger"),
  showCheck: z.boolean().default(true),
  lockButton: z.boolean().default(false),
  colors: z.object({ low: Hex, mid: Hex, high: Hex })
    .default({ low: "#E5484D", mid: "#F2B705", high: "#2F9E5B" }),
  ...Common,
})
```

- **Número e desenho saem do mesmo valor.** Um `requestAnimationFrame` calcula o valor atual e escreve o texto e a variável CSS do anel ou da barra no mesmo quadro, sem re-render do React.
- **A cor segue o valor mostrado:** até 33 usa `low`, até 66 usa `mid`, acima usa `high`. Um item de 50% termina amarelo. A troca é gradual, em 200 ms.
- `durationMs` é a duração de cada item. Em `stagger`, cada um começa quando o anterior chega à metade.
- Começa quando 40% do bloco aparece na tela e roda uma vez por visita à etapa. Na prévia do Studio, repete.
- `lockButton` segura os botões `advance` até o fim. Nesse caso a animação começa ao abrir a etapa, para o botão não ficar preso por causa de um bloco fora da tela.
- `ring` mostra só o primeiro item. Os outros ficam guardados se a pessoa trocar de formato.
- Com "reduzir movimento", o número final aparece direto, com ✓ e botão liberado.
- O leitor de tela recebe só o valor final ("Programa antiedad: 84%"), nunca a contagem.

### Outros blocos de conteúdo (R8 e conversão)

```ts
z.object({ id: Id, type: z.literal("testimonials"), ...testimonialsShape, ...Common }) // SocialProofCore sem ctaLabel

z.object({ id: Id, type: z.literal("spacer"), height: z.number().int().min(4).max(200).default(24), rules: BlockRules.optional() })

z.object({
  id: Id, type: z.literal("divider"),
  line: z.enum(["solid", "dashed", "dotted"]).default("solid"),
  thickness: z.number().int().min(1).max(8).default(1),
  ...Common,                                   // a cor da linha é style.color
})

z.object({
  id: Id, type: z.literal("columns"),
  columns: z.array(z.array(ColumnBlock).max(6)).min(2).max(3),
  ratio: z.enum(["1:1", "1:2", "2:1"]).default("1:1"),   // só com 2 colunas
  gap: z.number().int().min(0).max(48).default(12),
  ...Common,
})

z.object({                                     // Selo
  id: Id, type: z.literal("badge"),
  text: Text.min(1).optional(),
  image: ImageMedia.optional(),
  placement: z.enum(["flow", "top-left", "top-right", "bottom-left", "bottom-right"]).default("flow"),
  ...Common,
})
```

- `ColumnBlock` aceita `title`, `text`, `card`, `media`, `quote`, `timeline`, `testimonials`, `percentages`, `spacer` e `divider`. Não aceita interativo, botão, selo nem outra coluna. As colunas ficam lado a lado também no celular.
- O limite de 30 blocos conta também os que estão dentro de colunas. Essa conta só vale para etapa que tem `columns`.
- **Selo** tem dois usos. Em `flow` é a pílula que a Pergunta já tem acima do título (`badge`). Nos cantos é o Selo fixo: fica preso à tela ao rolar, por cima do conteúdo e sem receber toque. Nos cantos de baixo, sobe para não cobrir o botão preso.
- `badge` sem texto e sem imagem é válido no rascunho e não aparece na página.

O bloco `media` ganha `externalImage: z.object({ url: HttpsUrl, alt: Text.max(200).optional() }).optional()`, usado quando `media` está vazio. A etapa Informação guarda em `below.imageUrl` uma imagem do R2 só com URL, e `ImageMedia` exige `publicId`, largura e altura do Cloudinary. Sem esse campo, a conversão perderia a imagem.

### Etapa

```ts
// StepBase
section: z.string().min(1).max(40).optional()

// BlocksStep
verticalAlign: z.enum(["top", "center"]).optional()   // sem valor: topo, como hoje
ctaLabel: Text.min(1).optional()
```

`verticalAlign: "center"` existe porque Carregamento e Oferta com prazo são centralizados na altura da tela.

### Topo compartilhado (R3)

Mora em `settings.top`, uma vez por quiz.

```ts
const Scope = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("all") }),
  z.object({ mode: z.literal("except"), stepIds: z.array(Id).max(60) }),
  z.object({ mode: z.literal("only"), stepIds: z.array(Id).max(60) }),
]);

const TopBlock = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("notice"),
    enabled: z.boolean(),
    messages: z.array(Text.min(1).max(80)).min(1).max(2),
    showLogo: z.boolean(),
    rating: z.string().min(1).max(8).optional(),        // "4,8"
    sticky: z.boolean(),
    scope: Scope.optional(), style: BlockStyle.optional(),
  }),
  z.object({
    type: z.literal("back"),
    center: z.enum(["auto", "logo", "section", "none"]),
    scope: Scope.optional(), style: BlockStyle.optional(),
  }),
  z.object({
    type: z.literal("progress"),
    shape: z.enum(["auto", "continuous", "segments"]),
    scope: Scope.optional(), style: BlockStyle.optional(),
  }),
]);

// settings
top: z.array(TopBlock).max(3).refine(/* um de cada tipo */).optional()
```

**Ordem.** A da lista. Voltar e progresso que não estiverem nela entram no fim, nessa ordem, com a aparência de hoje. Sem `top`, o topo é o de hoje.

**Convivência com `showProgress` e `allowBack`.** Eles continuam sendo a chave geral, e o `top` diz como e onde. Um elemento aparece quando a chave geral, o escopo e a regra da etapa permitem:

| Elemento | Chave geral | Escopo | Regra da etapa, igual a hoje |
| --- | --- | --- | --- |
| Avisos | `notice.enabled` | `scope` | nenhuma |
| Voltar | `allowBack` | `scope` | some na primeira etapa e no carregamento |
| Progresso | `showProgress` | `scope` | some na página só de VSL |

- `showProgress: false` apaga a barra em todas as etapas, mesmo com `progress` em `top`. Ligar ou desligar no painel muda a chave geral e guarda a configuração.
- `scope` do voltar esconde só o botão. O nome da seção ou a logo continuam. Quem decide se a pessoa pode voltar continua sendo `allowBack`, no `engine`.
- Na página só de VSL, voltar e progresso seguem escondidos. O aviso aparece, se o escopo deixar.
- O `banner` do vídeo continua por etapa e fica abaixo do aviso.

**Escopo.** Sem `scope`, aparece em todas. O editor grava `except` por padrão, e assim uma etapa nova já nasce com o elemento. Id de etapa que não existe mais é ignorado, não é erro: aceitar uma proposta pode remover a etapa sem passar pelo editor. `removeStep` limpa o id, e `duplicateStep` põe a cópia na mesma lista da original. O texto "em 52 de 55 etapas" conta as etapas em que o elemento de fato aparece.

**Aviso.** Com dois textos, alterna a cada 4 s. A altura é fixa para a página não pular. Com "reduzir movimento", mostra os dois juntos, separados por " · ", sem alternar. O leitor de tela lê os dois uma vez. `sticky` prende ao topo com `position: sticky`, para funcionar também na moldura do Studio. A logo é a do tema.

**Nome da seção.** `section` vale da etapa em que está até a próxima etapa com outro nome. `center: "auto"` mostra a seção quando houver e, sem ela, a logo, como hoje.

**Barra em partes.** `auto` divide a barra quando alguma etapa visível tem `section`. Cada parte é uma seção, e as etapas antes da primeira formam uma parte sem nome. A parte atual enche com `(posição na seção + 1) / etapas da seção`. Sem seção, vale `progress()` de hoje. A conta usa todas as etapas do quiz, também aquelas em que a barra não aparece.

### Preload (R6)

```ts
// settings
preload: z.object({
  enabled: z.boolean(),
  background: Hex.optional(),       // sem valor: fundo do tema
  logo: ImageMedia.optional(),      // sem valor: logo do tema
  name: Text.max(40).optional(),    // nome do app embaixo da logo
  animation: z.enum(["pulse", "spin", "none"]),
}).optional()
```

O preload é uma camada por cima da página, que já veio pronta do servidor:

1. O layout do runtime (`src/app/r/[host]/[ab]/[[...slug]]/layout.tsx`) escreve a camada antes do conteúdo, só com HTML e CSS. O HTML da primeira etapa vai na mesma resposta e nunca espera o preload.
2. Um script de poucas linhas no fim do `body` marca a camada como pronta quando as imagens prioritárias da primeira etapa terminam (com sucesso ou erro). Se já terminaram, marca na hora. A camada some em 150 ms.
3. **Teto de 1,2 s.** Uma animação CSS esconde a camada nesse tempo mesmo sem JavaScript e mesmo que uma imagem não carregue.
4. O script muda um atributo e não remove o elemento, para não quebrar a hidratação.

Não há tempo mínimo. Enquanto visível, a camada recebe o toque, para ninguém responder sem ver a pergunta. Aparece só na abertura da página, nunca entre etapas. Hidratação, eventos e download das imagens não esperam por ela. Vídeo não é esperado.

### Estilo: tema, tipo, bloco (R4)

```ts
// Theme
blockStyles: z.partialRecord(BlockType, BlockStyle).optional()
```

`resolveStyle(theme, block)` é pura e junta três camadas. A mais específica vence, **campo a campo**:

1. **Tema:** as variáveis `--q-*` e a aparência padrão do componente.
2. **Tipo:** `theme.blockStyles[block.type]`.
3. **Bloco:** `block.style`.

- `border` e `position` são trocados inteiros, sem misturar partes.
- `preset` vira tamanho, peso e altura de linha **dentro da própria camada**, antes da junção. Um bloco com preset "Legenda" vence o tamanho definido no tipo.
- A cor `"tema"` é uma escolha, não um vazio: no bloco, ela vence a cor do tipo e volta à cor do tema.
- `blockStyles` ignora `position` do modo `fixa`, porque coordenada é de um bloco só.
- Vale só para blocos. Etapas antigas e o botão automático não leem `blockStyles`.

**Ações da aba Estilo (R7).** Copiar estilo guarda o `style` na sessão do editor. Colar aplica só os campos que o tipo de destino aceita. Voltar ao tema apaga `block.style`, e o bloco passa a seguir o tipo e, sem ele, o tema. "Usar em todos os botões do quiz" grava o estilo em `theme.blockStyles.button` e apaga o `style` de todos os botões, preservando a posição livre de cada um. Antes, avisa quantos blocos mudam.

### Regras de exibição (R4)

- **Por resposta:** o bloco aparece se a pessoa marcou **qualquer uma** das `optionIds` na etapa `stepId`. Sem resposta, não aparece.
- **Por tempo:** aparece `delaySec` segundos depois de a etapa abrir. Ao voltar a uma etapa já vista na mesma visita, aparece na hora.
- Com as duas, precisa das duas.
- Um bloco escondido não deixa espaço. Um bloco interativo escondido pelo tempo também não libera o avanço.
- `rules` mostra ou esconde o bloco. `variants`, que já existe, troca o conteúdo. Os dois podem ser usados juntos.
- Em "Montar", o editor mostra todos os blocos, com um selo nos que têm regra. "Testar como a pessoa" aplica as regras.
- O editor só lista perguntas anteriores à etapa.

## Conversão (R2)

`convertToBlocks(step: Step): { step: BlocksStep; notes: string[] }`, em `document-ops.ts`. É pura e não altera a entrada. Etapa `blocks` volta igual.

**Valem para todos os tipos:**

- `id`, `name`, `hidden`, `background` e `section` passam iguais. Marcações do playbook no `name` continuam travando a publicação. **(pendente P4)**
- Ids de opções, variantes e depoimentos são mantidos, e assim respostas, regras e variações continuam apontando certo.
- Campo opcional vazio ou ausente não gera bloco.
- Os blocos entram na ordem em que a etapa antiga desenha.
- Nenhum `ctaLabel` de etapa é gravado: o botão vira bloco, com `style.position` em `rodape`, que é a aparência de hoje.

### Pergunta (`question`)

| Campo | Destino |
| --- | --- |
| `badge` | bloco `badge`, `placement: "flow"`, centralizado |
| `title` | `title.text`. Com `badge`, estilo 30 px, peso 800, centralizado |
| `subtitle` | `text.body`, altura de linha 1,5. Com `badge`, 18 px e centralizado |
| `media` | `media.media`, com `align: "center"` (mantém os cantos do tema) |
| `mediaCaption` | `media.caption`, com `style.align: "center"` |
| `prompt`, `footnote`, `optionStyle`, `layout`, `date`, `options` | mesmos campos em `options` |
| `selection` única | igual. Com `autoAdvance: false` ou layout de data, mais um `button` sem `label` |
| `selection` múltipla | `mode`, `min` e `max` iguais. `ctaLabel` vira `button.label` |

`mediaCaption` sem `media` não aparece hoje. A conversão cria o bloco `media` com a legenda mesmo assim, e a página continua sem mostrar.

### Informação (`info`)

| Campo | Destino |
| --- | --- |
| `media` | `media.media` |
| `title` | `title.text` |
| `voiceNote` | `voiceNote.voiceNote` |
| `body` | `text.body` |
| `below.imageUrl`, `below.imageAlt` | segundo `media`, em `externalImage` |
| `below.text` | segundo `text` |
| `ctaLabel` | `button.label` |

### Prova social (`socialProof`)

| Campo | Destino |
| --- | --- |
| `title` | `title.text` |
| `layout`, `items` (com `consentConfirmed`) | mesmos campos em `testimonials` |
| `ctaLabel` | `button.label` |

### Carregamento (`loading`)

| Campo | Destino |
| --- | --- |
| `media` | `media.media` |
| `title` | `title.text`, centralizado |
| `messages` | `loading.messages` |
| (centralizado na tela) | `verticalAlign: "center"` |

A [PR 65](https://github.com/marcelobracet/anzol/pull/65), aberta, mexe no estilo desta etapa. Se entrar antes, os campos dela vão para o `LoadingCore` e para esta tabela.

### Captura de lead (`leadForm`)

| Campo | Destino |
| --- | --- |
| `title` | `title.text` |
| `subtitle` | `text.body`, altura de linha 1,5 |
| `fields`, `consent` | mesmos campos em `leadForm` |
| `ctaLabel` | `button.label` |

### Resultado (`result`)

| Campo | Destino |
| --- | --- |
| `variants`, `fallback`, `voiceNote` | mesmos campos em `result`, que desenha mídia, título, áudio e texto da variante escolhida |
| `ctaLabel` | `button.label` |

### VSL (`vsl`)

| Campo | Destino |
| --- | --- |
| `headline` | `title.text`, 24 px, peso 800, centralizado |
| `subheadline` | `text.body`, centralizado |
| `video`, `banner`, `bannerStyle`, `pauseScreen`, `unmuteButton`, `aspect`, `accentColor`, `pageBackground`, `progressBar`, `cta`, `toast`, `liveViewers` | mesmos campos em `video` |

O `banner` continua no topo da página e o `pageBackground` continua pintando a etapa: o player lê os dois por `videoOf(step)`. O botão de compra é o `cta` do vídeo, com `showAt`, e não vira bloco Botão. O tempo já assistido é guardado por `stepId` e continua valendo.

### Oferta com prazo (`offerTimer`)

| Campo | Destino |
| --- | --- |
| `offerId`, `title`, `expiredText` | mesmos campos em `timer` |
| `ctaLabel` | `button.label` |
| (centralizado na tela) | `verticalAlign: "center"` |

### O que pode mudar no visual

A conversão não perde campo, mas não promete pixel igual. Diferenças aceitas:

- O espaço entre elementos passa ao vão padrão dos blocos (16 px).
- O subtítulo fica com a opacidade do bloco Texto (0,9 em vez de 0,8).
- No VSL, "N assistindo agora" fica junto do vídeo, abaixo do título, e o título não cresce em telas largas.

**Formatação que era texto puro.** Hoje aceitam `**negrito**` só o título e o subtítulo da Pergunta e os textos longos da Informação (`body` e `below.text`). Nos outros campos que viram Título ou Texto, esses sinais aparecem como foram escritos e, no bloco, virariam formatação. Quando o texto tiver sinais que o `rich-text` reconhece, a função devolve um aviso em `notes`, e o editor mostra antes de confirmar.

No editor, "Converter em Blocos" mostra a prévia e os avisos, troca a etapa no rascunho e oferece Desfazer. Não existe conversão automática nem em lote.

## Contratos

### Quem olha o tipo da etapa

| Onde | Muda para |
| --- | --- |
| `runtime/engine.ts`, `runtime/page-style.ts`, `dashboard/csv.ts`, `dashboard/engagement.ts`, `publish-rules.ts`, `document/schema.ts` | `interactiveOf`, já em andamento na tarefa 1 |
| `tracking/track-service.ts` | `answer` exige `optionsOf`, `lead` exige formulário, `vsl_progress` exige `videoOf` |
| `runtime/components/quiz-player.tsx` | evento `answer`, evento `vsl_view`, voltar no carregamento, página só de VSL e `banner` |
| `runtime/interpolate.ts`, `runtime/variables.ts` | `{{answer.<stepId>}}` lê opções de bloco |
| `steps/blocks/blocks-view.tsx` (`optionOrder`), `blocks-canvas.tsx`, `blocks-form.tsx`, `block-style-fields.tsx` | lista de perguntas por `optionsOf` |
| `dashboard/report.ts` | retenção de vídeo por `videoOf` |
| `editor/offer-ops.ts`, `mcp/read-tools.ts` (`offerOf`) | novo `offersOf(step)`: contador, CTA do vídeo e botões de checkout |
| `editor/document-ops.ts` (`withFreshIds`) | id novo para blocos, opções, variantes e itens, também dentro de colunas |
| `propostas/units.ts`, `propostas/apresentacao.ts`, `app/r/.../page.tsx` | novo `titleOf(step)` |

`titleOf(step)` devolve o `title` da etapa. Em Blocos, devolve o primeiro bloco Título, sem marcas de formatação, ou o `title` do contador, ou o do `fallback` do resultado. Sem nenhum, devolve `undefined`, e quem chama usa o `name` da etapa.

No título da aba do navegador, uma primeira etapa de Blocos mostra hoje o slug. Para não mudar quiz publicado, o `titleOf` só vale ali quando a etapa tem bloco interativo ou Botão.

### Funil, Respostas e CSV

- **Funil:** conta `step_view` por `stepId`. Nada muda no banco nem nas consultas.
- **Respostas e CSV:** uma coluna por etapa com opções, de qualquer tipo. O cabeçalho é `titleOf` ou, sem ele, o `name`. Versões com a etapa antiga e com a convertida somam, porque `stepId` e `optionId` são os mesmos.
- **Retenção do vídeo:** igual, por `stepId`.
- O lead continua em `leads`, com a mesma validação no servidor e o mesmo aceite.

### GA4 e Meta

Nomes e parâmetros ficam iguais. `step_type` receberia `"blocks"` depois da conversão e quebraria relatórios do GA4 por tipo. Por isso `describeStep` envia o tipo equivalente: `options` envia `question`, `video` envia `vsl`, `timer` envia `offerTimer`, e `leadForm`, `loading` e `result` enviam o próprio nome. Sem interativo, envia `blocks`, como hoje. `vsl_view` (ViewContent na Meta) sai também para o bloco de vídeo.

### Regras de publicação

| Código | Regra |
| --- | --- |
| `social-proof-consent` | vale para `testimonials`, também dentro de colunas |
| `offer-timer-without-expiry`, `offer-timer-expired` | valem para `timer` |
| `vsl-mode-without-vsl` | aceita etapa com bloco `video` |
| `invalid-final-step` | Blocos encerra o quiz sem interativo (como hoje), com `result`, `video` ou `timer`, ou com botão de checkout. Com `options`, `leadForm` ou `loading` e sem checkout, não encerra |
| `block-rule-invalid` (novo) | `rules.when` aponta para etapa ou opção que não existe, está oculta ou não vem antes |

Oferta inexistente em `timer`, `video.cta` ou botão de checkout é erro de schema, como hoje no VSL. Tudo mais que for incompleto vira regra de publicação, não de schema, para o autosave não travar.

### MCP

| Ferramenta | Mudança |
| --- | --- |
| `ver_quiz`, `ver_versao` | cada etapa ganha `interativo?` e `ofertas?`. `tipo` e `oferta` continuam |
| `ver_tema` | sem mudança no contrato: já devolve `theme` e `settings` inteiros, agora com `blockStyles`, `top` e `preload` |
| `editar_navegacao` | aceita `top` e `preload`, opcionais. **Campo ausente mantém o valor atual**, e `null` apaga |
| `editar_tema` | `blockStyles` ausente mantém o atual, e `{}` apaga |
| `editar_etapa`, `adicionar_etapa` | sem mudança: recebem a etapa inteira e o schema valida |
| `converter_em_blocos` (nova) | entrada `quizId`, `revisao`, `proposta_id?`, `stepId`. Saída igual à das outras de escrita, com `notes` em `avisos`. Erros: `nao_encontrado` e conflito de revisão, como as outras |

A correção do `editar_navegacao` entra **antes ou junto** do campo `settings.top`.

Nas propostas, o topo e o preload fazem parte do item `navegacao`, e `blockStyles` do item `tema`. Não há tipo novo de item. A tabela de rótulos de `apresentacao.ts` ganha os nomes dos campos novos.

### Importação

As regras de `importacao/etapas.ts` continuam gerando os tipos antigos, e `juntarResultados` depende deles. Quando os tipos antigos saírem do menu (tarefa 8), `mapearCaptura` passa cada etapa por `convertToBlocks` **no fim**, depois de juntar os resultados. O relatório guarda o tipo original em `tipo`. `copiar_etapas` segue o mesmo caminho.

## Estados e erros

| Situação | O que a pessoa vê | O que o Studio mostra |
| --- | --- | --- |
| Segundo interativo na etapa | não chega a ser salvo | chip apagado: "Esta etapa já tem Opções. Para usar outro, apague as Opções ou crie outra etapa." |
| Regra aponta para pergunta apagada | o bloco não aparece | erro de publicação `block-rule-invalid` |
| Todos os botões escondidos por regra | botão automático | aviso no bloco |
| Imagem da primeira etapa não carrega | preload some em até 1,2 s | nada |
| Contador vencido com a página aberta | `expiredText` no lugar do título | `offer-timer-expired` ao publicar |
| Envio do formulário falha | mensagem de erro, botão liberado, dados mantidos | nada |
| Escopo com id de etapa removida | elemento segue o resto da regra | nada |
| Versão publicada que não passa no schema | página fora do ar, como hoje | evitado pela regra "ler antes de gravar" |

### Desempenho

- Opções, Botão e o topo ficam no pacote principal. O formulário continua em arquivo separado (`lazy`), como hoje.
- Vídeo continua no pacote principal, onde já está, e o `hls.js` continua sob demanda.
- Porcentagens, colunas e depoimentos são componentes pequenos, sem biblioteca nova.
- Limite por PR: o JavaScript da página publicada cresce no máximo 5 kB (gzip) e o LCP da primeira etapa não piora mais de 100 ms. São metas propostas nesta spec, medidas com a mesma página antes e depois.

## Segurança e privacidade

- Cor só em `#RRGGBB` e números com limite: nada do documento vira CSS livre.
- Textos passam por `interpolate` e `rich-text`, sem HTML.
- O botão não aceita URL livre, só avançar ou oferta cadastrada. O MCP continua sem ver nem mudar link de checkout.
- `externalImage` aceita só `https`.
- Consentimento do formulário e dos depoimentos continua validado como hoje. O dado do lead não vai ao GA4.
- A nota e o texto da barra de avisos são afirmações públicas. O Studio não confere se são verdadeiras: quem publica responde por elas.

## Critérios de aceite

### Compatibilidade
- [ ] Dado um documento existente de cada tipo de etapa, quando passa por `parseDocument` antes e depois da mudança, então o resultado é idêntico.
- [ ] Dado um documento sem campo novo, quando o player desenha cada etapa, então o HTML é igual ao de antes.
- [ ] Dada uma etapa Blocos antiga com ids de bloco repetidos, quando é lida, então continua válida.

### R1 — blocos interativos
- [ ] Dada uma etapa com `options` e `leadForm`, quando o documento é validado, então falha com "Só um bloco interativo por etapa".
- [ ] Dado um bloco interativo dentro de `columns`, quando é validado, então falha.
- [ ] Dada uma etapa com `options` de múltipla escolha e mínimo 2, quando há 1 marcada, então o botão está desativado. Quando há 2, avança.
- [ ] Dado um bloco `leadForm` com e-mail inválido, quando a pessoa toca no botão, então não avança e o erro aparece no campo.
- [ ] Dado um bloco `timer` vencido, quando a etapa abre, então aparece `expiredText` e o título do contador não aparece.
- [ ] Dada a última etapa com `timer`, quando a pessoa toca no botão, então registra `checkout_click` e abre a oferta do contador.

### R2 — conversão
- [ ] Dada uma etapa de cada um dos 8 tipos antigos com **todos** os campos preenchidos, quando é convertida, então cada valor aparece no resultado e a etapa é válida.
- [ ] Dada qualquer etapa, quando é convertida, então `id`, `name`, `hidden`, `background`, `section` e os ids das opções são os mesmos.
- [ ] Dada uma etapa Blocos, quando é convertida, então volta igual.
- [ ] Dada uma Pergunta respondida 10 vezes e depois convertida e publicada, quando chegam mais 5 respostas, então o relatório mostra 15 na mesma pergunta.
- [ ] Dado um texto `{{answer.<stepId>}}` e um card por resposta que usam a pergunta, quando ela é convertida, então os dois mostram o mesmo conteúdo.
- [ ] Dada uma Informação com título `**oi**`, quando é convertida, então `notes` avisa da formatação.

### R3 — topo
- [ ] Dado um quiz sem `settings.top`, quando é aberto, então o topo é igual ao de hoje.
- [ ] Dado `showProgress: false` e `progress` em `top`, quando qualquer etapa abre, então a barra não aparece.
- [ ] Dado o aviso com `except: [etapa 3]`, quando a pessoa vai da 2 à 4, então ele some só na 3. Quando uma etapa nova é criada, então ela mostra o aviso.
- [ ] Dadas 6 etapas com `section` "Objetivos" na 1 e "Rotina" na 4, quando a pessoa está na 5, então a barra tem 2 partes, a primeira cheia e a segunda em 2/3, e o topo mostra "Rotina".
- [ ] Dados dois avisos e "reduzir movimento" ligado, quando a página abre, então os dois aparecem juntos e nada alterna.

### R4 e R7 — estilo e regras
- [ ] Dado `blockStyles.button.background` verde e um botão com fundo azul, quando a página abre, então esse botão é azul e os outros são verdes.
- [ ] Dado um bloco com cor `"tema"` e um tipo com cor vermelha, quando a página abre, então o bloco usa a cor do tema.
- [ ] Dado um tipo com tamanho 20 e um bloco com preset "legenda", quando a página abre, então o bloco tem 13 px.
- [ ] Dada a ação "Usar em todos os botões", quando é confirmada, então o estilo fica em `theme.blockStyles.button` e nenhum botão tem estilo próprio, exceto posição livre.
- [ ] Dado um bloco com regra para "Olhos", quando a pessoa respondeu outra opção ou não respondeu, então ele não está na página.
- [ ] Dado `delaySec: 5`, quando a etapa abre, então o bloco aparece aos 5 s. Quando a pessoa avança e volta, então ele já está lá.
- [ ] Dada uma etapa cujo único botão tem regra que não bateu, quando ela abre, então o botão automático aparece.

### R5 — porcentagens
- [ ] Dado um item de 84%, quando a animação está em 50, então o número mostra 50%, o anel está em 50% e a cor é `mid`. No fim, mostra 84%, `high` e ✓.
- [ ] Dado `lockButton`, quando a animação não terminou, então o botão está desativado. No fim, libera.
- [ ] Dado "reduzir movimento", quando a etapa abre, então o valor final aparece direto e o botão está livre.

### R6 — preload
- [ ] Dado o preload ligado, quando o servidor responde, então o HTML da primeira etapa está na mesma resposta.
- [ ] Dada uma imagem que nunca termina de carregar, ou JavaScript desligado, quando passam 1,2 s, então a camada sumiu.
- [ ] Dada a mesma página com e sem preload, quando o LCP é medido 5 vezes em cada, então a mediana não piora mais de 100 ms.
- [ ] Dado o preload desligado ou ausente, quando a página abre, então não há camada nem script no HTML.

### R8 — espaço, divisor, colunas e selo
- [ ] Dadas duas colunas na proporção 1:2, quando a página abre em 360 px, então ficam lado a lado, sem rolagem horizontal.
- [ ] Dado um selo em `bottom-right` e um botão preso embaixo, quando a página rola, então o selo fica visível e não cobre o botão.

### Dados, MCP e publicação
- [ ] Dado um `answer` de etapa com bloco `options`, quando chega ao servidor, então é gravado. Com opção que não existe, então é recusado com 400.
- [ ] Dados `lead` e `vsl_progress` de blocos `leadForm` e `video`, quando chegam ao servidor, então são gravados.
- [ ] Dada uma Pergunta convertida, quando a etapa é vista, então o GA4 recebe `step_type: "question"`.
- [ ] Dado um quiz com `top` e `preload`, quando `editar_navegacao` manda só `showProgress`, `allowBack` e `mode`, então `top` e `preload` continuam.
- [ ] Dada a última etapa com `options` e sem checkout, quando se publica, então falha com `invalid-final-step`.
- [ ] Dado um depoimento sem consentimento dentro de uma coluna, quando se publica, então falha com `social-proof-consent`.
- [ ] Dada uma regra que aponta para uma pergunta posterior, quando se publica, então falha com `block-rule-invalid`.
- [ ] Dada uma etapa com Opções, quando é duplicada, então blocos e opções têm ids novos.

## Testes

- **Unitários (vitest):** schema, `convertToBlocks` (um caso por tipo, com todos os campos), `resolveStyle`, regras, escopo, partes da barra, cor das porcentagens, `interactiveOf`, `titleOf`, `offersOf`, publicação, CSV, GA4.
- **Documentos de referência:** um por tipo de etapa, com a saída do parse e o HTML gravados **antes** da tarefa 2. Todo PR compara com eles.
- **Integração:** `track-service` com blocos e MCP com `top` presente.
- **Antes de cada merge que muda o schema:** ler todas as versões publicadas com o schema novo, só leitura, e conferir que nenhuma falha.
- **À mão, no navegador (360 px e desktop):** animação das porcentagens, aviso preso ao rolar, preload em rede lenta, foco e leitor de tela ao trocar de etapa, "reduzir movimento".

## Ordem dos PRs

A ordem de `tarefas.md` precisa de uma troca: **a tarefa 3 (Botão e estilo comum) vem antes da 2 (Opções e conversão)**. Converter uma Pergunta de múltipla escolha ou de data gera um bloco Botão, e o `badge` dela gera um Selo. Com isso:

- A tarefa 3 inclui também o Selo em `flow`. Os cantos ficam na 8.
- A tarefa 2 passa a depender de 1 e 3, e inclui `track-service.ts`.
- A tarefa 4 inclui a correção do `editar_navegacao`.
- A tarefa 7 inclui `externalImage` e a conversão de Informação, que não estava em nenhuma tarefa.

## Decisões

| Decisão | Alternativas descartadas | Motivo |
| --- | --- | --- |
| No máximo um interativo por etapa **(pendente P1)** | vários, com evento por bloco | Funil, Respostas e GA4 contam por `stepId`. Vários mudariam o formato dos dados |
| Bloco reaproveita os `*Core` **(pendente P2)** | duplicar o schema no bloco | uma fonte só: limite e validação não divergem |
| Converter mantém o `stepId` **(pendente P4)** | id novo com tabela de ligação | o histórico soma sem migration |
| Texto do botão só no bloco Botão, e `interactiveOf` preenche o `core` | manter `ctaLabel` também no interativo | duas cópias do mesmo texto sairiam de sincronia |
| `ctaLabel` da etapa opcional, com botão automático | obrigar por `refine`, como na proposta | o rascunho travaria o autosave, e "Continuar" sempre resolve |
| Título do contador dentro do bloco | bloco Título separado | ele precisa sumir quando o prazo acaba |
| Topo em `settings.top` | em cada etapa, ou na raiz do documento | por etapa, seriam 55 cópias. Na raiz, propostas e histórico precisariam de um tipo novo de item |
| `showProgress` e `allowBack` continuam como chave geral | substituir pelo `top` | quizzes, templates e o MCP já usam os dois |
| Escopo `except` por padrão | lista de etapas em que aparece | etapa nova nasce com o topo |
| `section` vale até a próxima | repetir o nome em cada etapa | num quiz de 55 etapas, marca-se uma vez por seção |
| Estilo por tipo em `theme.blockStyles` | copiar o estilo para cada bloco | mudar o tema atualiza quem não foi personalizado |
| Ampliar `style` | criar um campo novo ao lado | `TextStyle` já é subconjunto, e o que existe segue válido |
| Interativo sem regra por resposta | permitir | parte das pessoas não veria a pergunta, e a taxa perderia a base |
| Um bloco Selo, no fluxo ou no canto | dois blocos | é o mesmo conteúdo, só muda o lugar |
| Preload como camada com teto de 1,2 s | esperar a hidratação ou um tempo mínimo | segurar a página contraria o R6 |
| Preload recebe o toque enquanto visível | deixar o toque passar | a pessoa responderia sem ver, e a resposta seria lixo |
| `requestAnimationFrame` nas porcentagens | `@property` e contador CSS, como no desenho | número real no texto, e a cor segue o valor |
| Vídeo no pacote principal | `lazy`, como na proposta | a etapa VSL já o carrega ali. Separar mudaria páginas publicadas |
| `step_type` do GA4 com o tipo equivalente | enviar `"blocks"` | mantém os relatórios que já existem |
| Importação converte no fim | reescrever as regras para gerar blocos | um ponto só de mudança |

## Perguntas abertas

Todas do Marcelo, ainda sem resposta. A spec só vai para `aprovado` depois delas.

- [ ] **P1.** Um interativo por etapa? A spec assume que sim. Se não, mudam o schema, os eventos e os dados. — Marcelo
- [ ] **P2.** Extrair os `*Core` ou duplicar? A spec assume extrair, e a tarefa 1 já segue assim. — Marcelo
- [ ] **P3.** Quem faz o player? A proposta não recomenda ninguém, só diz que os dados ficam com o Vitral. A spec não depende da resposta, mas as tarefas 2 a 8 precisam dela. — Marcelo
- [ ] **P4.** Algum problema em manter o `stepId` com versões e A/B? A spec assume que não. — Marcelo
