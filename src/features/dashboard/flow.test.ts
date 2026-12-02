import { describe, expect, it } from "vitest";
import { buildLane, chanceToBeBest, verdict } from "./flow";

const step = (id: string) => ({ id, name: id, type: "content" }) as never;

describe("buildLane", () => {
  it("monta as etapas, checkout e compra com totais", () => {
    const lane = buildLane({
      key: "A",
      label: "Quiz + VSL",
      versionNumber: 12,
      steps: [step("s1"), step("s2")],
      counts: [
        { type: "step_view", stepId: "s1", sessions: 100 },
        { type: "step_view", stepId: "s2", sessions: 40 },
        { type: "checkout_click", stepId: null, sessions: 10 },
      ],
      purchases: { count: 2, revenue: [{ currency: "USD", amount: 54 }] },
    });
    expect(lane.rows.map((r) => r.sessions)).toEqual([100, 40, 10, 2]);
    expect(lane).toMatchObject({ visitors: 100, checkouts: 10, purchases: 2 });
    expect(lane.rows[1].dropFromPrevious).toBe(0.6);
  });
});

describe("chanceToBeBest", () => {
  it("soma 1, é determinístico e favorece a melhor taxa", () => {
    const arms = [{ successes: 30, trials: 1000 }, { successes: 60, trials: 1000 }];
    const chances = chanceToBeBest(arms);
    expect(chances[0] + chances[1]).toBeCloseTo(1);
    expect(chances[1]).toBeGreaterThan(0.99);
    expect(chanceToBeBest(arms)).toEqual(chances);
  });

  it("sem dados divide perto de igual", () => {
    const [a, b] = chanceToBeBest([{ successes: 0, trials: 0 }, { successes: 0, trials: 0 }]);
    expect(Math.abs(a - b)).toBeLessThan(0.05);
  });
});

describe("verdict", () => {
  it("só declara vencedora com 95% e 7 dias", () => {
    expect(verdict(["A", "B"], [0.02, 0.98], 8, 50)).toEqual({ kind: "winner", key: "B" });
    expect(verdict(["A", "B"], [0.02, 0.98], 3, 50)).toMatchObject({ kind: "waiting" });
    expect(verdict(["A", "B"], [0.4, 0.6], 10, 50)).toMatchObject({ kind: "waiting" });
    expect(verdict(["A", "B"], [0.5, 0.5], 10, 0)).toMatchObject({ kind: "waiting" });
  });
});
