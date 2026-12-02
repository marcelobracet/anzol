import { describe, expect, it } from "vitest";
import { compactRows } from "./flow";
import type { FunnelRow } from "./funnel";

const row = (key: string, sessions: number, drop: number): FunnelRow => ({ key, label: key, sessions, fromStart: sessions / 100, dropFromPrevious: drop });

describe("compactRows", () => {
  it("recolhe etapas sem queda grande e mantém quedas, checkout e compra", () => {
    const rows = [row("s1", 100, 0), row("s2", 98, 0.02), row("s3", 97, 0.01), row("s4", 50, 0.48), row("s5", 49, 0.02), row("checkout", 10, 0.8), row("purchase", 2, 0.8)];
    const out = compactRows(rows);
    expect(out.map((r) => r.label)).toEqual(["1. s1", "2–3. 2 etapas sem queda", "4. s4", "5. s5", "checkout", "purchase"]);
    expect(out[1]).toMatchObject({ sessions: 97, dropFromPrevious: 0.03 });
  });

  it("não muda nada quando toda etapa tem queda grande", () => {
    const rows = [row("s1", 100, 0), row("s2", 50, 0.5)];
    expect(compactRows(rows).map((r) => r.key)).toEqual(["s1", "s2"]);
  });
});
