import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { duplicateStep, removeStep } from "@/features/editor/document-ops";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { QuizDocument } from "@/features/quiz/document/schema";
import { PreloadLayer, PreloadScript } from "./components/preload-layer";
import { QuizPlayer } from "./components/quiz-player";
import { progressParts, sectionAt, topOrder, topVisible } from "./top-layout";

const info = (id: string, section?: string) => ({ id, type: "info", name: id, title: id, ctaLabel: "Ir", ...(section ? { section } : {}) });
const doc = (settings: Record<string, unknown> = {}, steps?: unknown[]) => {
  const base = fullDocumentInput() as Record<string, unknown>;
  return QuizDocument.parse({ ...base, ...(steps ? { steps } : {}), settings: { showProgress: true, allowBack: true, mode: "quiz", ...settings } });
};
const play = (d: QuizDocument, stepId: string) => renderToStaticMarkup(createElement(QuizPlayer, { document: d, locale: "pt", initialStepId: stepId, embedded: true }));

describe("seções e barra em partes", () => {
  // 6 etapas: "Objetivos" na 1 e "Rotina" na 4.
  const steps = [info("st_1", "Objetivos"), info("st_2"), info("st_3"), info("st_4", "Rotina"), info("st_5"), info("st_6")];
  const parsed = doc({}, steps).steps;

  it("a seção vale até a próxima com outro nome", () => {
    expect(sectionAt(parsed, 2)).toBe("Objetivos");
    expect(sectionAt(parsed, 4)).toBe("Rotina");
  });

  it("na 5ª etapa: duas partes, a primeira cheia e a segunda em 2/3", () => {
    expect(progressParts(parsed, 4)).toEqual([
      { name: "Objetivos", fill: 1 },
      { name: "Rotina", fill: 2 / 3 },
    ]);
  });

  it("o topo mostra o nome da seção e a barra em partes", () => {
    const d = doc({ top: [{ type: "back", center: "auto" }, { type: "progress", shape: "auto" }] }, steps);
    const html = play(d, "st_5");
    expect(html).toContain("Rotina");
    expect(html).toContain("width:67%");
  });
});

describe("topo compartilhado", () => {
  it("sem top: voltar e progresso entram com a aparência de hoje; com top, na ordem da lista", () => {
    expect(topOrder([]).map((t) => t.type)).toEqual(["back", "progress"]);
    expect(topOrder([{ type: "progress", shape: "continuous" }, { type: "back", center: "logo" }]).map((t) => t.type)).toEqual(["progress", "back"]);
  });

  it("showProgress desligado apaga a barra mesmo com progress no top", () => {
    const d = doc({ showProgress: false, top: [{ type: "progress", shape: "continuous" }] });
    expect(topVisible(d.settings.top![0], { step: d.steps[1], steps: d.steps, showProgress: false, allowBack: true, vslPage: false })).toBe(false);
  });

  it("aviso com except: some só na etapa marcada; etapa nova mostra", () => {
    const d = doc({ top: [{ type: "notice", enabled: true, messages: ["Frete grátis"], showLogo: false, sticky: true, scope: { mode: "except", stepIds: ["info_1"] } }] });
    const ids = d.steps.map((s) => s.id);
    const at = ids.indexOf("info_1");
    expect(play(d, ids[at - 1])).toContain("Frete grátis");
    expect(play(d, "info_1")).not.toContain("Frete grátis");
    expect(play(d, ids[at + 1])).toContain("Frete grátis");
  });

  it("dois avisos: o leitor de tela recebe os dois uma vez", () => {
    const d = doc({ top: [{ type: "notice", enabled: true, messages: ["Um", "Dois"], showLogo: false, rating: "4,8", sticky: false }] });
    const html = play(d, d.steps[0].id);
    expect(html).toContain('<span class="sr-only">Um. Dois</span>');
    expect(html).toContain("4,8");
  });

  it("um de cada tipo no topo", () => {
    expect(QuizDocument.safeParse({ ...(fullDocumentInput() as object), settings: { top: [{ type: "back", center: "auto" }, { type: "back", center: "logo" }] } }).success).toBe(false);
  });

  it("apagar etapa limpa o id do escopo; duplicar põe a cópia na mesma lista", () => {
    const d = doc({ top: [{ type: "back", center: "auto", scope: { mode: "only", stepIds: ["info_1"] } }] });
    const dup = duplicateStep(d, "info_1");
    const scope = dup.doc.settings.top![0].scope;
    expect(scope?.mode !== "all" && scope?.stepIds).toEqual(["info_1", dup.id]);
    const removed = removeStep(dup.doc, "info_1").settings.top![0].scope;
    expect(removed?.mode !== "all" && removed?.stepIds).toEqual([dup.id]);
  });
});

describe("preload", () => {
  const theme = QuizDocument.parse(fullDocumentInput()).theme;
  it("desligado ou ausente: nem camada nem script", () => {
    expect(renderToStaticMarkup(createElement(PreloadLayer, { preload: undefined, theme }))).toBe("");
    expect(renderToStaticMarkup(createElement(PreloadScript, { preload: { enabled: false, animation: "none" } }))).toBe("");
  });

  it("ligado: camada com o nome e script que só muda um atributo", () => {
    const preload = { enabled: true, animation: "pulse" as const, name: "Meu app", background: "#112233" };
    const layer = renderToStaticMarkup(createElement(PreloadLayer, { preload, theme }));
    expect(layer).toContain('id="q-preload"');
    expect(layer).toContain("Meu app");
    expect(layer).toContain("background:#112233");
    expect(renderToStaticMarkup(createElement(PreloadScript, { preload }))).toContain('setAttribute("data-ready","1")');
  });
});
