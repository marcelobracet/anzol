# Blocos interativos: tudo vira bloco

Proposta técnica para o Marcelo revisar antes de qualquer código. Ela parte da sugestão dele de poder transformar qualquer etapa em Blocos. Mexe em `steps/blocks/schema.ts`, no player e no `quiz/document/schema.ts`, que são áreas dele. Nada aqui foi implementado.

## Ideia

Cada tipo de etapa vira um tipo de bloco. Uma etapa `blocks` pode ter **no máximo um bloco interativo**, com quantos blocos de conteúdo quiser em volta (título, texto, card, mídia...).

Hoje os blocos só mostram conteúdo. Os novos blocos interativos recebem algo da pessoa: uma resposta, um e-mail, o tempo de um carregamento, o play de um vídeo.

## Por que só um interativo por etapa

- **Dados.** Funil, Respostas, A/B e GA4 contam tudo por `stepId`: `step_view`, `answer` com `optionIds`, `lead` e `vsl_progress`. Com um interativo por etapa, o evento de uma etapa de Blocos com Opções sai igual ao de uma Pergunta hoje. Os gráficos e o CSV não mudam de formato.
- **Navegação.** O interativo decide quando avançar: opção escolhida, formulário enviado, carregamento terminado ou CTA do vídeo. Sem interativo, aparece o botão `ctaLabel`, como hoje.
- **Validação.** As regras que hoje olham o tipo da etapa passam a olhar o interativo dela. Exemplos: `answerCard` precisa apontar para uma pergunta, e o modo só VSL precisa de um VSL visível.

## Schema proposto

Os blocos de conteúdo continuam como estão. Os interativos reaproveitam o schema da etapa equivalente, tirando os campos de `StepBase` (`id` da etapa, `name`, `hidden`) e o que já vira bloco de conteúdo (título, subtítulo, mídia).

```ts
// steps/blocks/schema.ts (rascunho)
const Interactive = [
  z.object({ id: Id, type: z.literal("options"),   ...QuestionCore.shape }),   // options, selection, optionStyle, layout, prompt, footnote
  z.object({ id: Id, type: z.literal("leadForm"),  ...LeadFormCore.shape }),   // fields, consent
  z.object({ id: Id, type: z.literal("loading"),   ...LoadingCore.shape }),    // messages, duração
  z.object({ id: Id, type: z.literal("video"),     ...VslCore.shape }),        // vídeo, banner, pauseScreen, unmuteButton, cta
  z.object({ id: Id, type: z.literal("timer"),     ...OfferTimerCore.shape }), // offerId, expiredText
  z.object({ id: Id, type: z.literal("result"),    ...ResultCore.shape }),     // variants, fallback
] as const;

const Content = [
  /* title, text, card, answerCard, quote, timeline, media (os de hoje) */
  z.object({ id: Id, type: z.literal("testimonials"), ...SocialProofCore.shape }), // items com consentimento
  z.object({ id: Id, type: z.literal("voiceNote"), voiceNote: VoiceNote }),
];

export const BlocksStep = StepBase.extend({
  type: z.literal("blocks"),
  blocks: z.array(Block).max(30),
  ctaLabel: Text.min(1).optional(), // obrigatório só quando não há interativo que avance sozinho
}).superRefine(atMostOneInteractive);
```

- Os `*Core` são extraídos dos schemas atuais das etapas. Assim, a etapa antiga e o bloco usam a mesma fonte, e os tipos antigos continuam válidos.
- `ctaLabel` passa a ser opcional. Isso precisa de um refine que o exija quando não houver interativo, ou quando o interativo for `result`, que hoje tem CTA próprio.
- Os ids de opção (`options[].id`) continuam únicos no documento inteiro, como hoje.

## Pontos do código que olham o tipo da etapa

Hoje vários lugares perguntam `step.type === "question"`. A proposta é um helper único, `interactiveOf(step)`, que devolve o "núcleo" da pergunta, do vídeo etc., venha ele de uma etapa antiga ou de um bloco:

| Onde | O que muda |
|---|---|
| `runtime/engine.ts` (`chosenOptions`, `canAdvance`, `select`) | usa `interactiveOf(step)` para pontos, tags e se pode avançar |
| `runtime/engine.ts` (modo só VSL) | procura um VSL em etapa ou bloco |
| `quiz/document/schema.ts` (refs de oferta e pergunta) | olha também os blocos |
| `quiz/document/publish-rules.ts` | consentimento, prazo da oferta e modo VSL valem para blocos |
| `dashboard/csv.ts`, `dashboard/responses.ts` | colunas de pergunta vêm de etapas com opções, de qualquer tipo |
| `tracking/ga4-events.ts` | sem mudança: o evento continua `answer` com `stepId` e `optionIds` |
| `runtime/page-style.ts` | o fundo próprio do VSL vale também para o bloco de vídeo |

O lado de dados (Funil, Respostas, CSV, GA4) fica comigo (Vitral), com testes.

## Player

- `BlocksView` renderiza os blocos em ordem. O bloco interativo usa o mesmo componente interno da etapa equivalente: as views atuais são quebradas em "cabeçalho" e "miolo", e o miolo vira o bloco.
- Os interativos pesados (formulário, vídeo) carregam sob demanda com `lazy`, como o `LeadFormView` já faz, para não pesar a primeira tela.
- A regra de avanço vem do interativo. A etapa sem interativo mostra o botão.

## Editor

- **"Converter em Blocos"** entra no menu da etapa e é uma função pura em `document-ops.ts`, com testes. Ela não perde nada, porque cada campo antigo tem lugar num bloco:
  - Pergunta vira título + texto (subtítulo) + mídia + Opções.
  - Informação vira título + texto + mídia + Nota de voz.
  - Os outros tipos seguem a mesma ideia.
- O canvas de Blocos não deixa entrar um segundo interativo, e o chip fica apagado com o motivo.
- O painel do bloco interativo reaproveita os formulários de hoje (`question-form`, `lead-form-form`...). O desenho passa antes pelo Claude Design.
- Depois disso, "Adicionar etapa" pode criar etapas de Blocos já com o interativo. Os tipos antigos continuam lendo e rodando, e só saem do menu quando ninguém mais usar.

## Migração

- Nenhum quiz muda sozinho, e as versões publicadas continuam iguais.
- Não há migração de banco: o documento é JSON e os tipos novos só somam.
- Uma etapa convertida mantém o mesmo `stepId`. Assim, o histórico de Funil e Respostas daquela etapa continua contando junto.

## Ordem dos PRs

1. Extrair os `*Core` dos schemas das etapas e criar `interactiveOf`. Não muda comportamento e é só refatoração, com testes.
2. Bloco **Opções** no schema e no player, com conversão de Pergunta, mais Funil, Respostas e CSV lendo o bloco. Valida a arquitetura no tipo mais usado.
3. Formulário, Carregamento e Contador.
4. Vídeo, Resultado, Depoimentos e Nota de voz.
5. Painel de edição do bloco interativo, depois do desenho aprovado.

## Perguntas para o Marcelo

1. Topa a regra de um interativo por etapa? A alternativa seria vários por etapa, com eventos por bloco, e aí Funil e Respostas mudariam de formato.
2. Prefere extrair os `*Core` (uma fonte só) ou duplicar o schema dentro do bloco e aposentar as etapas antigas depois?
3. Quem faz o player? Os dados (Funil, Respostas, CSV, GA4) ficam comigo.
4. Converter mantém o `stepId`. Você vê algum problema nisso com versões e A/B?
