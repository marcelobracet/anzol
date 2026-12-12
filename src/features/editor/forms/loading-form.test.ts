import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoadingStep } from "@/features/steps/loading/schema";
import { LoadingForm } from "./loading-form";

const step = (indicator?: string) =>
  LoadingStep.parse({
    id: "load_1",
    type: "loading",
    name: "Carregando",
    title: "Criando seu plano",
    messages: [{ text: "Analisando…", durationMs: 1400 }],
    ...(indicator ? { indicator } : {}),
  });

const render = (s: LoadingStep) => renderToStaticMarkup(createElement(LoadingForm, { step: s, onChange: () => {}, offers: [] }));

describe("LoadingForm", () => {
  it("oferece os estilos de indicador com Barra selecionada por padrão", () => {
    const html = render(step());
    expect(html).toContain("Estilo do indicador");
    for (const label of ["Barra", "Circular", "Só porcentagem", "Spinner"]) expect(html).toContain(label);
    expect(html).toMatch(/<option value="bar" selected="">Barra<\/option>/);
  });

  it("marca o estilo salvo no documento", () => {
    expect(render(step("circle"))).toMatch(/<option value="circle" selected="">Circular<\/option>/);
  });
});
