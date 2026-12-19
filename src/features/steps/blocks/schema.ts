import { z } from "zod";
import { Hex, HttpsUrl, Id, ImageMedia, Media, RichText, StepBase, Text, VideoMedia, VoiceNote } from "../shared/primitives";
import { leadFormCoreShape } from "../lead-form/schema";
import { loadingCoreShape } from "../loading/schema";
import { offerTimerCoreShape } from "../offer-timer/schema";
import { dateLayoutRule, questionCoreShape } from "../question/schema";
import { resultCoreShape } from "../result/schema";
import { socialProofCoreShape } from "../social-proof/schema";
import { toastRule, vslCoreShape } from "../vsl/schema";
import { BlockRules, CommonFields, CommonInteractiveFields, MediaFields, StyleFields } from "./style";

// Opções em bloco: os campos da Pergunta, sem título, subtítulo e mídia (que viram blocos) e sem o texto
// do botão, que mora no bloco Botão.
const optionsSelection = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("single"), autoAdvance: z.boolean().default(true) }),
  z.object({ mode: z.literal("multi"), min: z.number().int().min(1).default(1), max: z.number().int().min(1).optional() }),
]);
export const optionsBlockShape = { ...questionCoreShape, selection: optionsSelection };
// Os outros interativos: o Core de cada etapa sem o texto do botão.
const leadFormBlockShape = { fields: leadFormCoreShape.fields, consent: leadFormCoreShape.consent };
const timerBlockShape = { offerId: offerTimerCoreShape.offerId, expiredText: offerTimerCoreShape.expiredText };
const resultBlockShape = { variants: resultCoreShape.variants, fallback: resultCoreShape.fallback, voiceNote: resultCoreShape.voiceNote };
// Rascunho aceita a lista vazia (o bloco nasce sem foto e não aparece); a publicação exige o consentimento de cada foto.
const testimonialsShape = { layout: socialProofCoreShape.layout, items: z.array(socialProofCoreShape.items.element).max(10) };

// Tipos de bloco interativos: no máximo um por etapa.
export const INTERACTIVE_BLOCK_TYPES = ["options", "leadForm", "loading", "video", "timer", "result"] as const;
export type InteractiveBlockType = (typeof INTERACTIVE_BLOCK_TYPES)[number];

// Ícones dos cards (desenhados no runtime com lucide). Lista curta para o editor ficar simples.
export const BLOCK_ICONS = ["sparkles", "heart", "sun", "droplet", "leaf", "smile", "check", "star", "clock", "shield"] as const;
export const BlockIcon = z.enum(BLOCK_ICONS);
export type BlockIcon = z.infer<typeof BlockIcon>;

const CardContent = z.object({ title: Text.min(1), body: RichText.optional() });

