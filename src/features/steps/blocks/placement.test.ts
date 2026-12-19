import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BlocksView, placementOf } from "./blocks-view";
import { Block, BlocksStep } from "./schema";

const step = (blocks: unknown[]) => BlocksStep.parse({ id: "s1abc", type: "blocks", name: "Etapa", hidden: false, blocks });
const runtime = { locale: "pt", offers: [], track: vi.fn(), onLead: vi.fn(), embedded: true } as never;
const render = (blocks: unknown[]) =>
  renderToStaticMarkup(createElement(BlocksView, { step: step(blocks), ctx: { steps: [], answers: {} }, dispatch: vi.fn(), isFirst: true, isLast: false, runtime }));

describe("posição do bloco na etapa", () => {
  it("lê a posição do estilo; imagem e espaço seguem a ordem", () => {
    expect(placementOf(Block.parse({ id: "t1abc", type: "title", text: "Oi", style: { position: { mode: "fim" } } }))).toBe("fim");
    expect(placementOf(Block.parse({ id: "t1abc", type: "title", text: "Oi" }))).toBe("fluxo");
    expect(placementOf(Block.parse({ id: "t1abc", type: "title", text: "Oi" }), { title: { position: { mode: "inicio" } } })).toBe("inicio");
  });

  it("No começo sobe antes dos outros; No fim vai para o grupo do fim", () => {
    const html = render([
      { id: "t1abc", type: "title", text: "Primeiro" },
      { id: "t2abc", type: "title", text: "Topo", style: { position: { mode: "inicio" } } },
      { id: "t3abc", type: "title", text: "Fundo", style: { position: { mode: "fim" } } },
    ]);
    expect(html.indexOf("Topo")).toBeLessThan(html.indexOf("Primeiro"));
    const end = html.indexOf('class="mt-auto grid pt-4"');
    expect(end).toBeGreaterThan(html.indexOf("Primeiro"));
    expect(html.indexOf("Fundo")).toBeGreaterThan(end);
  });
});

describe("conteúdo na tela", () => {
  const html = (verticalAlign?: string) =>
    renderToStaticMarkup(
      createElement(BlocksView, {
        step: BlocksStep.parse({ id: "s1abc", type: "blocks", name: "Etapa", hidden: false, verticalAlign, blocks: [{ id: "t1abc", type: "title", text: "Oi" }] }),
        ctx: { steps: [], answers: {} },
        dispatch: vi.fn(),
        isFirst: true,
        isLast: false,
        runtime,
      }),
    );
  it("topo (sem valor), centro e base", () => {
    expect(html()).toContain('class="relative grid gap-4"');
    expect(html("center")).toContain('class="relative grid gap-4 my-auto content-center"');
    expect(html("bottom")).toContain('class="relative grid gap-4 mt-auto content-end"');
    expect(() => html("meio")).toThrow();
  });
});
