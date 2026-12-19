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

// Margem e espaço interno por lado, em px. Lado sem valor fica como o tema.
export const SIDES = ["top", "right", "bottom", "left"] as const;
export type Side = (typeof SIDES)[number];
export const MARGIN_RANGE = { min: -64, max: 120 } as const;
export const PADDING_RANGE = { min: 0, max: 96 } as const;
const sidesOf = (min: number, max: number) =>
  z.object(Object.fromEntries(SIDES.map((side) => [side, z.number().int().min(min).max(max).optional()])) as Record<Side, z.ZodOptional<z.ZodNumber>>);
export const MarginSides = sidesOf(MARGIN_RANGE.min, MARGIN_RANGE.max);
export const PaddingSides = sidesOf(PADDING_RANGE.min, PADDING_RANGE.max);
export type Sides = Partial<Record<Side, number>>;
export const BLOCK_ANIMATIONS = ["none", "appear", "pulse", "glow", "shake", "bounce"] as const;

// Posição de um bloco na etapa: a da imagem ("fluxo" e "fixa"), "rodape" (preso embaixo como o botão de hoje),
// "inicio" (antes dos outros, no topo da etapa) e "fim" (empurrado para o fim da etapa, sem grudar na tela).
export const BlockPosition = z.discriminatedUnion("mode", [
  ...ImagePosition.options,
  z.object({ mode: z.literal("rodape") }),
  z.object({ mode: z.literal("inicio") }),
  z.object({ mode: z.literal("fim") }),
]);
export const BLOCK_ALIGNS = ["stretch", "start", "center", "end"] as const;
export type BlockPosition = z.infer<typeof BlockPosition>;

