import { describe, expect, it } from "vitest";
import { insertBlock, MAX_BLOCKS, moveBlockTo } from "./ops";
import type { Block } from "./schema";

const b = (id: string): Block => ({ id, type: "title", text: id });
const ids = (blocks: Block[]) => blocks.map((x) => x.id);
const list = [b("aaaa"), b("bbbb"), b("cccc"), b("dddd")];

describe("insertBlock", () => {
  it("insere no vão indicado e respeita os limites", () => {
    expect(ids(insertBlock(list, 1, b("nnnn")))).toEqual(["aaaa", "nnnn", "bbbb", "cccc", "dddd"]);
    expect(ids(insertBlock(list, 99, b("nnnn"))).at(-1)).toBe("nnnn");
  });

  it("não passa do máximo de blocos", () => {
    const full = Array.from({ length: MAX_BLOCKS }, (_, i) => b(`b${String(i).padStart(3, "0")}`));
    expect(insertBlock(full, 0, b("nnnn"))).toBe(full);
  });
});

describe("moveBlockTo", () => {
  it("desce para o vão depois do bloco alvo", () => {
    expect(ids(moveBlockTo(list, "aaaa", 3))).toEqual(["bbbb", "cccc", "aaaa", "dddd"]);
  });

  it("sobe para o vão antes do bloco alvo", () => {
    expect(ids(moveBlockTo(list, "dddd", 1))).toEqual(["aaaa", "dddd", "bbbb", "cccc"]);
  });

  it("vão vizinho ou id inexistente não mudam nada", () => {
    expect(moveBlockTo(list, "bbbb", 1)).toBe(list);
    expect(moveBlockTo(list, "bbbb", 2)).toBe(list);
    expect(moveBlockTo(list, "zzzz", 0)).toBe(list);
  });

  it("move para o fim", () => {
    expect(ids(moveBlockTo(list, "aaaa", 4))).toEqual(["bbbb", "cccc", "dddd", "aaaa"]);
  });
});
