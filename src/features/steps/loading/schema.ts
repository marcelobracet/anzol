import { z } from "zod";
import { AnimatedMedia, ImageMedia, StepBase, Text } from "../shared/primitives";

// Estilo do indicador de progresso. Opcional: documentos antigos continuam como barra.
export const LOADING_INDICATORS = ["bar", "circle", "percent", "spinner"] as const;
export const LoadingIndicator = z.enum(LOADING_INDICATORS);
export type LoadingIndicator = z.infer<typeof LoadingIndicator>;

export const LoadingStep = StepBase.extend({
  type: z.literal("loading"),
  // Imagem ou GIF acima do título (ex.: antes/depois, rosto com zonas marcadas).
  media: z.union([ImageMedia, AnimatedMedia]).optional(),
  title: Text.min(1),
  indicator: LoadingIndicator.default("bar"),
  messages: z
    .array(z.object({ text: Text.min(1), durationMs: z.number().int().min(300).max(10_000) }))
    .min(1)
    .max(10),
});
export type LoadingStep = z.infer<typeof LoadingStep>;
