import type { TrackingRepository } from "./repository";
import type { CheckoutSession, StoredEvent, StoredLead } from "./track-service";

// Para dev sem banco e testes. Expõe as listas para inspeção.
export function createInMemoryTrackingRepository(): TrackingRepository & {
  events: StoredEvent[];
  leads: StoredLead[];
  checkoutSessions: Map<string, CheckoutSession>;
} {
  const events: StoredEvent[] = [];
  const leads: StoredLead[] = [];
  const checkoutSessions = new Map<string, CheckoutSession>();
  return {
    events,
    leads,
    checkoutSessions,
    async insertEvent(event) {
      if (events.some((e) => e.eventId === event.eventId)) return false;
      events.push(event);
      return true;
    },
    async insertLead(lead) {
      leads.push(lead);
    },
    async saveCheckoutSession(session) {
      checkoutSessions.set(session.xcod, session);
    },
  };
}
