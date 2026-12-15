// Markdown restrito, sem HTML: **negrito**, *itálico* ou _itálico_, ==destaque==, ++sublinhado++, ~~riscado~~,
// [cor=#RRGGBB]trecho[/cor], [texto](https://link) e quebras de linha.
// Pode aninhar (ex.: **++x++**). O resultado vira nós React, nunca innerHTML; links só https.
export type Inline = {
  type: "text" | "strong" | "em" | "mark" | "underline" | "strike" | "color" | "link";
  text: string;
  children?: Inline[]; // só quando o trecho tem formatação por dentro
  color?: string; // type "color"
  href?: string; // type "link"
};
export type Line = Inline[];
export type Paragraph = Line[];

const TOKEN =
  /\*\*(.+?)\*\*|==(.+?)==|\+\+(.+?)\+\+|~~(.+?)~~|\[cor=(#[0-9a-fA-F]{6})\](.+?)\[\/cor\]|\[([^\]\n]+)\]\((https:\/\/[^\s()]+)\)|\*(.+?)\*|_(.+?)_/g;
const MAX_DEPTH = 4;

export function safeHttpsUrl(raw: string): string | undefined {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function node(type: Inline["type"], inner: string, depth: number, extra: Partial<Inline> = {}): Inline {
  const kids = depth < MAX_DEPTH ? parseLine(inner, depth + 1) : [];
  const nested = kids.length > 0 && !(kids.length === 1 && kids[0].type === "text");
  return { type, text: inner, ...extra, ...(nested ? { children: kids } : {}) };
}

function parseLine(line: string, depth = 0): Line {
  const nodes: Line = [];
  let cursor = 0;
  for (const match of line.matchAll(TOKEN)) {
    if (match.index > cursor) nodes.push({ type: "text", text: line.slice(cursor, match.index) });
    const [whole, strong, mark, underline, strike, colorHex, colorText, linkText, linkHref, em, emUnderscore] = match;
    if (strong !== undefined) nodes.push(node("strong", strong, depth));
    else if (mark !== undefined) nodes.push(node("mark", mark, depth));
    else if (underline !== undefined) nodes.push(node("underline", underline, depth));
    else if (strike !== undefined) nodes.push(node("strike", strike, depth));
    else if (colorHex !== undefined) nodes.push(node("color", colorText, depth, { color: colorHex }));
    else if (linkText !== undefined) {
      const href = safeHttpsUrl(linkHref);
      // Link inválido (ou que não é https) fica como texto puro.
      if (href) nodes.push(node("link", linkText, depth, { href }));
      else nodes.push({ type: "text", text: whole });
    } else nodes.push(node("em", em ?? emUnderscore, depth));
    cursor = match.index + whole.length;
  }
  if (cursor < line.length) nodes.push({ type: "text", text: line.slice(cursor) });
  return nodes;
}

export function parseRichText(source: string): Paragraph[] {
  return source
    .split(/\n\s*\n/)
    .map((block) => block.split("\n").filter((line) => line.trim() !== "").map((line) => parseLine(line)))
    .filter((paragraph) => paragraph.length > 0);
}
