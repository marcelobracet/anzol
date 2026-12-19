import type { PublishedQuiz } from "@/features/runtime/published-source";
import type { LeadFormCore } from "@/features/steps/lead-form/schema";
import { interactiveOf, optionsOf, videoOf } from "@/features/steps/interactive";
import { isMilestone } from "@/features/steps/vsl/milestones";
import { buildCapiEvent, type CapiEvent } from "./capi";
import { consentRequired } from "./consent";
import { META_EVENT, TrackRequest } from "./event-types";
import { defaultPhoneCountry, normalizeLead, type LeadErrors, type NormalizedLead } from "./lead";
import { deviceOf, type Device } from "./request-meta";

export type StoredEvent = {
  eventId: string;
  quizId: string;
  versionId: string;
  sessionId: string;
  stepId: string | null;
  type: TrackRequest["type"];
  videoSecond: number | null; // só em vsl_progress
  optionIds: string[] | null; // só em answer
  utm: TrackRequest["utm"];
  visitorId: string | null;
  device: Device | null;
  country: string | null;
  referrer: string | null; // só no quiz_start
  fbclid: string | null; // só no quiz_start
  abVariant: string | null; // chave da variante quando há teste A/B rodando
};
export type StoredLead = {
  quizId: string;
  sessionId: string;
  name: string | null;
  email: string | null;
  phoneE164: string | null;
  utm: TrackRequest["utm"];
  consentAt: string | null;
};

// Navegação de quem clicou no checkout, guardada pelo xcod (= sessionId) para casar a compra do webhook.
export type CheckoutSession = {
  xcod: string;
  quizId: string;
  versionId: string;
  pixelId: string | null;
  capiAllowed: boolean;
  fbp: string | null;
  fbc: string | null;
  ip: string | null;
  userAgent: string | null;
  country: string | null;
  sourceUrl: string;
  utm: TrackRequest["utm"];
  visitorId: string | null;
  abVariant: string | null;
};

export type TrackDeps = {
  loadQuiz: (host: string, slug: string | null, versionId?: string) => Promise<PublishedQuiz | null>;
  repo: {
    /** false quando o event_id já existe (retry): nada mais é feito. */
    insertEvent: (event: StoredEvent) => Promise<boolean>;
    insertLead: (lead: StoredLead) => Promise<void>;
    /** Insere ou atualiza (último clique vale) a navegação da sessão. */
    saveCheckoutSession: (session: CheckoutSession) => Promise<void>;
  };
  sendCapi: (pixelId: string, event: CapiEvent) => Promise<void>;
  capiToken?: string;
  now: () => Date;
};

export type TrackInput = { body: unknown; host: string; ip?: string; userAgent?: string; country: string | null; visitorId?: string };
type CapiOutcome = "sent" | "skipped" | "failed";
export type TrackResult =
  | { success: true; data: { stored: boolean; capi: CapiOutcome } }
  | { success: false; status: 400 | 404 | 422; error: string; fieldErrors?: LeadErrors };

const invalid = (error: string): TrackResult => ({ success: false, status: 400, error });

function validateLead(request: TrackRequest, step: LeadFormCore, locale: string): TrackResult | NormalizedLead {
  if (!request.lead) return { success: false, status: 422, error: "Dados do lead ausentes" };
  if (step.consent && !request.lead.consented) return { success: false, status: 422, error: "Aceite obrigatório" };
  const country = step.fields.phone.defaultCountry ?? defaultPhoneCountry(locale);
  const lead = normalizeLead(request.lead, step.fields, country);
  return lead.success ? lead.data : { success: false, status: 422, error: "Dados inválidos", fieldErrors: lead.errors };
}

function metaAllowed(request: TrackRequest, quiz: PublishedQuiz, input: TrackInput): boolean {
  return !consentRequired({ locale: quiz.locale, country: input.country }) || request.consent === "granted";
}

