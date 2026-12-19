import { z } from "zod";
import { BlockStyle } from "@/features/steps/blocks/style";
import { Hex, Id, ImageMedia, Text } from "@/features/steps/shared/primitives";

// Em quais etapas um elemento do topo aparece. Id de etapa que não existe mais é ignorado.
export const TopScope = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("all") }),
  z.object({ mode: z.literal("except"), stepIds: z.array(Id).max(60) }),
  z.object({ mode: z.literal("only"), stepIds: z.array(Id).max(60) }),
]);
export type TopScope = z.infer<typeof TopScope>;

export const TopBlock = z.discriminatedUnion("type", [
  // Barra de avisos: um ou dois textos que alternam, com logo e nota opcionais.
  z.object({
    type: z.literal("notice"),
    enabled: z.boolean(),
    messages: z.array(Text.min(1).max(80)).min(1).max(2),
    showLogo: z.boolean(),
    rating: z.string().trim().min(1).max(8).optional(), // "4,8"
    sticky: z.boolean(),
    scope: TopScope.optional(),
    style: BlockStyle.optional(),
  }),
  // Linha do voltar, com logo ou nome da seção no meio.
  z.object({ type: z.literal("back"), center: z.enum(["auto", "logo", "section", "none"]), scope: TopScope.optional(), style: BlockStyle.optional() }),
  z.object({ type: z.literal("progress"), shape: z.enum(["auto", "continuous", "segments"]), scope: TopScope.optional(), style: BlockStyle.optional() }),
]);
export type TopBlock = z.infer<typeof TopBlock>;

export const Top = z
  .array(TopBlock)
  .max(3)
  .refine((items) => new Set(items.map((i) => i.type)).size === items.length, "Um de cada tipo no topo");

// Camada com a logo enquanto a primeira tela carrega. Nunca segura a página: some em até 1,2 s.
export const Preload = z.object({
  enabled: z.boolean(),
  background: Hex.optional(), // sem valor: fundo do tema
  logo: ImageMedia.optional(), // sem valor: logo do tema
  name: Text.max(40).optional(), // nome do app embaixo da logo
  animation: z.enum(["pulse", "spin", "none"]),
});
export type Preload = z.infer<typeof Preload>;

export const inScope = (scope: TopScope | undefined, stepId: string): boolean =>
  !scope || scope.mode === "all" || (scope.mode === "except" ? !scope.stepIds.includes(stepId) : scope.stepIds.includes(stepId));
