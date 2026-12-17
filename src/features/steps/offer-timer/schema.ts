import { z } from "zod";
import { Id, StepBase, Text } from "../shared/primitives";

// Só publica se a oferta tiver promo com expiresAt futuro (publish-rules).
export const offerTimerCoreShape = {
  offerId: Id,
  expiredText: Text.min(1),
  ctaLabel: Text.min(1).default("Continuar"), // avança; se for o último step, vai ao checkout
};

export const OfferTimerCore = z.object(offerTimerCoreShape);
export type OfferTimerCore = z.infer<typeof OfferTimerCore>;

export const OfferTimerStep = StepBase.extend({
  type: z.literal("offerTimer"),
  title: Text.min(1),
  ...offerTimerCoreShape,
});
export type OfferTimerStep = z.infer<typeof OfferTimerStep>;
