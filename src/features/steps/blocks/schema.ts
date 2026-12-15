import { z } from "zod";
import { Id, Media, RichText, StepBase, Text, VoiceNote } from "../shared/primitives";
import { MediaFields, StyleFields } from "./style";

// Ícones dos cards (desenhados no runtime com lucide). Lista curta para o editor ficar simples.
export const BLOCK_ICONS = ["sparkles", "heart", "sun", "droplet", "leaf", "smile", "check", "star", "clock", "shield"] as const;
export const BlockIcon = z.enum(BLOCK_ICONS);
export type BlockIcon = z.infer<typeof BlockIcon>;

const CardContent = z.object({ title: Text.min(1), body: RichText.optional() });

export const Block = z.discriminatedUnion("type", [
  z.object({ id: Id, type: z.literal("title"), text: Text.min(1), ...StyleFields }),
  z.object({ id: Id, type: z.literal("text"), body: RichText.min(1), ...StyleFields }),
  z.object({ id: Id, type: z.literal("card"), icon: BlockIcon.default("sparkles"), ...CardContent.shape }),
  // Muda conforme a resposta de uma pergunta: a primeira opção escolhida que tiver conteúdo vence; senão, o padrão.
  z.object({
    id: Id,
    type: z.literal("answerCard"),
    icon: BlockIcon.default("sparkles"),
    questionId: Id.optional(), // rascunho pode nascer sem pergunta escolhida
    byOption: z.array(CardContent.extend({ optionId: Id })).max(12).default([]),
    fallback: CardContent,
  }),
  z.object({ id: Id, type: z.literal("quote"), text: Text.min(1), author: Text.optional() }),
  z.object({ id: Id, type: z.literal("timeline"), items: z.array(Text.min(1)).min(1).max(8) }),
  z.object({ id: Id, type: z.literal("media"), media: Media.optional(), caption: Text.optional(), ...MediaFields }),
  // Áudio estilo WhatsApp: o mesmo das etapas Informação e Resultado. Sem áudio, a página não mostra nada.
  z.object({ id: Id, type: z.literal("voiceNote"), voiceNote: VoiceNote }),
]);
export type Block = z.infer<typeof Block>;
export type BlockType = Block["type"];

// Etapa montada com blocos livres (arrastar e soltar no Studio), ex.: resultado com cards por resposta.
export const BlocksStep = StepBase.extend({
  type: z.literal("blocks"),
  blocks: z.array(Block).max(30),
  ctaLabel: Text.min(1),
});
export type BlocksStep = z.infer<typeof BlocksStep>;
