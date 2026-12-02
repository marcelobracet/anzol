import { z } from "zod";
import type { TrackType } from "./event-types";

// GA4 recebe os mesmos eventos do funil interno, com nomes do GA4 e sem dado pessoal
// (o lead vai para o banco e para a CAPI com hash; para o GA, só "gerou lead").
export const GA4_ID = z.string().regex(/^G-[A-Z0-9]{4,16}$/, "ID do GA4: G-XXXXXXXXXX");

export type Ga4Step = { id: string; type: string; index: number };
export type Ga4Extra = { videoSecond?: number; optionIds?: readonly string[]; lead?: unknown };
export type Ga4Event = { name: string; params: Record<string, string | number> };

const NAMES: Record<TrackType, string> = {
  quiz_start: "quiz_start",
  step_view: "step_view",
  vsl_view: "vsl_view",
  vsl_progress: "vsl_progress",
  answer: "quiz_answer",
  lead: "generate_lead", // recomendado do GA4
  checkout_click: "begin_checkout", // recomendado do GA4
};

export function toGa4Event(type: TrackType, step: Ga4Step | undefined, extra: Ga4Extra = {}): Ga4Event {
  const params: Record<string, string | number> = step
    ? { step_id: step.id, step_type: step.type, funnel_step: step.index + 1 }
    : {};
  if (type === "vsl_progress" && extra.videoSecond !== undefined) params.video_second = extra.videoSecond;
  if (type === "answer" && extra.optionIds?.length) {
    params.option_ids = extra.optionIds.join(",").slice(0, 100);
    params.option_count = extra.optionIds.length;
  }
  return { name: NAMES[type], params };
}
