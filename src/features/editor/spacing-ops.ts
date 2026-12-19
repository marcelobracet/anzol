import { SIDES, type BlockStyle, type Sides } from "@/features/steps/blocks/style";

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));
const cleanSides = (s: Sides): Sides | undefined => {
  const entries = Object.entries(s).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as Sides) : undefined;
};
export const allEqual = (s: Sides) => SIDES.every((side) => s[side] !== undefined && s[side] === s.top);

// Margem que a tela mostra: a margem do lado ou, em cima e embaixo, o espaço acima/abaixo de antes.
export function shownMargin(style: BlockStyle | undefined): Sides {
  const m = style?.margin ?? {};
  return { ...m, top: m.top ?? style?.spaceAbove, bottom: m.bottom ?? style?.spaceBelow };
}

// Grava a margem e tira o espaço acima/abaixo de antes, para o bloco ter uma fonte só.
export function withMargin(style: BlockStyle | undefined, margin: Sides): BlockStyle {
  const next: BlockStyle = { ...style, margin: cleanSides(margin) };
  delete next.spaceAbove;
  delete next.spaceBelow;
  return next;
}

// Espaço interno igual nos 4 lados volta a ser um número (como antes), se couber no limite antigo.
export function withPadding(style: BlockStyle | undefined, padding: Sides): BlockStyle {
  const clean = cleanSides(padding);
  const value = clean && allEqual(clean) && clean.top! <= 64 ? clean.top : clean;
  return { ...style, padding: value };
}

