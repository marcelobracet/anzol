import { z } from "zod";
import { Hex, HttpsUrl, Id, ImageMedia, Media, RichText, StepBase, Text, VideoMedia, VoiceNote } from "../shared/primitives";
import { leadFormCoreShape } from "../lead-form/schema";
import { loadingCoreShape } from "../loading/schema";
import { offerTimerCoreShape } from "../offer-timer/schema";
import { dateLayoutRule, questionCoreShape } from "../question/schema";
import { resultCoreShape } from "../result/schema";
import { socialProofCoreShape } from "../social-proof/schema";
import { toastRule, vslCoreShape } from "../vsl/schema";
import { CommonFields, CommonInteractiveFields, MediaFields, StyleFields } from "./style";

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

export const Block = z.discriminatedUnion("type", [
  z.object({ id: Id, type: z.literal("title"), text: Text.min(1), ...StyleFields }),
  z.object({ id: Id, type: z.literal("text"), body: RichText.min(1), ...StyleFields }),
  z.object({ id: Id, type: z.literal("card"), icon: BlockIcon.default("sparkles"), ...CardContent.shape, ...CommonFields }),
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
  z.object({ id: Id, type: z.literal("quote"), text: Text.min(1), author: Text.optional(), ...CommonFields }),
  z.object({ id: Id, type: z.literal("timeline"), items: z.array(Text.min(1)).min(1).max(8), ...CommonFields }),
  z.object({
    id: Id,
    type: z.literal("media"),
    media: Media.optional(),
    // Imagem só com URL (R2), usada quando `media` está vazio. Vem da etapa Informação convertida.
    externalImage: z.object({ url: HttpsUrl, alt: Text.max(200).optional() }).optional(),
    caption: Text.optional(),
    ...MediaFields,
  }),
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
  // Depoimentos: fotos com legenda, em carrossel ou uma embaixo da outra. Publicar exige o consentimento de cada foto.
  z.object({ id: Id, type: z.literal("testimonials"), ...testimonialsShape, ...CommonFields }),
  // Porcentagens animadas: o número sobe junto com o desenho, do vermelho ao amarelo e ao verde.
  z.object({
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
  }),
  // Selo: a pílula acima do título que a Pergunta já tem. Sem texto e sem imagem, não aparece.
  z.object({
    id: Id,
    type: z.literal("badge"),
    text: Text.min(1).optional(),
    image: ImageMedia.optional(),
    placement: z.enum(["flow"]).default("flow"),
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
  verticalAlign: z.enum(["top", "center"]).optional(), // sem valor: topo, como hoje
  // Texto do botão automático. Sem ele e sem bloco Botão, o automático diz "Continuar".
  ctaLabel: Text.min(1).optional(),
}).superRefine((step, ctx) => {
  // Só conta tipos novos: nenhum documento de antes tem interativo em bloco.
  const interactive = step.blocks.filter((b) => (INTERACTIVE_BLOCK_TYPES as readonly string[]).includes(b.type));
  if (interactive.length > 1) ctx.addIssue({ code: "custom", message: "Só um bloco interativo por etapa", path: ["blocks"] });
  step.blocks.forEach((b, i) => {
    if (b.type === "options" && !dateLayoutRule.check(b)) ctx.addIssue({ code: "custom", message: dateLayoutRule.params.message, path: ["blocks", i, "date"] });
    if (b.type === "video" && !toastRule.check(b)) ctx.addIssue({ code: "custom", message: toastRule.params.message, path: ["blocks", i, ...toastRule.params.path] });
  });
});
export type BlocksStep = z.infer<typeof BlocksStep>;
