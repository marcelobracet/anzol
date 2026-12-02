// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { ga4Send, loadGa4, newScrollMilestones, watchPage } from "./ga4";

const calls = () => (window.dataLayer ?? []).map((a) => Array.from(a as ArrayLike<unknown>));

describe("GA4 no navegador", () => {
  it("configura uma vez, com o slug do quiz, e envia eventos depois do config", () => {
    loadGa4("G-TESTE1234", { quiz_slug: "pequenos" });
    loadGa4("G-TESTE1234", { quiz_slug: "pequenos" }); // segunda chamada não duplica
    ga4Send({ name: "step_view", params: { funnel_step: 1 } });
    expect(calls().map((c) => (c[0] === "event" ? c[1] : c[0]))).toEqual(["js", "config", "step_view"]);
    expect(calls()[1]).toEqual(["config", "G-TESTE1234", { quiz_slug: "pequenos" }]);
    expect(document.querySelectorAll('script[src*="googletagmanager.com/gtag/js?id=G-TESTE1234"]')).toHaveLength(1);
  });
});

describe("newScrollMilestones", () => {
  it("devolve só marcos novos já alcançados", () => {
    expect(newScrollMilestones(new Set(), 30)).toEqual([25]);
    expect(newScrollMilestones(new Set([25]), 80)).toEqual([50, 75]);
    expect(newScrollMilestones(new Set([25, 50, 75, 100]), 100)).toEqual([]);
  });
});

describe("watchPage", () => {
  it("erro de JavaScript vira app_error sem e-mail na mensagem", () => {
    const sent: unknown[] = [];
    const stop = watchPage((e) => sent.push(e));
    window.dispatchEvent(new ErrorEvent("error", { message: "falha ao salvar ana@exemplo.com" }));
    stop();
    expect(sent).toEqual([{ name: "app_error", params: { error_source: "window", error_message: "falha ao salvar [email]" } }]);
  });
});
