import type { CSSProperties } from "react";
import { z } from "zod";
import { Hex, Id, Media, RichText } from "../shared/primitives";

// Tudo aqui é opcional: documentos antigos (sem estilo) continuam válidos e renderizam igual.

export const BLOCK_FONTS = ["tema", "inter", "manrope", "poppins", "dm-sans", "lora"] as const;
export const TEXT_PRESETS = ["titulo", "subtitulo", "corpo", "legenda"] as const;
export const TEXT_ALIGNS = ["left", "center", "right", "justify"] as const;
export const TEXT_WEIGHTS = [400, 500, 600, 700, 800] as const;
export const TEXT_SIZE = { min: 10, max: 72 } as const;

// "tema" = herda a cor do tema (sem cor própria).
export const StyleColor = z.union([Hex, z.literal("tema")]);

export const TextStyle = z.object({
  preset: z.enum(TEXT_PRESETS).optional(),
  size: z.number().int().min(TEXT_SIZE.min).max(TEXT_SIZE.max).optional(), // px
  weight: z.number().int().min(300).max(900).multipleOf(100).optional(),
  color: StyleColor.optional(),
  align: z.enum(TEXT_ALIGNS).optional(),
  lineHeight: z.number().min(1).max(2.4).optional(),
  font: z.enum(BLOCK_FONTS).optional(),
  spaceAbove: z.number().int().min(0).max(96).optional(), // px
  spaceBelow: z.number().int().min(0).max(96).optional(),
});
export type TextStyle = z.infer<typeof TextStyle>;
export type TextPreset = (typeof TEXT_PRESETS)[number];

// Variação por resposta: quem escolheu a opção vê esta versão. Vale a primeira que bater, na ordem da lista.
export const TextVariant = z.object({ stepId: Id, optionId: Id, text: RichText.min(1) });
export type TextVariant = z.infer<typeof TextVariant>;
export const MediaVariant = z.object({ stepId: Id, optionId: Id, media: Media });
export type MediaVariant = z.infer<typeof MediaVariant>;
export const MAX_VARIANTS = 12;

export const IMAGE_ASPECTS = ["original", "1:1", "4:5", "16:9"] as const;
export const IMAGE_ALIGNS = ["left", "center", "right"] as const;

export const ImageBorder = z.object({ width: z.number().int().min(1).max(8), color: StyleColor.default("tema") });
export const ImageCrop = z.object({
  x: z.number().min(0).max(100).default(50), // object-position, %
  y: z.number().min(0).max(100).default(50),
  zoom: z.number().min(1).max(3).default(1),
});

// "fluxo" segue a ordem dos blocos; "fixa" fica absoluta sobre a etapa (x/y = canto superior esquerdo, em % da área dos blocos).
export const ImagePosition = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("fluxo") }),
  z.object({
    mode: z.literal("fixa"),
    x: z.number().min(-50).max(150),
    y: z.number().min(-50).max(150),
    rotate: z.number().min(-180).max(180).default(0),
    z: z.number().int().min(0).max(50).default(1),
    sticky: z.boolean().default(false), // acompanha a rolagem
  }),
]);
export type ImagePosition = z.infer<typeof ImagePosition>;
export type FixedPosition = Extract<ImagePosition, { mode: "fixa" }>;

export const MediaStyle = {
  aspect: z.enum(IMAGE_ASPECTS).optional(),
  align: z.enum(IMAGE_ALIGNS).optional(),
  radius: z.number().int().min(0).max(64).optional(),
  border: ImageBorder.optional(),
  crop: ImageCrop.optional(),
  position: ImagePosition.optional(),
};

export const StyleFields = { style: TextStyle.optional(), variants: z.array(TextVariant).max(MAX_VARIANTS).optional() };
export const MediaFields = { ...MediaStyle, variants: z.array(MediaVariant).max(MAX_VARIANTS).optional() };

// Primeira variação cuja opção foi marcada na pergunta.
export function pickVariant<V extends { stepId: string; optionId: string }>(
  variants: readonly V[] | undefined,
  answers: Readonly<Record<string, readonly string[]>>,
): V | undefined {
  return variants?.find((v) => answers[v.stepId]?.includes(v.optionId));
}

// ---- texto ----

export const PRESET_STYLE: Record<TextPreset, { size: number; weight: number; lineHeight: number }> = {
  titulo: { size: 32, weight: 800, lineHeight: 1.15 },
  subtitulo: { size: 20, weight: 600, lineHeight: 1.3 },
  corpo: { size: 16, weight: 400, lineHeight: 1.6 },
  legenda: { size: 13, weight: 400, lineHeight: 1.45 },
};

