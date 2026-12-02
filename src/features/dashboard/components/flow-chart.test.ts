import { describe, expect, it } from "vitest";
import { chartLabel } from "./flow-chart";

describe("chartLabel", () => {
  it("tira anotações entre colchetes", () => {
    expect(chartLabel("Abertura (loader) [IMG: antes/depois Dia 1 → Dia 28]")).toBe("Abertura (loader)");
    expect(chartLabel("Rugas [IMG nas 4 op")).toBe("Rugas");
    expect(chartLabel("Idade")).toBe("Idade");
  });
  it("mantém o nome se só houver colchetes", () => {
    expect(chartLabel("[IMG]")).toBe("[IMG]");
  });
});
