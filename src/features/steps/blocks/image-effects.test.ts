import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BlockView } from "./blocks-view";
import { Block } from "./schema";
import { hasEffects, hasImageStyle, imageEffectsCss } from "./style";

const image = { kind: "image", publicId: "a/b", width: 800, height: 600, alt: "" };
const render = (raw: unknown) => renderToStaticMarkup(createElement(BlockView, { block: Block.parse(raw), ctx: { steps: [], answers: {} } }));

describe("efeitos da imagem", () => {
  it("valida o schema", () => {
    const ok = (effects: object) => Block.safeParse({ id: "m1abc", type: "media", media: image, effects }).success;
    expect(ok({ fade: { edge: "bottom", size: 30 }, opacity: 80, brightness: 120, contrast: 90, saturate: 0, blur: 2, grayscale: true, tint: { color: "#000000", opacity: 40 } })).toBe(true);
    expect(ok({ fade: { edge: "meio", size: 30 } })).toBe(false);
    expect(ok({ fade: { edge: "bottom", size: 99 } })).toBe(false);
    expect(ok({ opacity: 5 })).toBe(false);
    expect(ok({ tint: { color: "preto", opacity: 40 } })).toBe(false);
  });

  it("vira máscara, opacidade e filtro", () => {
    const fx = imageEffectsCss({ fade: { edge: "bottom", size: 30 }, opacity: 80, brightness: 120, grayscale: true });
    expect(fx.box).toMatchObject({ maskImage: "linear-gradient(to bottom, #000 70%, transparent)", opacity: 0.8 });
    expect(fx.media).toEqual({ filter: "brightness(120%) grayscale(1)" });
    expect(imageEffectsCss({ fade: { edge: "vertical", size: 40 } }).box?.maskImage).toBe("linear-gradient(to bottom, transparent, #000 20%, #000 80%, transparent)");
    expect(imageEffectsCss({ opacity: 100, brightness: 100 })).toEqual({ box: undefined, media: undefined });
  });

  it("efeito liga o caminho novo da imagem; sem efeito, o de antes", () => {
    expect(hasEffects({})).toBe(false);
    expect(hasImageStyle({ effects: { tint: { color: "#000000", opacity: 20 } } })).toBe(true);
    const html = render({ id: "m1abc", type: "media", media: image, effects: { fade: { edge: "bottom", size: 25 }, tint: { color: "#112233", opacity: 30 } } });
    expect(html).toContain("mask-image:linear-gradient(to bottom, #000 75%, transparent)");
    expect(html).toContain("background:#112233;opacity:0.3");
  });

  it("imagem só com URL também recebe efeito", () => {
    const html = render({ id: "m2abc", type: "media", externalImage: { url: "https://cdn.exemplo.com/a.png" }, effects: { fade: { edge: "top", size: 20 } } });
    expect(html).toContain("mask-image:linear-gradient(to top, #000 80%, transparent)");
  });
});
