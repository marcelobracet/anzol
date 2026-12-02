"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MetaEventName } from "../capi";
import { isEuLocale } from "../consent";
import { META_EVENT, type TrackType } from "../event-types";
import type { LeadErrors } from "../lead";
import { toGa4Event, type Ga4Event, type Ga4Step } from "../ga4-events";
import { ga4Send, loadGa4, watchPage } from "./ga4";
import { loadPixel, pixelTrack } from "./pixel";
import { fbcFromClick, initialConsent, pixelAllowed, readCookie, readSessionId, readUtm, type ConsentState } from "./utils";

export type TrackExtra = { videoSecond?: number; optionIds?: readonly string[]; lead?: { name?: string; email?: string; phone?: string; consented: boolean } };
export type TrackOutcome = { ok: true } | { ok: false; fieldErrors?: LeadErrors };
export type TrackFn = (type: TrackType, stepId?: string, extra?: TrackExtra) => Promise<TrackOutcome>;

type Options = {
  enabled: boolean;
  locale: string;
  slug: string | null;
  versionId?: string; // versão vista (teste A/B)
  abVariant?: string; // chave da variante (A, B, C) quando há teste rodando
  pixelId?: string;
  ga4Id?: string;
  describeStep?: (stepId: string) => Ga4Step | undefined; // tipo e posição do step para o funil no GA4
};

const CONSENT_KEY = "anzol:consent";
// Espera a checagem de geo antes do primeiro evento (fbc/fbp e Pixel dependem dela), sem travar o quiz.
const READY_TIMEOUT_MS = 2000;
const UTM_KEY = "anzol:utm";
const SOURCE_KEY = "anzol:src";

function storage(kind: "local" | "session") {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

// Origem do primeiro acesso da sessão: referrer externo e fbclid (o _fbc pode não existir sem consentimento).
function firstTouchSource(): { referrer?: string; fbclid?: string } {
  const store = storage("session");
  const saved = store?.getItem(SOURCE_KEY);
  if (saved) return JSON.parse(saved) as { referrer?: string; fbclid?: string };
  let referrer: string | undefined;
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    if (ref && ref.host !== window.location.host) referrer = `${ref.origin}${ref.pathname}`.slice(0, 500);
  } catch {
    referrer = undefined;
  }
  const fbclid = new URLSearchParams(window.location.search).get("fbclid")?.slice(0, 500) || undefined;
  const source = { referrer, fbclid };
  store?.setItem(SOURCE_KEY, JSON.stringify(source));
  return source;
}

// UTMs do primeiro acesso da sessão (a URL pode perder os parâmetros depois).
function firstTouchUtm() {
  const store = storage("session");
  const saved = store?.getItem(UTM_KEY);
  if (saved) return JSON.parse(saved) as ReturnType<typeof readUtm>;
  const utm = readUtm(window.location.search);
  store?.setItem(UTM_KEY, JSON.stringify(utm));
  return utm;
}

