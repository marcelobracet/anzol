import { z } from "zod";
import { VARIANT_KEYS } from "./assign";

export const ExperimentVariant = z.object({
  key: z.enum(VARIANT_KEYS),
  versionId: z.uuid(),
  weight: z.number().int().min(1).max(100),
  label: z.string().trim().min(1, "Dê um nome à variante").max(60),
});
export type ExperimentVariant = z.infer<typeof ExperimentVariant>;

export const ExperimentInput = z
  .object({
    name: z.string().trim().min(1, "Dê um nome ao teste").max(120),
    variants: z.array(ExperimentVariant).min(2, "Escolha pelo menos 2 versões").max(3),
  })
  .superRefine((input, ctx) => {
    const versions = input.variants.map((v) => v.versionId);
    if (new Set(versions).size !== versions.length) {
      ctx.addIssue({ code: "custom", message: "Cada variante precisa de uma versão diferente", path: ["variants"] });
    }
    const keys = input.variants.map((v) => v.key);
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({ code: "custom", message: "Variantes repetidas", path: ["variants"] });
    }
  });
export type ExperimentInput = z.infer<typeof ExperimentInput>;

export type Experiment = ExperimentInput & {
  id: string;
  quizId: string;
  status: "running" | "stopped";
  startedAt: string;
  stoppedAt: string | null;
  winnerVersionId: string | null;
};
