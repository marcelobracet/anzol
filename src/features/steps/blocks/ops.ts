import type { Block } from "./schema";

export const MAX_BLOCKS = 30;

// Tipos de dado do arrastar nativo entre a biblioteca (painel) e a prévia.
export const DRAG_NEW = "application/x-anzol-block-new"; // valor: tipo do bloco
export const DRAG_MOVE = "application/x-anzol-block-move"; // valor: id do bloco

export function insertBlock(blocks: Block[], index: number, block: Block): Block[] {
  if (blocks.length >= MAX_BLOCKS) return blocks;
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
