import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StepViewProps } from "../step-view-props";
import { LoadingView } from "./loading-view";
import { LoadingStep } from "./schema";

const base = {
  id: "load_1",
  type: "loading",
  name: "Carregando",
  title: "Criando seu programa",
  messages: [{ text: "Analisando respostas…", durationMs: 1200 }],
};

const render = (extra: Record<string, unknown> = {}) => {
  const props = {
    step: LoadingStep.parse({ ...base, ...extra }),
    ctx: { steps: [], answers: {} },
    dispatch: () => {},
    isFirst: false,
    isLast: false,
    runtime: {},
  } as unknown as StepViewProps<LoadingStep>;
  return renderToStaticMarkup(createElement(LoadingView, props));
};

describe("LoadingStep schema", () => {
  it("documentos antigos sem indicador viram barra", () => {
    expect(LoadingStep.parse(base).indicator).toBe("bar");
  });

  it("aceita os estilos conhecidos e rejeita outros", () => {
    for (const indicator of ["bar", "circle", "percent", "spinner"]) {
      expect(LoadingStep.parse({ ...base, indicator }).indicator).toBe(indicator);
    }
    expect(LoadingStep.safeParse({ ...base, indicator: "donut" }).success).toBe(false);
  });
});

describe("LoadingView", () => {
  it("barra (padrão) desenha a faixa horizontal com a porcentagem", () => {
    const html = render();
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('data-indicator="bar"');
    expect(html).toContain("width:0%");
    expect(html).toContain("0%");
    expect(html).toContain("Analisando respostas…");
  });

  it("circular desenha o anel com a porcentagem no centro e a mensagem embaixo", () => {
    const html = render({ indicator: "circle" });
    expect(html).toContain('data-indicator="circle"');
    expect(html.match(/<circle/g)).toHaveLength(2);
    expect(html).toContain("stroke-dashoffset");
    expect(html).not.toContain("width:0%");
    expect(html.indexOf("<svg")).toBeLessThan(html.indexOf("Analisando respostas…"));
  });

  it("só porcentagem mostra o número sem barra nem anel", () => {
    const html = render({ indicator: "percent" });
    expect(html).toContain('data-indicator="percent"');
    expect(html).toContain('role="progressbar"');
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("width:0%");
  });

  it("spinner gira sem mostrar porcentagem", () => {
    const html = render({ indicator: "spinner" });
    expect(html).toContain('data-indicator="spinner"');
    expect(html).toContain("animate-spin");
    expect(html).not.toMatch(/>0%</);
  });
});
