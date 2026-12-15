import { describe, expect, it } from "vitest";
import { fitScale } from "./use-fit-scale";

const frame = { width: 375, height: 740 };

describe("fitScale", () => {
  it("não amplia quando sobra espaço", () => {
    expect(fitScale({ width: 800, height: 900 }, frame)).toBe(1);
  });
  it("limita pela altura (notebook 1366x768)", () => {
    expect(fitScale({ width: 500, height: 555 }, frame)).toBeCloseTo(0.75, 2);
  });
  it("limita pela largura", () => {
    expect(fitScale({ width: 300, height: 900 }, frame)).toBeCloseTo(0.8, 2);
  });
  it("não passa do mínimo", () => {
    expect(fitScale({ width: 50, height: 50 }, frame)).toBe(0.4);
  });
  it("área sem tamanho (oculta) mantém 1", () => {
    expect(fitScale({ width: 0, height: 0 }, frame)).toBe(1);
  });
});
