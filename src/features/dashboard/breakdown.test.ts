import { describe, expect, it } from "vitest";
import type { Step } from "@/features/steps/schema";
import { buildBreakdown, cutLabel, parseCut, parseSegment, type BreakdownCount } from "./breakdown";

const steps = [{ id: "s1", type: "info", name: "Início", title: "Oi", ctaLabel: "Ir", hidden: false }] as Step[];
const row = (value: string, type: string, sessions: number, stepId: string | null = null): BreakdownCount => ({ value, type, stepId, sessions });

describe("buildBreakdown", () => {
  it("resume o funil de cada grupo e ordena por visitantes", () => {
    const rows = buildBreakdown("device", steps, [
      row("desktop", "step_view", 10, "s1"),
      row("mobile", "step_view", 40, "s1"),
      row("mobile", "checkout_click", 8),
      row("mobile", "lead", 12),
    ], null);
    expect(rows.map((r) => r.label)).toEqual(["Celular", "Computador"]);
    expect(rows[0]).toMatchObject({ visitors: 40, leads: 12, checkouts: 8, checkoutRate: 0.2, purchases: null });
    expect(rows[1]).toMatchObject({ visitors: 10, checkouts: 0, checkoutRate: 0 });
  });

  it("compras por valor quando o corte vem na compra", () => {
    const rows = buildBreakdown("utm_campaign", steps, [row("Camp A|123", "step_view", 5, "s1")], new Map([["Camp A|123", 2]]));
    expect(rows[0]).toMatchObject({ label: "Camp A", purchases: 2 });
  });

  it("junta os menores em Outros", () => {
    const counts = Array.from({ length: 15 }, (_, i) => row(`c${i}`, "step_view", 100 - i, "s1"));
    const rows = buildBreakdown("country", steps, counts, null);
    expect(rows).toHaveLength(12);
    expect(rows.at(-1)).toMatchObject({ label: "Outros (4)", visitors: 89 + 88 + 87 + 86 });
  });
});

describe("cutLabel e parseCut", () => {
  it("rótulos legíveis", () => {
    expect(cutLabel("ab_variant", "")).toBe("Sem teste");
    expect(cutLabel("country", "")).toBe("Não informado");
    expect(cutLabel("ab_variant", "B")).toBe("Variante B");
  });

  it("só aceita cortes conhecidos", () => {
    expect(parseCut("utm_content")).toBe("utm_content");
    expect(parseCut("foo")).toBeNull();
    expect(parseCut(["device"])).toBeNull();
  });
});

describe("parseSegment", () => {
  it("lê corte e grupo da URL", () => {
    expect(parseSegment({ cut: "device", seg: "mobile" })).toEqual({ cut: "device", value: "mobile" });
    expect(parseSegment({ cut: "country", seg: "" })).toEqual({ cut: "country", value: "" });
  });
  it("ignora corte inválido, grupo ausente e Outros", () => {
    expect(parseSegment({ cut: "foo", seg: "x" })).toBeNull();
    expect(parseSegment({ cut: "device" })).toBeNull();
    expect(parseSegment({ cut: "device", seg: "__outros" })).toBeNull();
  });
});
