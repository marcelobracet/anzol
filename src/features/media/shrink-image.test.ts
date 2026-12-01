import { describe, expect, it } from "vitest";
import { AVATAR_MAX_SIDE, CONTENT_MAX_SIDE, fitWithin, maxSideFor } from "./shrink-image";

describe("redução antes de subir ao R2", () => {
  it("cabe no lado máximo mantendo a proporção e nunca aumenta", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it("avatar redondo (aparece com 48 px) sobe pequeno; imagem de conteúdo até 1600 px", () => {
    expect(maxSideFor(true)).toBe(AVATAR_MAX_SIDE);
    expect(AVATAR_MAX_SIDE).toBeLessThanOrEqual(256);
    expect(maxSideFor(false)).toBe(CONTENT_MAX_SIDE);
    expect(CONTENT_MAX_SIDE).toBe(1600);
  });
});
