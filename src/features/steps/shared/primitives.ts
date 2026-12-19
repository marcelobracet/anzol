import { customAlphabet } from "nanoid";
import { z } from "zod";

export const Id = z.string().regex(/^[a-zA-Z0-9_-]{4,32}$/, "Id inválido");
export const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor deve ser #RRGGBB");
// Aceita interpolação: {{lead.firstName}}, {{answer.<stepId>}}
export const Text = z.string().max(500);
// Markdown restrito (negrito, itálico, destaque, quebra), renderizado no servidor.
export const RichText = z.string().max(5000);
export const HttpsUrl = z.url({ protocol: /^https$/, error: "URL deve começar com https://" });

export const newId = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 10);

export const ImageMedia = z.object({
  kind: z.literal("image"),
  publicId: z.string().min(1), // Cloudinary
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  alt: z.string().max(200).default(""),
  // Como aparece na tela (ajustado no Studio): % da largura e recorte.
  displayWidth: z.number().int().min(20).max(100).optional(),
  shape: z.enum(["original", "circle"]).optional(),
});

// GIF enviado ao Cloudinary e entregue como mp4/webm.
export const AnimatedMedia = ImageMedia.extend({ kind: z.literal("animated") });

// Bunny Stream (HLS). Documentos antigos não têm provider: viram "bunny".
export const BunnyVideo = z.object({
  kind: z.literal("video"),
  provider: z.literal("bunny").default("bunny"),
  libraryId: z.string().min(1),
  videoId: z.string().min(1),
  poster: ImageMedia.optional(),
});

// Arquivo (mp4/webm) servido por URL pública, ex.: bucket do Cloudflare R2.
export const FileVideo = z.object({
  kind: z.literal("video"),
  provider: z.literal("r2"),
  url: HttpsUrl,
  poster: ImageMedia.optional(),
});

export const VideoMedia = z.union([FileVideo, BunnyVideo]);
export type VideoMedia = z.infer<typeof VideoMedia>;

export const Media = z.union([ImageMedia, AnimatedMedia, FileVideo, BunnyVideo]);

// Áudio no R2 (URL pública do bucket). A duração é lida no navegador antes do envio.
export const AudioMedia = z.object({
  kind: z.literal("audio"),
  url: HttpsUrl,
  durationSec: z.number().positive().max(600),
});
export type AudioMedia = z.infer<typeof AudioMedia>;

// Áudio no estilo do WhatsApp, embutido em steps (info, resultado).
// Ambiente: "room" é um ruído de sala gerado no navegador; "file" toca um áudio de fundo em loop (ex.: pessoas conversando).
export const VoiceNote = z.object({
  // Rascunho pode nascer sem áudio; a página só mostra o balão quando houver.
  audio: AudioMedia.optional(),
  senderName: Text.min(1).max(60),
  senderColor: Hex.default("#1f9d55"),
  avatarUrl: HttpsUrl.optional(), // foto redonda, no R2
  ambience: z
    .object({
      kind: z.enum(["none", "room", "file"]).default("none"),
      volume: z.number().int().min(0).max(100).default(20),
      file: AudioMedia.optional(),
    })
    .default({ kind: "none", volume: 20 }),
});
export type VoiceNote = z.infer<typeof VoiceNote>;

// Fundo próprio de uma etapa: cor e/ou imagem, só nesta tela (o resto do quiz segue o tema).
export const StepBackground = z.object({
  color: Hex.optional(),
  image: ImageMedia.optional(),
  imageOverlay: z.number().int().min(0).max(90).default(30), // % da cor de fundo sobre a imagem (legibilidade)
});
export type StepBackground = z.infer<typeof StepBackground>;

// Marca de revisão do Studio: quem monta o quiz diz se a etapa está pronta ou precisa de atenção.
// Só o Studio lê; a página publicada ignora.
export const STEP_REVIEW_STATES = ["ok", "attention"] as const;
export const StepReview = z.object({
  state: z.enum(STEP_REVIEW_STATES),
  note: z.string().trim().min(1).max(200).optional(), // o que falta, ex.: "trocar a foto"
});
export type StepReview = z.infer<typeof StepReview>;

export const StepBase = z.object({
  id: Id,
  name: z.string().min(1).max(80), // rótulo interno no Studio e no funil
  hidden: z.boolean().default(false),
  background: StepBackground.optional(),
  review: StepReview.optional(),
  // Nome da seção: vale desta etapa até a próxima com outro nome (topo e barra em partes).
  section: z.string().trim().min(1).max(40).optional(),
});