export function useTracker({ enabled, locale, slug, versionId, abVariant, pixelId, ga4Id, describeStep }: Options) {
  const [consent, setConsent] = useState<ConsentState>("pending");
  const pixelCustom = useMemo<Record<string, string>>(() => (abVariant ? { ab_variant: abVariant } : ({} as Record<string, string>)), [abVariant]);
  const consentRef = useRef<ConsentState>("pending");
  const queued = useRef<{ name: MetaEventName; eventId: string }[]>([]);
  const gaQueued = useRef<Ga4Event[]>([]);
  const [readiness] = useState(() => {
    let resolve = () => {};
    const promise = new Promise<void>((r) => (resolve = r));
    return { promise, resolve };
  });
  useEffect(() => {
    consentRef.current = consent;
    if (consent !== "pending") readiness.resolve();
  }, [consent, readiness]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetch("/api/t/geo", { signal: controller.signal })
      .then((r) => r.json())
      .then((body: { data?: { euVisitor?: boolean } }) => body.data?.euVisitor ?? true)
      .catch(() => true) // sem geo, na dúvida pede consentimento
      .then((euVisitor) => {
        if (controller.signal.aborted) return;
        setConsent(initialConsent({ euLocale: isEuLocale(locale), euVisitor, saved: storage("local")?.getItem(CONSENT_KEY) ?? null }));
      });
    return () => controller.abort();
  }, [enabled, locale]);

  useEffect(() => {
    if (!pixelId || !pixelAllowed(consent)) {
      if (consent === "denied") queued.current = [];
      return;
    }
    loadPixel(pixelId);
    for (const event of queued.current) pixelTrack(event.name, event.eventId, pixelCustom);
    queued.current = [];
  }, [consent, pixelId, pixelCustom]);

  // GA4: mesma regra de consentimento do Pixel. Antes da resposta, os eventos esperam na fila.
  useEffect(() => {
    if (!enabled || !ga4Id || !pixelAllowed(consent)) {
      if (consent === "denied") gaQueued.current = [];
      return;
    }
    loadGa4(ga4Id, { ...(slug ? { quiz_slug: slug } : {}), ...(abVariant ? { ab_variant: abVariant } : {}) });
    for (const event of gaQueued.current) ga4Send(event);
    gaQueued.current = [];
    return watchPage(ga4Send);
  }, [enabled, consent, ga4Id, slug, abVariant]);

  const track = useCallback<TrackFn>(
    async (type, stepId, extra) => {
      if (!enabled) return { ok: true };
      await Promise.race([readiness.promise, new Promise((r) => setTimeout(r, READY_TIMEOUT_MS))]);
      const eventId = crypto.randomUUID();
      const metaName = META_EVENT[type];
      const state = consentRef.current;
      if (metaName && pixelId) {
        if (pixelAllowed(state)) pixelTrack(metaName, eventId, pixelCustom);
        else if (state === "pending" || state === "ask") queued.current.push({ name: metaName, eventId });
      }
      if (ga4Id) {
        const base = toGa4Event(type, stepId ? describeStep?.(stepId) : undefined, extra);
        const gaEvent = abVariant ? { ...base, params: { ...base.params, ab_variant: abVariant } } : base;
        if (pixelAllowed(state)) ga4Send(gaEvent);
        else if (state === "pending" || state === "ask") gaQueued.current.push(gaEvent);
      }
      const allowed = pixelAllowed(state);
      const body = {
        eventId,
        type,
        sessionId: readSessionId() ?? crypto.randomUUID().replace(/-/g, ""),
        slug,
        versionId,
        stepId,
        videoSecond: extra?.videoSecond,
        optionIds: extra?.optionIds?.length ? [...extra.optionIds] : undefined,
        pageUrl: window.location.href.slice(0, 2000),
        utm: firstTouchUtm(),
        consent: state === "granted" ? "granted" : state === "denied" ? "denied" : "unset",
        fbp: allowed ? readCookie(document.cookie, "_fbp") : undefined,
        fbc: allowed ? (readCookie(document.cookie, "_fbc") ?? fbcFromClick(window.location.search, Date.now())) : undefined,
        lead: extra?.lead,
        ...(type === "quiz_start" ? firstTouchSource() : {}),
      };
      try {
        const response = await fetch("/api/t", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          keepalive: true, // sobrevive à navegação para o checkout
        });
        if (response.ok) return { ok: true };
        const json = (await response.json().catch(() => null)) as { fieldErrors?: LeadErrors } | null;
        return { ok: false, fieldErrors: json?.fieldErrors };
      } catch {
        // Rastreio não pode travar o quiz; só o lead precisa de confirmação.
        return type === "lead" ? { ok: false } : { ok: true };
      }
    },
    [enabled, slug, versionId, abVariant, pixelCustom, pixelId, ga4Id, describeStep, readiness],
  );

  const choose = useCallback((granted: boolean) => {
    storage("local")?.setItem(CONSENT_KEY, granted ? "granted" : "denied");
    setConsent(granted ? "granted" : "denied");
  }, []);

  return { track, consent, choose };
}
