import { describe, expect, it } from "vitest";
import { fullDocumentInput } from "./fixtures";
import { validateForPublish } from "./publish-rules";
import { QuizDocument } from "./schema";

const NOW = new Date("2026-11-04T12:00:00Z");
const build = (mutate: (input: ReturnType<typeof fullDocumentInput>) => void = () => {}) => {
  const input = fullDocumentInput();
  mutate(input);
  return QuizDocument.parse(input);
};
const codes = (doc: QuizDocument) => validateForPublish(doc, NOW).map((i) => i.code);

describe("validateForPublish", () => {
  it("documento completo e correto não tem pendências", () => {
    expect(validateForPublish(build(), NOW)).toEqual([]);
  });

  it("bloqueia depoimento sem consentimento confirmado", () => {
    const doc = build((d) => {
      (d.steps[2] as { items: { consentConfirmed: boolean }[] }).items[0].consentConfirmed = false;
    });
    expect(validateForPublish(doc, NOW)).toContainEqual({
      code: "social-proof-consent",
      stepId: "proof_1",
      message: "Depoimento dep_1 sem consentimento confirmado",
    });
  });

  it("bloqueia offerTimer ligado a oferta sem promoção", () => {
    const doc = build((d) => {
      delete (d.offers[0] as { promo?: unknown }).promo;
    });
    expect(codes(doc)).toContain("offer-timer-without-expiry");
  });

  it("bloqueia offerTimer com promoção já expirada", () => {
    const doc = build((d) => {
      d.offers[0].promo!.expiresAt = "2026-11-01T00:00:00Z";
    });
    expect(codes(doc)).toContain("offer-timer-expired");
  });

  it("ignora steps ocultos nas regras", () => {
    const doc = build((d) => {
      (d.steps[2] as { hidden?: boolean; items: { consentConfirmed: boolean }[] }).hidden = true;
      (d.steps[2] as { items: { consentConfirmed: boolean }[] }).items[0].consentConfirmed = false;
    });
    expect(codes(doc)).not.toContain("social-proof-consent");
  });

  it("timer com prazo como último step é válido (leva ao checkout)", () => {
    const doc = build((d) => {
      d.steps = d.steps.filter((s) => s.type !== "vsl" && s.type !== "result");
    });
    expect(doc.steps.at(-1)?.type).toBe("offerTimer");
    expect(codes(doc)).not.toContain("invalid-final-step");
  });

  it("exige que o último step visível seja result, vsl ou offerTimer", () => {
    const doc = build((d) => {
      d.steps = d.steps.filter((s) => s.type !== "vsl" && s.type !== "result" && s.type !== "offerTimer");
    });
    expect(codes(doc)).toContain("invalid-final-step");
  });

  it("exige ao menos um step visível", () => {
    const doc = build((d) => {
      for (const s of d.steps as { hidden?: boolean }[]) s.hidden = true;
    });
    expect(codes(doc)).toEqual(["no-visible-steps"]);
  });

  it("modo só VSL exige um step VSL visível", () => {
    const input = fullDocumentInput();
    Object.assign(input.settings, { mode: "vsl" });
    input.steps = input.steps.filter((s) => s.type !== "vsl");
    const issues = validateForPublish(QuizDocument.parse(input));
    expect(issues.map((i) => i.code)).toContain("vsl-mode-without-vsl");
  });

  it("modo só VSL ignora a regra do último step", () => {
    const input = fullDocumentInput();
    Object.assign(input.settings, { mode: "vsl" });
    input.steps.push({ id: "info_end", type: "info", name: "Fim", title: "Fim", ctaLabel: "Ok" } as unknown as (typeof input.steps)[number]);
    expect(validateForPublish(QuizDocument.parse(input))).toEqual([]);
  });

  describe("marcações do playbook", () => {
    const rename = (index: number, name: string) => build((d) => {
      d.steps[index].name = name;
    });

    it("bloqueia etapa com [IMG: ...], [TROCAR] ou [SEM EQUIVALENTE: ...] no nome", () => {
      for (const [marker, what] of [
        ["[IMG: 03-mulher-sorrindo]", "falta a imagem “03-mulher-sorrindo”"],
        ["[TROCAR]", "falta trocar o conteúdo copiado"],
        ["[SEM EQUIVALENTE: lottie]", "falta adaptar “lottie”, que o Anzol não copia"],
      ]) {
        expect(validateForPublish(rename(0, `${marker} Idade`), NOW)).toContainEqual({
          code: "playbook-marker",
          stepId: "q_age",
          message: `Etapa 1: ${what}. Depois de resolver, apague ${marker} do nome da etapa.`,
        });
      }
    });

    it("não diferencia maiúsculas", () => {
      expect(codes(rename(0, "[trocar] Idade"))).toContain("playbook-marker");
    });

    it("vale também para etapa oculta", () => {
      const doc = build((d) => {
        d.steps[0].name = "[SEM EQUIVALENTE: ramo de \"Sim\"] Idade";
        (d.steps[0] as { hidden?: boolean }).hidden = true;
      });
      expect(codes(doc)).toContain("playbook-marker");
    });

    it("colchete comum no nome não trava", () => {
      expect(codes(rename(0, "Idade [v2]"))).toEqual([]);
    });
  });
});