export function createTrackService(deps: TrackDeps) {
  async function forwardToMeta(request: TrackRequest, quiz: PublishedQuiz, input: TrackInput, lead?: NormalizedLead): Promise<CapiOutcome> {
    const eventName = META_EVENT[request.type];
    const pixelId = quiz.document.tracking.metaPixelId;
    if (!eventName || !pixelId || !deps.capiToken || !metaAllowed(request, quiz, input)) return "skipped";
    const event = buildCapiEvent({
      eventName,
      eventId: request.eventId,
      eventTime: Math.floor(deps.now().getTime() / 1000),
      sourceUrl: request.pageUrl,
      ip: input.ip,
      userAgent: input.userAgent,
      fbp: request.fbp,
      fbc: request.fbc,
      country: input.country ?? undefined,
      lead,
      externalId: input.visitorId,
      custom: quiz.variant ? { ab_variant: quiz.variant.key } : undefined,
    });
    try {
      await deps.sendCapi(pixelId, event);
      return "sent";
    } catch (error) {
      console.error("[capi] falha ao enviar evento", { eventId: request.eventId, type: request.type, error: String(error) });
      return "failed";
    }
  }

  return {
    async track(input: TrackInput): Promise<TrackResult> {
      const parsed = TrackRequest.safeParse(input.body);
      if (!parsed.success) return invalid("Evento inválido");
      const request = parsed.data;

      const quiz = await deps.loadQuiz(input.host, request.slug, request.versionId);
      if (!quiz) return { success: false, status: 404, error: "Quiz não encontrado" };
      const step = request.stepId ? quiz.document.steps.find((s) => s.id === request.stepId) : undefined;
      if (request.stepId && !step) return invalid("Step inexistente");

      if (request.type === "vsl_progress") {
        if (!step || !videoOf(step)) return invalid("Progresso fora de um step VSL");
        if (request.videoSecond === undefined || !isMilestone(request.videoSecond)) return invalid("Segundo do vídeo inválido");
      }

      if (request.type === "answer") {
        const question = step && optionsOf(step);
        if (!question) return invalid("Resposta fora de uma pergunta");
        const valid = new Set(question.options.map((o) => o.id));
        if (!request.optionIds?.length || !request.optionIds.every((id) => valid.has(id))) return invalid("Opção inválida");
      }

      let lead: NormalizedLead | undefined;
      if (request.type === "lead") {
        const form = step && interactiveOf(step);
        if (form?.kind !== "leadForm") return invalid("Lead fora de um formulário");
        const result = validateLead(request, form.core, quiz.locale);
        if ("success" in result) return result;
        lead = result;
      }

      const stored = await deps.repo.insertEvent({
        eventId: request.eventId,
        quizId: quiz.quizId,
        versionId: quiz.versionId,
        sessionId: request.sessionId,
        stepId: request.stepId ?? null,
        type: request.type,
        videoSecond: request.type === "vsl_progress" ? (request.videoSecond ?? null) : null,
        optionIds: request.type === "answer" ? [...new Set(request.optionIds)] : null,
        utm: request.utm,
        visitorId: input.visitorId ?? null,
        device: deviceOf(input.userAgent),
        country: input.country,
        referrer: request.type === "quiz_start" ? (request.referrer ?? null) : null,
        fbclid: request.type === "quiz_start" ? (request.fbclid ?? null) : null,
        abVariant: quiz.variant?.key ?? null,
      });
      if (!stored) return { success: true, data: { stored: false, capi: "skipped" } };

      if (lead) {
        await deps.repo.insertLead({
          quizId: quiz.quizId,
          sessionId: request.sessionId,
          name: lead.name ?? null,
          email: lead.email ?? null,
          phoneE164: lead.phone ?? null,
          utm: request.utm,
          consentAt: request.lead?.consented ? deps.now().toISOString() : null,
        });
      }
      if (request.type === "checkout_click") {
        // Sem consentimento, nada de navegação: fbp/fbc, IP e user agent ficam de fora.
        const allowed = metaAllowed(request, quiz, input);
        await deps.repo.saveCheckoutSession({
          xcod: request.sessionId,
          quizId: quiz.quizId,
          versionId: quiz.versionId,
          pixelId: quiz.document.tracking.metaPixelId ?? null,
          capiAllowed: allowed,
          fbp: allowed ? (request.fbp ?? null) : null,
          fbc: allowed ? (request.fbc ?? null) : null,
          ip: allowed ? (input.ip ?? null) : null,
          userAgent: allowed ? (input.userAgent ?? null) : null,
          country: input.country,
          sourceUrl: request.pageUrl,
          utm: request.utm,
          visitorId: input.visitorId ?? null,
          abVariant: quiz.variant?.key ?? null,
        });
      }
      return { success: true, data: { stored: true, capi: await forwardToMeta(request, quiz, input, lead) } };
    },
  };
}
