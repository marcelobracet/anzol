import { describe, expect, it } from "vitest";
import { shownMargin, withMargin, withPadding } from "./spacing-ops";

describe("margem e espaço interno no editor", () => {
  it("mostra o espaço acima/abaixo de antes como margem", () => {
    expect(shownMargin({ spaceAbove: 8, spaceBelow: 12 })).toEqual({ top: 8, bottom: 12 });
    expect(shownMargin({ spaceAbove: 8, margin: { top: 2, left: 4 } })).toEqual({ top: 2, left: 4, bottom: undefined });
  });

  it("gravar a margem tira o espaço de antes", () => {
    const next = withMargin({ spaceAbove: 8, spaceBelow: 12, size: 20 }, { top: 8, bottom: 12, left: 5 });
    expect(next).toEqual({ size: 20, margin: { top: 8, bottom: 12, left: 5 } });
    expect(withMargin({ margin: { top: 4 } }, { top: undefined }).margin).toBeUndefined();
  });

  it("quatro lados iguais voltam a ser número; acima do limite antigo, ficam por lado", () => {
    expect(withPadding(undefined, { top: 10, right: 10, bottom: 10, left: 10 }).padding).toBe(10);
    expect(withPadding(undefined, { top: 80, right: 80, bottom: 80, left: 80 }).padding).toEqual({ top: 80, right: 80, bottom: 80, left: 80 });
    expect(withPadding({ padding: 10 }, { top: 10, right: 0, bottom: 10, left: 10 }).padding).toEqual({ top: 10, right: 0, bottom: 10, left: 10 });
    expect(withPadding({ padding: 10 }, {}).padding).toBeUndefined();
  });
});
