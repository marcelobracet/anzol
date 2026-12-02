import { describe, expect, it } from "vitest";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { QuizDocument } from "@/features/quiz/document/schema";
import { GA4_ID, toGa4Event } from "./ga4-events";

const step = { id: "q1", type: "question", index: 2 } as const;

describe("ID do GA4 no documento", () => {
  it("aceita G-XXXX e recusa outro formato", () => {
    expect(GA4_ID.safeParse("G-ABC123XYZ9").success).toBe(true);
    expect(GA4_ID.safeParse("UA-1234-1").success).toBe(false);
    expect(GA4_ID.safeParse("g-abc").success).toBe(false);
  });

  it("documento antigo continua válido sem o campo", () => {
    const doc = QuizDocument.parse(fullDocumentInput());
    expect(doc.tracking.ga4MeasurementId).toBeUndefined();
    const withGa = QuizDocument.parse({ ...fullDocumentInput(), tracking: { ga4MeasurementId: "G-ABC123XYZ9" } });
    expect(withGa.tracking.ga4MeasurementId).toBe("G-ABC123XYZ9");
  });
});

describe("toGa4Event", () => {
  it("cada step vira um passo numerado do funil", () => {
    expect(toGa4Event("step_view", step)).toEqual({ name: "step_view", params: { step_id: "q1", step_type: "question", funnel_step: 3 } });
  });

  it("usa os eventos recomendados do GA4 para lead e checkout", () => {
    expect(toGa4Event("lead", step)?.name).toBe("generate_lead");
    expect(toGa4Event("checkout_click", step)?.name).toBe("begin_checkout");
  });

  it("nunca leva dados do lead (nome, e-mail, telefone)", () => {
    const event = toGa4Event("lead", step, { lead: { name: "Ana", email: "ana@x.com", phone: "+5521999999999", consented: true } });
    expect(JSON.stringify(event)).not.toMatch(/Ana|ana@x\.com|9999/);
  });

  it("retenção da VSL e respostas levam só números e ids", () => {
    expect(toGa4Event("vsl_progress", step, { videoSecond: 150 })).toEqual({
      name: "vsl_progress",
      params: { step_id: "q1", step_type: "question", funnel_step: 3, video_second: 150 },
    });
    expect(toGa4Event("answer", step, { optionIds: ["a", "b"] })?.params).toMatchObject({ option_ids: "a,b", option_count: 2 });
  });

  it("sem step conhecido ainda manda o evento", () => {
    expect(toGa4Event("quiz_start", undefined)).toEqual({ name: "quiz_start", params: {} });
  });
});
