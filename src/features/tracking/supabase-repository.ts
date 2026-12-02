import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TrackingRepository } from "./repository";

const UNIQUE_VIOLATION = "23505";

export function createSupabaseTrackingRepository(db: SupabaseClient): TrackingRepository {
  return {
    async insertEvent(event) {
      const { error } = await db.from("events").insert({
        event_id: event.eventId,
        quiz_id: event.quizId,
        version_id: event.versionId,
        session_id: event.sessionId,
        step_id: event.stepId,
        type: event.type,
        video_second: event.videoSecond,
        utm: event.utm,
        visitor_id: event.visitorId,
        device: event.device,
        country: event.country,
        referrer: event.referrer,
        fbclid: event.fbclid,
        ab_variant: event.abVariant,
        // Só no evento answer: os demais continuam gravando mesmo antes da migração 0006.
        ...(event.optionIds ? { option_ids: event.optionIds } : {}),
      });
      if (error?.code === UNIQUE_VIOLATION) return false; // retry do mesmo event_id
      if (error) throw new Error(`Supabase events: ${error.message}`);
      return true;
    },
    async insertLead(lead) {
      const { error } = await db.from("leads").insert({
        quiz_id: lead.quizId,
        session_id: lead.sessionId,
        name: lead.name,
        email: lead.email,
        phone_e164: lead.phoneE164,
        utm: lead.utm,
        consent_at: lead.consentAt,
      });
      if (error) throw new Error(`Supabase leads: ${error.message}`);
    },
    async saveCheckoutSession(session) {
      const { error } = await db.from("checkout_sessions").upsert(
        {
          xcod: session.xcod,
          quiz_id: session.quizId,
          version_id: session.versionId,
          pixel_id: session.pixelId,
          capi_allowed: session.capiAllowed,
          fbp: session.fbp,
          fbc: session.fbc,
          ip: session.ip,
          user_agent: session.userAgent,
          country: session.country,
          source_url: session.sourceUrl,
          utm: session.utm,
          visitor_id: session.visitorId,
          ab_variant: session.abVariant,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "xcod" },
      );
      if (error) throw new Error(`Supabase checkout_sessions: ${error.message}`);
    },
  };
}