// Fonte do tema não é sobrescrita; as outras viram variável CSS definida em FONT_VARS (runtime/fonts).
export const fontVar = (font: (typeof BLOCK_FONTS)[number]) => `var(--q-font-${font})`;

export function textStyleCss(style: TextStyle | undefined): CSSProperties | undefined {
  if (!style) return undefined;
  const base = style.preset ? PRESET_STYLE[style.preset] : undefined;
  const size = style.size ?? base?.size;
  const weight = style.weight ?? base?.weight;
  const lineHeight = style.lineHeight ?? base?.lineHeight;
  const css: CSSProperties = {};
  if (size !== undefined) css.fontSize = `${size}px`;
  if (weight !== undefined) css.fontWeight = weight;
  if (lineHeight !== undefined) css.lineHeight = lineHeight;
  if (style.color && style.color !== "tema") css.color = style.color;
  if (style.align) css.textAlign = style.align;
  if (style.font && style.font !== "tema") css.fontFamily = fontVar(style.font);
  if (style.spaceAbove) css.marginTop = style.spaceAbove;
  if (style.spaceBelow) css.marginBottom = style.spaceBelow;
  return Object.keys(css).length ? css : undefined;
}

// ---- imagem ----

export type MediaStyleProps = {
  aspect?: (typeof IMAGE_ASPECTS)[number];
  align?: (typeof IMAGE_ALIGNS)[number];
  radius?: number;
  border?: z.infer<typeof ImageBorder>;
  crop?: z.infer<typeof ImageCrop>;
  position?: ImagePosition;
};

export const isFixed = (p: ImagePosition | undefined): p is FixedPosition => p?.mode === "fixa";

// Sem nenhum campo novo o bloco usa o caminho antigo, idêntico ao de antes.
export function hasImageStyle(s: MediaStyleProps): boolean {
  return Boolean((s.aspect && s.aspect !== "original") || s.align || s.radius !== undefined || s.border || s.crop);
}

export const aspectRatio = (aspect: MediaStyleProps["aspect"]) =>
  aspect === "1:1" ? "1 / 1" : aspect === "4:5" ? "4 / 5" : aspect === "16:9" ? "16 / 9" : undefined;

export function imageBoxCss(s: MediaStyleProps): CSSProperties {
  const css: CSSProperties = { aspectRatio: aspectRatio(s.aspect), borderRadius: s.radius !== undefined ? s.radius : "var(--q-radius)" };
  if (s.border) css.border = `${s.border.width}px solid ${s.border.color === "tema" ? "var(--q-text)" : s.border.color}`;
  return css;
}

export function imageFigureCss(s: MediaStyleProps, widthPct: number, fixed: boolean): CSSProperties {
  if (fixed) return { width: "100%" };
  const align = s.align ?? "center";
  return { width: `${widthPct}%`, marginLeft: align === "left" ? 0 : "auto", marginRight: align === "right" ? 0 : "auto" };
}

export function imageCropVars(crop: MediaStyleProps["crop"]): Record<`--${string}`, string> {
  return { "--op": `${crop?.x ?? 50}% ${crop?.y ?? 50}%`, "--zoom": String(crop?.zoom ?? 1) };
}

export const DEFAULT_FIXED_WIDTH = 40;

export function fixedPlacementCss(p: FixedPosition, widthPct: number): CSSProperties {
  return {
    position: "absolute",
    left: `${p.x}%`,
    top: `${p.y}%`,
    width: `${widthPct}%`,
    transform: p.rotate ? `rotate(${p.rotate}deg)` : undefined,
    zIndex: p.z,
  };
}

// ---- geometria do arrastar/redimensionar (editor) ----

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export type Box = { width: number; height: number }; // px da área dos blocos

export function moveFixed(p: FixedPosition, dxPx: number, dyPx: number, box: Box): FixedPosition {
  if (box.width <= 0 || box.height <= 0) return p;
  return { ...p, x: round2(clamp(p.x + (dxPx / box.width) * 100, -50, 150)), y: round2(clamp(p.y + (dyPx / box.height) * 100, -50, 150)) };
}

// Alça de canto: arrastar para fora aumenta. Pela esquerda, a borda direita fica parada (x acompanha).
export function resizeFixed(p: FixedPosition, width: number, dxPx: number, side: "left" | "right", box: Box): { position: FixedPosition; width: number } {
  if (box.width <= 0) return { position: p, width };
  const deltaPct = (dxPx / box.width) * 100;
  const next = Math.round(clamp(side === "right" ? width + deltaPct : width - deltaPct, 20, 100));
  const x = side === "right" ? p.x : round2(clamp(p.x + (width - next), -50, 150));
  return { position: { ...p, x }, width: next };
}

