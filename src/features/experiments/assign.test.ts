import { describe, expect, it } from "vitest";
import { bucketOf, formatToken, parseToken, parseVariantKey, pickVariant, withToken } from "./assign";

const variants = [
  { key: "A" as const, weight: 50 },
  { key: "B" as const, weight: 50 },
];

describe("bucketOf", () => {
  it("é estável e fica entre 0 e 99", () => {
    expect(bucketOf("visitante-0001-abcdef")).toBe(bucketOf("visitante-0001-abcdef"));
    for (let i = 0; i < 200; i++) {
      const b = bucketOf(`v${i}-xxxxxxxxxxxxxxxx`);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(100);
    }
  });

  it("distribui de forma razoável", () => {
    let low = 0;
    for (let i = 0; i < 2000; i++) if (bucketOf(crypto.randomUUID()) < 50) low++;
    expect(low).toBeGreaterThan(850);
    expect(low).toBeLessThan(1150);
  });
});

describe("token", () => {
  it("ida e volta", () => {
    expect(parseToken(formatToken({ kind: "bucket", bucket: 7 }))).toEqual({ kind: "bucket", bucket: 7 });
    expect(formatToken({ kind: "bucket", bucket: 7 })).toBe("b07");
    expect(parseToken("kB")).toEqual({ kind: "forced", key: "B" });
  });

  it("rejeita lixo", () => {
    for (const raw of ["", "b7", "b100", "kD", "x", "quiz-b", undefined]) expect(parseToken(raw)).toBeNull();
  });

  it("aceita ?ab= em minúscula e recusa outras letras", () => {
    expect(parseVariantKey("b")).toBe("B");
    expect(parseVariantKey("Z")).toBeNull();
    expect(parseVariantKey(null)).toBeNull();
  });
});

describe("pickVariant", () => {
  it("divide os baldes pelos pesos", () => {
    expect(pickVariant(variants, { kind: "bucket", bucket: 0 })?.key).toBe("A");
    expect(pickVariant(variants, { kind: "bucket", bucket: 49 })?.key).toBe("A");
    expect(pickVariant(variants, { kind: "bucket", bucket: 50 })?.key).toBe("B");
    expect(pickVariant(variants, { kind: "bucket", bucket: 99 })?.key).toBe("B");
  });

  it("pesos proporcionais: 1/1/1 dá terços", () => {
    const three = [
      { key: "A" as const, weight: 1 },
      { key: "B" as const, weight: 1 },
      { key: "C" as const, weight: 1 },
    ];
    const counts = { A: 0, B: 0, C: 0 };
    for (let b = 0; b < 100; b++) counts[pickVariant(three, { kind: "bucket", bucket: b })!.key]++;
    expect(counts).toEqual({ A: 33, B: 34, C: 33 });
  });

  it("variante forçada ignora o peso; chave inexistente não escolhe nada", () => {
    expect(pickVariant(variants, { kind: "forced", key: "B" })?.key).toBe("B");
    expect(pickVariant(variants, { kind: "forced", key: "C" })).toBeNull();
  });

  it("sem token, cai na primeira", () => {
    expect(pickVariant(variants, null)?.key).toBe("A");
  });
});

describe("withToken", () => {
  it("põe o token logo depois do host", () => {
    expect(withToken("/r/oferta.com", "b42")).toBe("/r/oferta.com/b42");
    expect(withToken("/r/oferta.com/quiz-b", "kA")).toBe("/r/oferta.com/kA/quiz-b");
  });
});
