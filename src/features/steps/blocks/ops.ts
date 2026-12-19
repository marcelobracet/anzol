import type { Block } from "./schema";

export const MAX_BLOCKS = 30;
// Conta também os blocos dentro de colunas: o limite de 30 vale para tudo.
export const countWithColumns = (blocks: readonly Block[]) => blocks.reduce((n, b) => n + 1 + (b.type === "columns" ? b.columns.flat().length : 0), 0);

// Tipos de dado do arrastar nativo entre a biblioteca (painel) e a prévia.
export const DRAG_NEW = "application/x-anzol-block-new"; // valor: tipo do bloco
export const DRAG_MOVE = "application/x-anzol-block-move"; // valor: id do bloco

export function insertBlock(blocks: Block[], index: number, block: Block): Block[] {
  if (countWithColumns(blocks) + countWithColumns([block]) > MAX_BLOCKS) return blocks;
  const at = Math.max(0, Math.min(index, blocks.length));
  return [...blocks.slice(0, at), block, ...blocks.slice(at)];
}

// Move o bloco para a posição `index` da lista original (o vão antes do bloco que estava ali).
export function moveBlockTo(blocks: Block[], id: string, index: number): Block[] {
  const from = blocks.findIndex((b) => b.id === id);
  if (from < 0) return blocks;
  const to = from < index ? index - 1 : index;
  if (to === from) return blocks;
  const next = blocks.filter((b) => b.id !== id);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, blocks[from]);
  return next;
}
