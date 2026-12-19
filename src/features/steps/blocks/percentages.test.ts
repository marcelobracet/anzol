import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BlocksView } from "./blocks-view";
import { colorFor, schedule, valueAt } from "./percentages-view";
import { Block, BlocksStep } from "./schema";

const colors = { low: "#E5484D", mid: "#F2B705", high: "#2F9E5B" };

describe("porcentagens", () => {
  it("cor segue o valor mostrado: até 33 low, até 66 mid, acima high", () => {
    expect(colorFor(20, colors)).toBe(colors.low);
    expect(colorFor(50, colors)).toBe(colors.mid);
    expect(colorFor(84, colors)).toBe(colors.high);
  });

  it("item de 84%: no meio do caminho mostra um valor e a cor dele; no fim, 84 e high", () => {
    const [slot] = schedule(1, 3000, "stagger");
    const mid = valueAt(slot.to * 0.21, slot, 84);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(84);
    expect(valueAt(slot.to, slot, 84)).toBe(84);
    expect(colorFor(valueAt(slot.to, slot, 84), colors)).toBe(colors.high);
    expect(colorFor(50, colors)).toBe(colors.mid);
  });

  it("em stagger, cada um começa quando o anterior chega à metade", () => {
    expect(schedule(3, 2000, "stagger")).toEqual([
      { from: 0, to: 2000 },
      { from: 1000, to: 3000 },
      { from: 2000, to: 4000 },
    ]);
    expect(schedule(2, 2000, "together")).toEqual([
      { from: 0, to: 2000 },
      { from: 0, to: 2000 },
    ]);
  });

  it("padrões e limites", () => {
    const parsed = Block.parse({ id: "blk_1", type: "percentages", format: "bars", items: [{ id: "itm_1", label: "A", value: 84 }] });
    expect(parsed).toMatchObject({ durationMs: 3000, start: "stagger", showCheck: true, lockButton: false, colors });
    expect(Block.safeParse({ ...parsed, items: [{ id: "itm_1", label: "A", value: 101 }] }).success).toBe(false);
  });

  const render = (lockButton: boolean) =>
    renderToStaticMarkup(
      createElement(BlocksView, {
        step: BlocksStep.parse({
          id: "b_page",
          type: "blocks",
          name: "B",
          blocks: [{ id: "blk_1", type: "percentages", format: "ring", lockButton, items: [{ id: "itm_1", label: "Programa antiedad", value: 84 }, { id: "itm_2", label: "Outro", value: 10 }] }],
        }),
        ctx: { steps: [], answers: {} },
        dispatch: () => {},
        isFirst: false,
        isLast: false,
        runtime: { locale: "pt", offers: [], embedded: true, purchasesEndpoint: null, track: (async () => undefined) as never, onLead: () => {} },
      }),
    );

  it("leitor de tela recebe só o valor final; círculo único mostra só o primeiro", () => {
    const html = render(false);
    expect(html).toContain('aria-label="Programa antiedad: 84%"');
    expect(html).not.toContain("Outro");
  });

  it("com lockButton, o botão começa desativado", () => {
    expect(render(true)).toMatch(/<button[^>]*disabled=""[^>]*>Continuar<\/button>/);
    expect(render(false)).not.toMatch(/<button[^>]*disabled=""/);
  });
});