// Blocos que também entram em Colunas: só conteúdo, sem interativo, botão, selo ou outra coluna.
const TitleBlock = z.object({ id: Id, type: z.literal("title"), text: Text.min(1), ...StyleFields });
const TextBlock = z.object({ id: Id, type: z.literal("text"), body: RichText.min(1), ...StyleFields });
const CardBlock = z.object({ id: Id, type: z.literal("card"), icon: BlockIcon.default("sparkles"), ...CardContent.shape, ...CommonFields });
const QuoteBlock = z.object({ id: Id, type: z.literal("quote"), text: Text.min(1), author: Text.optional(), ...CommonFields });
const TimelineBlock = z.object({ id: Id, type: z.literal("timeline"), items: z.array(Text.min(1)).min(1).max(8), ...CommonFields });
const MediaBlock = z.object({
  id: Id,
  type: z.literal("media"),
  media: Media.optional(),
  // Imagem só com URL (R2), usada quando `media` está vazio. Vem da etapa Informação convertida.
  externalImage: z.object({ url: HttpsUrl, alt: Text.max(200).optional() }).optional(),
  caption: Text.optional(),
  ...MediaFields,
});
// Depoimentos: fotos com legenda, em carrossel ou uma embaixo da outra. Publicar exige o consentimento de cada foto.
const TestimonialsBlock = z.object({ id: Id, type: z.literal("testimonials"), ...testimonialsShape, ...CommonFields });
// Porcentagens animadas: o número sobe junto com o desenho, do vermelho ao amarelo e ao verde.
const PercentagesBlock = z.object({
  id: Id,
  type: z.literal("percentages"),
  format: z.enum(["cards", "bars", "ring"]),
  items: z.array(z.object({ id: Id, label: Text.min(1), value: z.number().int().min(0).max(100) })).min(1).max(6),
  caption: Text.optional(), // embaixo do número, ex.: "compatível"
  durationMs: z.number().int().min(500).max(8000).default(3000),
  start: z.enum(["stagger", "together"]).default("stagger"),
  showCheck: z.boolean().default(true),
  lockButton: z.boolean().default(false),
  colors: z.object({ low: Hex, mid: Hex, high: Hex }).default({ low: "#E5484D", mid: "#F2B705", high: "#2F9E5B" }),
  ...CommonFields,
});
// Espaço em branco, em pixels. Só aceita regra (sem estilo).
const SpacerBlock = z.object({ id: Id, type: z.literal("spacer"), height: z.number().int().min(4).max(200).default(24), rules: BlockRules.optional() });
// Linha divisória. A cor da linha é style.color.
const DividerBlock = z.object({
  id: Id,
  type: z.literal("divider"),
  line: z.enum(["solid", "dashed", "dotted"]).default("solid"),
  thickness: z.number().int().min(1).max(8).default(1),
  ...CommonFields,
});

export const ColumnBlock = z.discriminatedUnion("type", [TitleBlock, TextBlock, CardBlock, MediaBlock, QuoteBlock, TimelineBlock, TestimonialsBlock, PercentagesBlock, SpacerBlock, DividerBlock]);
export type ColumnBlock = z.infer<typeof ColumnBlock>;
export const COLUMN_BLOCK_TYPES = ColumnBlock.options.map((o) => o.shape.type.value) as ColumnBlock["type"][];

export const BADGE_PLACEMENTS = ["flow", "top-left", "top-right", "bottom-left", "bottom-right"] as const;

