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

// ---- estilo comum de qualquer bloco (abas Estilo e Regras) ----

export const BLOCK_SHADOWS = ["none", "sm", "md", "lg"] as const;
export const BLOCK_ANIMATIONS = ["none", "appear", "pulse", "glow", "shake", "bounce"] as const;

// Posição de um bloco: a da imagem ("fluxo" e "fixa") mais "rodape", preso embaixo como o botão de hoje.
export const BlockPosition = z.discriminatedUnion("mode", [...ImagePosition.options, z.object({ mode: z.literal("rodape") })]);
export type BlockPosition = z.infer<typeof BlockPosition>;

// TextStyle é um subconjunto: o estilo de título e texto que já existe continua válido.
export const BlockStyle = TextStyle.extend({
  background: StyleColor.optional(),
  pressedBackground: StyleColor.optional(), // "Ao tocar": botão e opções
  disabledBackground: StyleColor.optional(), // "Desativado": botão
  width: z.number().int().min(20).max(100).optional(), // %
  minHeight: z.number().int().min(24).max(400).optional(), // px
  padding: z.number().int().min(0).max(64).optional(),
  radius: z.number().int().min(0).max(64).optional(),
  border: z.object({ width: z.number().int().min(0).max(8), color: StyleColor }).optional(),
  shadow: z.enum(BLOCK_SHADOWS).optional(),
  position: BlockPosition.optional(),
  animation: z.enum(BLOCK_ANIMATIONS).optional(),
});
export type BlockStyle = z.infer<typeof BlockStyle>;

// Na mídia, cantos, borda e posição ficam na raiz do bloco (única fonte); o resto vale para a legenda.
export const MediaBlockStyle = BlockStyle.omit({ radius: true, border: true, position: true });

export const BlockRules = z.object({
  // Aparece se a pessoa marcou qualquer uma das opções na pergunta.
  when: z.object({ stepId: Id, optionIds: z.array(Id).min(1).max(12) }).optional(),
  delaySec: z.number().int().min(0).max(120).optional(),
});
export type BlockRules = z.infer<typeof BlockRules>;

export const CommonFields = { style: BlockStyle.optional(), rules: BlockRules.optional() };
// Bloco interativo não some por resposta: parte das pessoas não veria a pergunta e o Funil perderia a base.
export const CommonInteractiveFields = { style: BlockStyle.optional(), rules: BlockRules.omit({ when: true }).optional() };

export const MediaStyle = {
  aspect: z.enum(IMAGE_ASPECTS).optional(),
  align: z.enum(IMAGE_ALIGNS).optional(),
  radius: z.number().int().min(0).max(64).optional(),
  border: ImageBorder.optional(),
  crop: ImageCrop.optional(),
  position: ImagePosition.optional(),
};

export const StyleFields = { ...CommonFields, variants: z.array(TextVariant).max(MAX_VARIANTS).optional() };
export const MediaFields = {
  ...MediaStyle,
  variants: z.array(MediaVariant).max(MAX_VARIANTS).optional(),
  style: MediaBlockStyle.optional(),
  rules: BlockRules.optional(),
};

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


// ---- tema, tipo, bloco ----

type StyledBlock = { type: string; style?: BlockStyle };
export type BlockStyles = Partial<Record<string, BlockStyle>>;

// O estilo pronto vira tamanho, peso e entrelinha dentro da própria camada, antes da junção:
// um bloco com "Legenda" vence o tamanho definido no tipo.
function expandPreset(style: BlockStyle): BlockStyle {
  if (!style.preset) return style;
  const base = PRESET_STYLE[style.preset];
  const rest: BlockStyle = { ...style };
  delete rest.preset;
  return { ...rest, size: style.size ?? base.size, weight: style.weight ?? base.weight, lineHeight: style.lineHeight ?? base.lineHeight };
}

const defined = (style: BlockStyle): BlockStyle =>
  Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined)) as BlockStyle;

/**
 * Junta o estilo do tipo (`theme.blockStyles[type]`) e o do bloco, campo a campo; o mais específico vence.
 * A primeira camada (tema) são as variáveis --q-* e a aparência padrão do componente, que ficam no CSS.
 * Sem estilo nenhum devolve `undefined`, e o bloco segue o caminho de antes.
 */
export function resolveStyle(blockStyles: BlockStyles | undefined, block: StyledBlock): BlockStyle | undefined {
  const byType = blockStyles?.[block.type];
  if (!byType) return block.style;
  // Coordenada é de um bloco só: o tipo não leva posição livre.
  const typeLayer = byType.position?.mode === "fixa" ? { ...byType, position: undefined } : byType;
  const merged = { ...defined(expandPreset(typeLayer)), ...defined(block.style ? expandPreset(block.style) : {}) };
  return Object.keys(merged).length ? merged : undefined;
}

export const SHADOW_CSS: Record<(typeof BLOCK_SHADOWS)[number], string | undefined> = {
  none: "none",
  sm: "0 1px 3px rgb(0 0 0 / 0.12)",
  md: "0 4px 12px rgb(0 0 0 / 0.14)",
  lg: "0 12px 28px rgb(0 0 0 / 0.18)",
};

const colorCss = (c: string | undefined, theme: string): string | undefined => (c === undefined ? undefined : c === "tema" ? theme : c);

// Caixa do bloco: fundo, largura, altura mínima, espaço interno, cantos, borda e sombra.
// `themeBackground` é o fundo padrão do componente (ex.: botão usa a cor primária).
export function blockBoxCss(style: BlockStyle | undefined, themeBackground = "transparent"): CSSProperties | undefined {
  if (!style) return undefined;
  const css: CSSProperties = {};
  const background = colorCss(style.background, themeBackground);
  if (background !== undefined) css.background = background;
  if (style.width !== undefined) {
    css.width = `${style.width}%`;
    const align = style.align ?? "center";
    css.marginLeft = align === "left" ? 0 : "auto";
    css.marginRight = align === "right" ? 0 : "auto";
  }
  if (style.minHeight !== undefined) css.minHeight = style.minHeight;
  if (style.padding !== undefined) css.padding = style.padding;
  if (style.radius !== undefined) css.borderRadius = style.radius;
  if (style.border) css.border = style.border.width ? `${style.border.width}px solid ${colorCss(style.border.color, "var(--q-text)")}` : "none";
  if (style.shadow) css.boxShadow = SHADOW_CSS[style.shadow];
  return Object.keys(css).length ? css : undefined;
}

// Texto e caixa juntos, no mesmo elemento.
export function blockStyleCss(style: BlockStyle | undefined, themeBackground?: string): CSSProperties | undefined {
  const text = textStyleCss(style);
  const box = blockBoxCss(style, themeBackground);
  if (!text && !box) return undefined;
  return { ...box, ...text };
}

export const animationClass = (style: BlockStyle | undefined): string =>
  style?.animation && style.animation !== "none" ? `q-blk-${style.animation}` : "";
