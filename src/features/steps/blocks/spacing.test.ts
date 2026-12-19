import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BlockView } from "./blocks-view";
import { Block, BlocksStep } from "./schema";
import { blockBoxCss, legacySpace, marginCss, paddingCss, resolveStyle, textStyleCss } from "./style";

const render = (raw: unknown) => renderToStaticMarkup(createElement(BlockView, { block: Block.parse(raw), ctx: { steps: [], answers: {} } }));

describe("margem e espaço interno por lado", () => {
  it("aceita número (como antes) ou um valor por lado", () => {
    const ok = (style: object) => Block.safeParse({ id: "t1abc", type: "title", text: "Oi", style }).success;
    expect(ok({ padding: 12 })).toBe(true);
    expect(ok({ padding: { top: 8, left: 90 } })).toBe(true);
    expect(ok({ margin: { top: -20, bottom: 40 } })).toBe(true);
    expect(ok({ padding: 80 })).toBe(false); // número segue no limite antigo
    expect(ok({ padding: { top: -1 } })).toBe(false);
    expect(ok({ margin: { left: 500 } })).toBe(false);
    expect(ok({ margin: { top: 1.5 } })).toBe(false);
  });

  it("vira CSS lado a lado", () => {
    expect(paddingCss(12)).toEqual({ padding: 12 });
    expect(paddingCss({ top: 4, left: 0 })).toEqual({ paddingTop: 4, paddingLeft: 0 });
    expect(paddingCss({})).toBeUndefined();
    expect(marginCss({ margin: { right: 8, bottom: -4 } })).toEqual({ marginRight: 8, marginBottom: -4 });
    expect(marginCss({ margin: {} })).toBeUndefined();
    expect(blockBoxCss({ padding: { bottom: 20 } })).toEqual({ paddingBottom: 20 });
  });

  it("a margem do lado vence o espaço acima/abaixo de antes", () => {
    expect(legacySpace({ spaceAbove: 8, spaceBelow: 4 })).toEqual({ top: 8, bottom: 4 });
    expect(legacySpace({ spaceAbove: 8, spaceBelow: 4, margin: { top: 0 } })).toEqual({ top: undefined, bottom: 4 });
    expect(textStyleCss({ spaceAbove: 8, margin: { top: 20 } })).toBeUndefined();
  });

  it("estilo do tipo e do bloco se juntam lado a lado", () => {
    const styles = { title: { margin: { top: 8, bottom: 8 }, padding: { left: 4 } } };
    expect(resolveStyle(styles, { type: "title", style: { margin: { bottom: 30 }, padding: { right: 2 } } })).toMatchObject({
      margin: { top: 8, bottom: 30 },
      padding: { left: 4, right: 2 },
    });
    // Número inteiro no bloco vence o objeto do tipo.
    expect(resolveStyle(styles, { type: "title", style: { padding: 10 } })?.padding).toBe(10);
  });

  it("bloco com margem ganha uma caixa por fora; sem margem, o HTML de antes", () => {
    const plain = render({ id: "t1abc", type: "title", text: "Oi" });
    expect(plain.startsWith("<h1")).toBe(true);
    const html = render({ id: "t1abc", type: "title", text: "Oi", style: { margin: { top: 24, left: -8 } } });
    expect(html).toMatch(/^<div data-q-margin="" class="flow-root" style="margin-top:24px;margin-left:-8px"><h1/);
    expect(render({ id: "t1abc", type: "title", text: "Oi", style: { padding: { top: 6 } } })).toContain("padding-top:6px");
  });

  it("etapa aceita espaço entre blocos", () => {
    const base = { id: "s1abc", type: "blocks", name: "Etapa", hidden: false, blocks: [] };
    expect(BlocksStep.safeParse({ ...base, gap: 0 }).success).toBe(true);
    expect(BlocksStep.safeParse({ ...base, gap: 80 }).success).toBe(false);
  });
});

describe("posição na etapa e na linha", () => {
  it("aceita começo, fim e alinhamento na linha", () => {
    const ok = (style: object) => Block.safeParse({ id: "b1abc", type: "button", action: { type: "advance" }, style }).success;
    expect(ok({ position: { mode: "inicio" } })).toBe(true);
    expect(ok({ position: { mode: "fim" } })).toBe(true);
    expect(ok({ alignSelf: "end" })).toBe(true);
    expect(ok({ alignSelf: "meio" })).toBe(false);
  });

  it("alinhar na linha encolhe até o conteúdo; com largura, usa a largura", () => {
    expect(blockBoxCss({ alignSelf: "end" })).toEqual({ width: "fit-content", marginLeft: "auto", marginRight: 0 });
    expect(blockBoxCss({ alignSelf: "start", width: 50 })).toEqual({ width: "50%", marginLeft: 0, marginRight: "auto" });
    expect(blockBoxCss({ alignSelf: "stretch" })).toEqual({ width: "100%", marginLeft: 0, marginRight: 0 });
  });
});
