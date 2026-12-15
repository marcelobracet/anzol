// Edição da marcação do texto rico no textarea: envolve a seleção com os marcadores ou insere um trecho.
export type Edit = { value: string; selectionStart: number; selectionEnd: number };

export function wrapSelection(value: string, start: number, end: number, open: string, close = open, placeholder = "texto"): Edit {
  const from = Math.min(start, end);
  const to = Math.max(start, end);
  const picked = value.slice(from, to) || placeholder;
  const next = value.slice(0, from) + open + picked + close + value.slice(to);
  return { value: next, selectionStart: from + open.length, selectionEnd: from + open.length + picked.length };
}

export function insertAt(value: string, start: number, end: number, snippet: string): Edit {
  const from = Math.min(start, end);
  const to = Math.max(start, end);
  const caret = from + snippet.length;
  return { value: value.slice(0, from) + snippet + value.slice(to), selectionStart: caret, selectionEnd: caret };
}

export const MARKS = {
  bold: ["**", "**"],
  italic: ["*", "*"],
  underline: ["++", "++"],
  strike: ["~~", "~~"],
  highlight: ["==", "=="],
} as const;

export const colorMarks = (hex: string) => [`[cor=${hex}]`, "[/cor]"] as const;

// Link só https; devolve undefined para o que não for aceito.
export function linkMarkup(url: string, label: string): string | undefined {
  const href = url.trim();
  if (!/^https:\/\/[^\s()]+$/.test(href)) return undefined;
  return `[${label.replace(/[\][\n]/g, " ") || "link"}](${href})`;
}