// TextStyle é um subconjunto: o estilo de título e texto que já existe continua válido.
export const BlockStyle = TextStyle.extend({
  background: StyleColor.optional(),
  pressedBackground: StyleColor.optional(), // "Ao tocar": botão e opções
  disabledBackground: StyleColor.optional(), // "Desativado": botão
  width: z.number().int().min(20).max(100).optional(), // %
  minHeight: z.number().int().min(24).max(400).optional(), // px
  // Número: o mesmo nos 4 lados (como antes). Objeto: um valor por lado.
  padding: z.union([z.number().int().min(0).max(64), PaddingSides]).optional(),
  // Margem fora do bloco. Topo e base substituem spaceAbove e spaceBelow quando têm valor.
  margin: MarginSides.optional(),
  radius: z.number().int().min(0).max(64).optional(),
  border: z.object({ width: z.number().int().min(0).max(8), color: StyleColor }).optional(),
  shadow: z.enum(BLOCK_SHADOWS).optional(),
  position: BlockPosition.optional(),
  // Onde a caixa do bloco fica na linha. Sem largura, fora de "stretch" o bloco encolhe até o conteúdo.
  alignSelf: z.enum(BLOCK_ALIGNS).optional(),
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

// Efeitos da imagem. Esmaecer usa máscara: a imagem some para o fundo da página, qualquer que seja a cor dele.
export const FADE_EDGES = ["bottom", "top", "left", "right", "vertical", "horizontal"] as const;
export const ImageEffects = z.object({
  fade: z.object({ edge: z.enum(FADE_EDGES), size: z.number().int().min(5).max(90) }).optional(), // size: % da imagem que esmaece
  opacity: z.number().int().min(10).max(100).optional(), // %
  brightness: z.number().int().min(30).max(200).optional(), // %, 100 = original
  contrast: z.number().int().min(30).max(200).optional(),
  saturate: z.number().int().min(0).max(200).optional(),
  blur: z.number().min(0).max(12).optional(), // px
  grayscale: z.boolean().optional(),
  tint: z.object({ color: Hex, opacity: z.number().int().min(5).max(90) }).optional(), // cor por cima, %
});
export type ImageEffects = z.infer<typeof ImageEffects>;

const FADE_MASK: Record<(typeof FADE_EDGES)[number], (s: number) => string> = {
  bottom: (s) => `linear-gradient(to bottom, #000 ${100 - s}%, transparent)`,
  top: (s) => `linear-gradient(to top, #000 ${100 - s}%, transparent)`,
  left: (s) => `linear-gradient(to left, #000 ${100 - s}%, transparent)`,
  right: (s) => `linear-gradient(to right, #000 ${100 - s}%, transparent)`,
  vertical: (s) => `linear-gradient(to bottom, transparent, #000 ${s / 2}%, #000 ${100 - s / 2}%, transparent)`,
  horizontal: (s) => `linear-gradient(to right, transparent, #000 ${s / 2}%, #000 ${100 - s / 2}%, transparent)`,
};

// CSS da caixa (máscara e opacidade) e da mídia (filtros). Sem efeito, `undefined` em cada parte.
export function imageEffectsCss(e: ImageEffects | undefined): { box?: CSSProperties; media?: CSSProperties } {
  if (!e) return {};
  const box: CSSProperties = {};
  if (e.fade) {
    const mask = FADE_MASK[e.fade.edge](e.fade.size);
    box.maskImage = mask;
    box.WebkitMaskImage = mask;
  }
  if (e.opacity !== undefined && e.opacity < 100) box.opacity = e.opacity / 100;
  const filters = [
    e.brightness !== undefined && e.brightness !== 100 && `brightness(${e.brightness}%)`,
    e.contrast !== undefined && e.contrast !== 100 && `contrast(${e.contrast}%)`,
    e.saturate !== undefined && e.saturate !== 100 && `saturate(${e.saturate}%)`,
    e.blur && `blur(${e.blur}px)`,
    e.grayscale && "grayscale(1)",
  ].filter(Boolean);
  return {
    box: Object.keys(box).length ? box : undefined,
    media: filters.length ? { filter: filters.join(" ") } : undefined,
  };
}

export const hasEffects = (e: ImageEffects | undefined) => Boolean(e && (imageEffectsCss(e).box || imageEffectsCss(e).media || e.tint));

export const MediaStyle = {
  aspect: z.enum(IMAGE_ASPECTS).optional(),
  align: z.enum(IMAGE_ALIGNS).optional(),
  radius: z.number().int().min(0).max(64).optional(),
  border: ImageBorder.optional(),
  crop: ImageCrop.optional(),
  position: ImagePosition.optional(),
  effects: ImageEffects.optional(),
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

// Espaço acima e abaixo de antes, só quando a margem do lado não tem valor (a margem vence).
export function legacySpace(style: { spaceAbove?: number; spaceBelow?: number; margin?: Sides } | undefined): { top?: number; bottom?: number } {
  if (!style) return {};
  return {
    top: style.margin?.top === undefined ? style.spaceAbove : undefined,
    bottom: style.margin?.bottom === undefined ? style.spaceBelow : undefined,
  };
}

const hasSides = (s: Sides | undefined): s is Sides => Boolean(s && SIDES.some((side) => s[side] !== undefined));

// Margem do bloco em CSS. Sem margem, `undefined`: o HTML não ganha caixa a mais.
export function marginCss(style: { margin?: Sides } | undefined): CSSProperties | undefined {
  const m = style?.margin;
  if (!hasSides(m)) return undefined;
  const css: CSSProperties = {};
  if (m.top !== undefined) css.marginTop = m.top;
  if (m.right !== undefined) css.marginRight = m.right;
  if (m.bottom !== undefined) css.marginBottom = m.bottom;
  if (m.left !== undefined) css.marginLeft = m.left;
  return css;
}

// Espaço interno: número vale nos 4 lados; objeto, lado a lado.
export function paddingCss(padding: BlockStyle["padding"]): CSSProperties | undefined {
  if (padding === undefined) return undefined;
  if (typeof padding === "number") return { padding };
  if (!hasSides(padding)) return undefined;
  const css: CSSProperties = {};
  if (padding.top !== undefined) css.paddingTop = padding.top;
  if (padding.right !== undefined) css.paddingRight = padding.right;
  if (padding.bottom !== undefined) css.paddingBottom = padding.bottom;
  if (padding.left !== undefined) css.paddingLeft = padding.left;
  return css;
}

// Os 4 lados do espaço interno, para o editor (número vira o mesmo valor em todos).
export const paddingSides = (padding: BlockStyle["padding"]): Sides =>
  padding === undefined ? {} : typeof padding === "number" ? { top: padding, right: padding, bottom: padding, left: padding } : padding;

export function textStyleCss(style: (TextStyle & { margin?: Sides }) | undefined): CSSProperties | undefined {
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
  const legacy = legacySpace(style);
  if (legacy.top) css.marginTop = legacy.top;
  if (legacy.bottom) css.marginBottom = legacy.bottom;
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
  effects?: ImageEffects;
};

export const isFixed = (p: ImagePosition | undefined): p is FixedPosition => p?.mode === "fixa";

// Sem nenhum campo novo o bloco usa o caminho antigo, idêntico ao de antes.
export function hasImageStyle(s: MediaStyleProps): boolean {
  return Boolean((s.aspect && s.aspect !== "original") || s.align || s.radius !== undefined || s.border || s.crop || hasEffects(s.effects));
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

const defined = <T extends object>(style: T): T =>
  Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined)) as T;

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
  const typeStyle = defined(expandPreset(typeLayer));
  const own = defined(block.style ? expandPreset(block.style) : {});
  const merged: BlockStyle = { ...typeStyle, ...own };
  // Lado a lado: o bloco que só mexe na margem de cima mantém os outros lados do tipo.
  if (typeStyle.margin && own.margin) merged.margin = { ...defined(typeStyle.margin), ...defined(own.margin) };
  if (typeof typeStyle.padding === "object" && typeof own.padding === "object") merged.padding = { ...defined(typeStyle.padding), ...defined(own.padding) };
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
  if (style.alignSelf) {
    const a = style.alignSelf;
    css.width = style.width !== undefined ? `${style.width}%` : a === "stretch" ? "100%" : "fit-content";
    css.marginLeft = a === "start" || a === "stretch" ? 0 : "auto";
    css.marginRight = a === "end" || a === "stretch" ? 0 : "auto";
  } else if (style.width !== undefined) {
    css.width = `${style.width}%`;
    const align = style.align ?? "center";
    css.marginLeft = align === "left" ? 0 : "auto";
    css.marginRight = align === "right" ? 0 : "auto";
  }
  if (style.minHeight !== undefined) css.minHeight = style.minHeight;
  Object.assign(css, paddingCss(style.padding));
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