export const Block = z.discriminatedUnion("type", [
  TitleBlock,
  TextBlock,
  CardBlock,
  // Muda conforme a resposta de uma pergunta: a primeira opção escolhida que tiver conteúdo vence; senão, o padrão.
  z.object({
    id: Id,
    type: z.literal("answerCard"),
    icon: BlockIcon.default("sparkles"),
    questionId: Id.optional(), // rascunho pode nascer sem pergunta escolhida
    byOption: z.array(CardContent.extend({ optionId: Id })).max(12).default([]),
    fallback: CardContent,
    ...CommonFields,
  }),
  QuoteBlock,
  TimelineBlock,
  MediaBlock,
  // Áudio estilo WhatsApp: o mesmo das etapas Informação e Resultado. Sem áudio, a página não mostra nada.
  z.object({ id: Id, type: z.literal("voiceNote"), voiceNote: VoiceNote, ...CommonFields }),
  // Botão: avança (respeitando o interativo da etapa) ou abre o checkout de uma oferta cadastrada. Nunca URL livre.
  z.object({
    id: Id,
    type: z.literal("button"),
    label: Text.min(1).optional(), // sem texto: "Continuar" no idioma do quiz
    action: z.discriminatedUnion("type", [z.object({ type: z.literal("advance") }), z.object({ type: z.literal("checkout"), offerId: Id })]),
    ...CommonFields,
  }),
  // Interativo: as opções da Pergunta. A resposta é da etapa (stepId), como hoje.
  z.object({ id: Id, type: z.literal("options"), ...optionsBlockShape, ...CommonInteractiveFields }),
  // Formulário de lead: o botão envia. O lead continua validado no servidor, com o mesmo aceite.
  z.object({ id: Id, type: z.literal("leadForm"), ...leadFormBlockShape, ...CommonInteractiveFields }),
  // Carregamento: mensagens com tempo; avança sozinho, sem botão.
  z.object({ id: Id, type: z.literal("loading"), ...loadingCoreShape, ...CommonInteractiveFields }),
  // Contador da oferta. O título fica no bloco: some quando o prazo acaba e dá lugar a expiredText.
  z.object({ id: Id, type: z.literal("timer"), ...timerBlockShape, title: Text.optional(), ...CommonInteractiveFields }),
  // Vídeo: o player do VSL, com o botão de compra (cta) que aparece no tempo certo. O tempo assistido é da etapa.
  z.object({ id: Id, type: z.literal("video"), ...vslCoreShape, video: VideoMedia.optional(), ...CommonInteractiveFields }),
  // Resultado: mídia, título, áudio e texto da variante que casar com as respostas.
  z.object({ id: Id, type: z.literal("result"), ...resultBlockShape, ...CommonInteractiveFields }),
  TestimonialsBlock,
  PercentagesBlock,
  SpacerBlock,
  DividerBlock,
  // Colunas lado a lado, também no celular. A proporção só vale com 2 colunas.
  z.object({
    id: Id,
    type: z.literal("columns"),
    columns: z.array(z.array(ColumnBlock).max(6)).min(2).max(3),
    ratio: z.enum(["1:1", "1:2", "2:1"]).default("1:1"),
    gap: z.number().int().min(0).max(48).default(12),
    ...CommonFields,
  }),
  // Selo. Em "flow" é a pílula acima do título que a Pergunta já tem; nos cantos fica preso à tela, por cima do
  // conteúdo e sem receber toque. Sem texto e sem imagem, não aparece.
  z.object({
    id: Id,
    type: z.literal("badge"),
    text: Text.min(1).optional(),
    image: ImageMedia.optional(),
    placement: z.enum(BADGE_PLACEMENTS).default("flow"),
    ...CommonFields,
  }),
]);
export type Block = z.infer<typeof Block>;
export type BlockType = Block["type"];
export const BLOCK_TYPES = Block.options.map((o) => o.shape.type.value) as BlockType[];
export const BlockTypeEnum = z.enum(BLOCK_TYPES as [BlockType, ...BlockType[]]);

// Etapa montada com blocos livres (arrastar e soltar no Studio), ex.: resultado com cards por resposta.
export const BlocksStep = StepBase.extend({
  type: z.literal("blocks"),
  blocks: z.array(Block).max(30),
  verticalAlign: z.enum(["top", "center", "bottom"]).optional(), // sem valor: topo, como hoje
  gap: z.number().int().min(0).max(64).optional(), // espaço entre blocos, px; sem valor: 16, como hoje
  // Texto do botão automático. Sem ele e sem bloco Botão, o automático diz "Continuar".
  ctaLabel: Text.min(1).optional(),
}).superRefine((step, ctx) => {
  // O limite de 30 conta também os blocos dentro de colunas. Só vale para etapa que tem colunas.
  const columns = step.blocks.filter((b) => b.type === "columns");
  if (columns.length) {
    const total = step.blocks.length + columns.reduce((n, b) => n + (b.type === "columns" ? b.columns.flat().length : 0), 0);
    if (total > 30) ctx.addIssue({ code: "custom", message: "No máximo 30 blocos por etapa, contando os de dentro das colunas", path: ["blocks"] });
  }
  // Só conta tipos novos: nenhum documento de antes tem interativo em bloco.
  const interactive = step.blocks.filter((b) => (INTERACTIVE_BLOCK_TYPES as readonly string[]).includes(b.type));
  if (interactive.length > 1) ctx.addIssue({ code: "custom", message: "Só um bloco interativo por etapa", path: ["blocks"] });
  step.blocks.forEach((b, i) => {
    if (b.type === "options" && !dateLayoutRule.check(b)) ctx.addIssue({ code: "custom", message: dateLayoutRule.params.message, path: ["blocks", i, "date"] });
    if (b.type === "video" && !toastRule.check(b)) ctx.addIssue({ code: "custom", message: toastRule.params.message, path: ["blocks", i, ...toastRule.params.path] });
  });
});
export type BlocksStep = z.infer<typeof BlocksStep>;
