import { z } from "zod";
import { CTA_ANIMATIONS } from "./cta-style";
import { LiveViewers } from "./live-viewers";
import { Hex, Id, ImageMedia, StepBase, Text, VideoMedia } from "../shared/primitives";

export const BANNER_ICONS = ["none", "compass", "clock", "alert", "flame", "play", "gift", "star", "heart", "bell"] as const;
export const BANNER_ANIMATIONS = ["none", "pulse", "bounce", "shake", "spin", "blink"] as const;

// Visual da faixa do topo. Sem cores, usa o destaque do tema com texto de contraste automático.
export const BannerStyle = z.object({
  background: Hex.optional(),
  text: Hex.optional(),
  icon: z.enum(BANNER_ICONS).default("none"),
  iconImage: ImageMedia.optional(), // imagem própria no lugar do ícone
  animation: z.enum(BANNER_ANIMATIONS).default("pulse"),
});
export type BannerStyle = z.infer<typeof BannerStyle>;

// Tela sobre o vídeo antes do play com retomada e quando o visitante pausa.
export const PauseScreen = z.object({
  overlay: Hex.optional(), // padrão: preto
  opacity: z.number().int().min(0).max(100).default(55),
  text: Hex.optional(), // padrão: contraste automático
  blur: z.boolean().default(false),
  title: Text.optional(), // padrão: texto do idioma
  continueLabel: Text.optional(),
  restartLabel: Text.optional(),
});
export type PauseScreen = z.infer<typeof PauseScreen>;

export const UNMUTE_SIZES = ["md", "lg", "xl"] as const;
export const UNMUTE_ANIMATIONS = ["none", "pulse", "bounce", "shake", "blink"] as const;
export const UNMUTE_VARIANTS = ["youtube", "pill"] as const;

// Botão sobre o vídeo mudo em autoplay. É o que transforma visita em play com som (métrica de retenção).
export const UnmuteButton = z.object({
  // youtube: botão de play grande (vermelho por padrão) com o texto embaixo. pill: botão com o texto dentro.
  variant: z.enum(UNMUTE_VARIANTS).default("youtube"),
  label: Text.optional(), // padrão: texto do idioma
  size: z.enum(UNMUTE_SIZES).default("lg"),
  animation: z.enum(UNMUTE_ANIMATIONS).default("pulse"),
  background: Hex.optional(), // padrão: vermelho no youtube, cor primária no pill
  text: Hex.optional(), // padrão: contraste automático
  overlayOpacity: z.number().int().min(0).max(100).default(30), // véu preto sobre o vídeo mudo
});
export type UnmuteButton = z.infer<typeof UnmuteButton>;

export const vslCoreShape = {
  banner: Text.optional(), // faixa no topo da página
  bannerStyle: BannerStyle.default({ icon: "none", animation: "pulse" }),
  pauseScreen: PauseScreen.default({ opacity: 55, blur: false }),
  unmuteButton: UnmuteButton.default({ variant: "youtube", size: "lg", animation: "pulse", overlayOpacity: 30 }),
  aspect: z.enum(["16:9", "9:16"]).default("16:9"),
  accentColor: Hex.optional(), // padrão: theme.colors.accent
  pageBackground: Hex.optional(), // fundo próprio da página do vídeo (ex.: escuro); texto em contraste automático
  // Progresso exibido = 1 - (1 - x)^k, x = tempo assistido / duração.
  progressBar: z
    .object({ enabled: z.boolean().default(true), k: z.number().min(1).max(10).default(3) })
    .default({ enabled: true, k: 3 }),
  cta: z.object({
    label: Text.min(1),
    showAt: z.number().int().min(0),
    offerId: Id,
    sticky: z.boolean().default(true), // preso ao rodapé da tela, sempre à vista (e não só abaixo do vídeo)
    animation: z.enum(CTA_ANIMATIONS).default("pulse"),
  }),
  // Alimentado só pela tabela purchases; sem compras, não renderiza.
  toast: z
    .object({
      enabled: z.boolean().default(true),
      leadSeconds: z.number().int().min(0).default(30),
      windowHours: z.number().int().min(1).max(168).default(48),
    })
    .default({ enabled: true, leadSeconds: 30, windowHours: 48 }),
  liveViewers: LiveViewers.default({ enabled: false, base: 120, spread: 15 }), // "N assistindo agora"
};

export const toastRule = {
  check: (s: { toast: { enabled: boolean; leadSeconds: number }; cta: { showAt: number } }) =>
    !s.toast.enabled || s.toast.leadSeconds <= s.cta.showAt,
  params: { message: "toast.leadSeconds não pode ser maior que cta.showAt", path: ["toast", "leadSeconds"] },
};

export const VslCore = z.object(vslCoreShape).refine(toastRule.check, toastRule.params);
export type VslCore = z.infer<typeof VslCore>;

export const VslStep = StepBase.extend({
  type: z.literal("vsl"),
  headline: Text.optional(),
  subheadline: Text.optional(),
  video: VideoMedia.optional(), // sem vídeo, mostra um espaço reservado
  ...vslCoreShape,
}).refine(toastRule.check, toastRule.params);
export type VslStep = z.infer<typeof VslStep>;
