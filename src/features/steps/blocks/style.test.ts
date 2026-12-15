import { describe, expect, it } from "vitest";
import { Block } from "./schema";
import { fixedPlacementCss, hasImageStyle, moveFixed, pickVariant, resizeFixed, textStyleCss, type FixedPosition } from "./style";

const image = { kind: "image", publicId: "a/b", width: 800, height: 600, alt: "" };

describe("schema dos blocos com estilo", () => {
  it("documentos antigos continuam válidos", () => {
    expect(Block.safeParse({ id: "t1abc", type: "title", text: "Oi" }).success).toBe(true);
    expect(Block.safeParse({ id: "x1abc", type: "text", body: "Oi" }).success).toBe(true);
    expect(Block.safeParse({ id: "m1abc", type: "media", media: image, caption: "x" }).success).toBe(true);
    expect(Block.safeParse({ id: "m2abc", type: "media" }).success).toBe(true);
  });

  it("aceita estilo, variações e posição fixa", () => {
    const text = Block.safeParse({
      id: "x1abc",
      type: "text",
      body: "Oi",
      style: { preset: "corpo", size: 18, weight: 600, color: "#112233", align: "justify", lineHeight: 1.5, font: "lora", spaceAbove: 8, spaceBelow: 16 },
      variants: [{ stepId: "q_idade", optionId: "o_jovem", text: "Oi, jovem" }],
    });
    expect(text.success).toBe(true);
    const media = Block.safeParse({
      id: "m1abc",
      type: "media",
      media: image,
      aspect: "4:5",
      align: "right",
      radius: 12,
      border: { width: 2, color: "tema" },
      crop: { x: 30, y: 60, zoom: 1.5 },
      position: { mode: "fixa", x: 70, y: -10, rotate: -8, z: 5, sticky: true },
      variants: [{ stepId: "q_idade", optionId: "o_jovem", media: image }],
    });
    expect(media.success).toBe(true);
    expect(Block.parse({ id: "m3abc", type: "media", position: { mode: "fixa", x: 1, y: 2 } })).toMatchObject({ position: { rotate: 0, z: 1, sticky: false } });
    expect(Block.safeParse({ id: "m4abc", type: "media", position: { mode: "fluxo" } }).success).toBe(true);
  });

  it("rejeita valores inválidos", () => {
    const bad = (extra: object) => Block.safeParse({ id: "x1abc", type: "text", body: "Oi", ...extra }).success;
    expect(bad({ style: { size: 4 } })).toBe(false);
    expect(bad({ style: { size: 200 } })).toBe(false);
    expect(bad({ style: { color: "vermelho" } })).toBe(false);
    expect(bad({ style: { align: "meio" } })).toBe(false);
    expect(bad({ style: { font: "comic" } })).toBe(false);
    expect(bad({ style: { lineHeight: 5 } })).toBe(false);
    expect(bad({ style: { weight: 450 } })).toBe(false);
    expect(bad({ variants: [{ stepId: "q_idade", optionId: "o_jovem", text: "" }] })).toBe(false);
    const badMedia = (extra: object) => Block.safeParse({ id: "m1abc", type: "media", ...extra }).success;
    expect(badMedia({ aspect: "3:2" })).toBe(false);
    expect(badMedia({ radius: -1 })).toBe(false);
    expect(badMedia({ crop: { zoom: 9 } })).toBe(false);
    expect(badMedia({ position: { mode: "fixa" } })).toBe(false);
    expect(badMedia({ position: { mode: "fixa", x: 500, y: 0 } })).toBe(false);
    expect(badMedia({ variants: [{ stepId: "q_idade", optionId: "o_jovem" }] })).toBe(false);
  });
});

describe("pickVariant", () => {
  const variants = [
    { stepId: "q1", optionId: "a", v: 1 },
    { stepId: "q1", optionId: "b", v: 2 },
  ];
  it("escolhe pela resposta, na ordem da lista", () => {
    expect(pickVariant(variants, { q1: ["b"] })?.v).toBe(2);
    expect(pickVariant(variants, { q1: ["b", "a"] })?.v).toBe(1);
  });
  it("sem resposta ou sem variações devolve nada", () => {
    expect(pickVariant(variants, {})).toBeUndefined();
    expect(pickVariant(undefined, { q1: ["a"] })).toBeUndefined();
  });
});

describe("textStyleCss", () => {
  it("sem estilo não gera CSS", () => {
    expect(textStyleCss(undefined)).toBeUndefined();
    expect(textStyleCss({})).toBeUndefined();
  });
  it("preset traz tamanho/peso/entrelinha e campos próprios vencem", () => {
    expect(textStyleCss({ preset: "subtitulo" })).toMatchObject({ fontSize: "20px", fontWeight: 600 });
    expect(textStyleCss({ preset: "subtitulo", size: 24 })).toMatchObject({ fontSize: "24px", fontWeight: 600 });
  });
  it("cor do tema e fonte do tema não sobrescrevem", () => {
    const css = textStyleCss({ color: "tema", font: "tema", align: "center", spaceAbove: 8 });
    expect(css).toEqual({ textAlign: "center", marginTop: 8 });
    expect(textStyleCss({ color: "#ff0000", font: "lora" })).toMatchObject({ color: "#ff0000", fontFamily: "var(--q-font-lora)" });
  });
});

describe("imagem", () => {
  it("só usa o caminho estilizado quando há estilo novo", () => {
    expect(hasImageStyle({})).toBe(false);
    expect(hasImageStyle({ aspect: "original" })).toBe(false);
    expect(hasImageStyle({ aspect: "1:1" })).toBe(true);
    expect(hasImageStyle({ radius: 0 })).toBe(true);
  });

  const p: FixedPosition = { mode: "fixa", x: 10, y: 20, rotate: 0, z: 1, sticky: false };
  it("posiciona a imagem fixa em %", () => {
    expect(fixedPlacementCss({ ...p, rotate: 15, z: 3 }, 40)).toMatchObject({ position: "absolute", left: "10%", top: "20%", width: "40%", transform: "rotate(15deg)", zIndex: 3 });
  });
  it("mover converte pixels em % da área", () => {
    const moved = moveFixed(p, 10, -20, { width: 200, height: 400 });
    expect(moved).toMatchObject({ x: 15, y: 15 });
  });
  it("redimensionar pela direita mantém x; pela esquerda mantém a borda direita", () => {
    const box = { width: 200, height: 400 };
    expect(resizeFixed(p, 40, 20, "right", box)).toMatchObject({ width: 50, position: { x: 10 } });
    expect(resizeFixed(p, 40, -20, "left", box)).toMatchObject({ width: 50, position: { x: 0 } });
    expect(resizeFixed(p, 40, 9999, "right", box).width).toBe(100);
    expect(resizeFixed(p, 40, -9999, "right", box).width).toBe(20);
  });
});
