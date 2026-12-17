import { z } from "zod";
import { AnimatedMedia, ImageMedia, StepBase, Text } from "../shared/primitives";

export const loadingCoreShape = {
  messages: z
    .array(z.object({ text: Text.min(1), durationMs: z.number().int().min(300).max(10_000) }))
    .min(1)
    .max(10),
};

export const LoadingCore = z.object(loadingCoreShape);
export type LoadingCore = z.infer<typeof LoadingCore>;

export const LoadingStep = StepBase.extend({
  type: z.literal("loading"),
  // Imagem ou GIF acima do título (ex.: antes/depois, rosto com zonas marcadas).
  media: z.union([ImageMedia, AnimatedMedia]).optional(),
  title: Text.min(1),
  ...loadingCoreShape,
});
export type LoadingStep = z.infer<typeof LoadingStep>;
