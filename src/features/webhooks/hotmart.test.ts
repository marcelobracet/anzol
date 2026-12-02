import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutSession } from "@/features/tracking/track-service";
import { createHotmartHandler, parseHotmartEvent, verifyHottok, type PurchaseRecord } from "./hotmart";

const SECRET = "hottok-super-secreto";
const QUIZ = "6f1c2a3e-1111-4222-8333-944455556666";

const payload = (event = "PURCHASE_APPROVED", over: Record<string, unknown> = {}) => ({
  id: "evt-1",
  event,
  version: "2.0.0",
  data: {
    product: { id: 4242, name: "Curso" },
    buyer: {
      name: "ana maria souza",
      email: "ana@mail.com",
      document: "12345678900",
      address: { city: "Bogotá", country: "Colombia", country_iso: "CO" },
    },
    purchase: {
      transaction: "HP123456",
      status: "APPROVED",
      approved_date: 1_793_800_000_000,
      price: { value: 97.5, currency_value: "COP" },
      ...over,
    },
  },
});

describe("verifyHottok", () => {
  it("aceita só o token exato", () => {
    expect(verifyHottok(SECRET, SECRET)).toBe(true);
    expect(verifyHottok("errado", SECRET)).toBe(false);
    expect(verifyHottok(null, SECRET)).toBe(false);
    expect(verifyHottok(`${SECRET}x`, SECRET)).toBe(false);
  });
});

describe("parseHotmartEvent", () => {
  it("extrai só o mínimo: primeiro nome, cidade, país, valor", () => {
    const parsed = parseHotmartEvent(payload());
    expect(parsed.kind === "purchase" && parsed.purchase).toEqual({
        orderId: "HP123456",
        productId: "4242",
        status: "approved",
        firstName: "Ana",
        city: "Bogotá",
        country: "CO",
        amount: 97.5,
      currency: "COP",
      createdAt: new Date(1_793_800_000_000).toISOString(),
      xcod: null,
    });
    // O registro gravado nunca leva e-mail, documento ou sobrenome.
    expect(JSON.stringify(parsed.kind === "purchase" && parsed.purchase)).not.toMatch(/ana@mail|12345678900|souza/i);
    expect(JSON.stringify(parsed)).not.toMatch(/12345678900/);
  });

  it("lê o xcod da origem e o contato do comprador (só para hash)", () => {
    const parsed = parseHotmartEvent(payload("PURCHASE_APPROVED", { origin: { xcod: "sess_12345678" } }));
    expect(parsed.kind === "purchase" && parsed.purchase.xcod).toBe("sess_12345678");
    expect(parsed.kind === "purchase" && parsed.buyer).toEqual({ email: "ana@mail.com", phone: undefined, name: "ana maria souza" });
  });

  it("xcod com formato inválido vira nulo", () => {
    const parsed = parseHotmartEvent(payload("PURCHASE_APPROVED", { origin: { xcod: "x y" } }));
    expect(parsed.kind === "purchase" && parsed.purchase.xcod).toBeNull();
  });

  it.each([
    ["PURCHASE_REFUNDED", "refunded"],
    ["PURCHASE_CHARGEBACK", "chargeback"],
    ["PURCHASE_CANCELED", "canceled"],
    ["PURCHASE_COMPLETE", "approved"],
  ])("%s vira status %s", (event, status) => {
    const parsed = parseHotmartEvent(payload(event));
    expect(parsed.kind === "purchase" && parsed.purchase.status).toBe(status);
  });

  it("eventos sem interesse são ignorados e payload quebrado é inválido", () => {
    expect(parseHotmartEvent(payload("PURCHASE_BILLET_PRINTED"))).toEqual({ kind: "ignored" });
    expect(parseHotmartEvent({ event: "PURCHASE_APPROVED", data: {} })).toEqual({ kind: "invalid" });
  });
});

describe("handler", () => {
  let rows: Map<string, PurchaseRecord>;
  let revalidate: ReturnType<typeof vi.fn>;
  let findQuiz: ReturnType<typeof vi.fn>;
  let sessions: Map<string, CheckoutSession>;
  let capi: ReturnType<typeof vi.fn>;
  const handler = () =>
    createHotmartHandler({
      secret: SECRET,
      findQuizByProduct: findQuiz,
      findCheckoutSession: async (xcod) => sessions.get(xcod) ?? null,
      sendCapi: capi,
      upsertPurchase: async (p) => {
        const current = rows.get(p.orderId);
        rows.set(p.orderId, current ? { ...current, status: p.status } : p);
      },
      revalidate,
    });

  beforeEach(() => {
    rows = new Map();
    revalidate = vi.fn();
    findQuiz = vi.fn().mockResolvedValue(QUIZ);
    sessions = new Map();
    capi = vi.fn().mockResolvedValue(undefined);
  });

  it("token errado: 401 e nada gravado", async () => {
    expect(await handler().handle({ hottok: "x", body: payload() })).toEqual({ status: 401 });
    expect(rows.size).toBe(0);
  });

  it("grava a compra ligada ao quiz pelo produto e invalida o toast", async () => {
    expect(await handler().handle({ hottok: SECRET, body: payload() })).toEqual({ status: 200 });
    expect(findQuiz).toHaveBeenCalledWith("4242");
    expect(rows.get("HP123456")).toMatchObject({ quizId: QUIZ, status: "approved", firstName: "Ana" });
    expect(revalidate).toHaveBeenCalledWith(QUIZ);
  });

  it("idempotente por order_id: reenvio não duplica e reembolso só muda o status", async () => {
    const h = handler();
    await h.handle({ hottok: SECRET, body: payload() });
    await h.handle({ hottok: SECRET, body: payload() });
    await h.handle({ hottok: SECRET, body: payload("PURCHASE_REFUNDED", { status: "REFUNDED" }) });
    expect(rows.size).toBe(1);
    expect(rows.get("HP123456")).toMatchObject({ status: "refunded", firstName: "Ana" });
  });

  it("produto sem quiz ainda grava (quiz nulo)", async () => {
    findQuiz.mockResolvedValue(null);
    await handler().handle({ hottok: SECRET, body: payload() });
    expect(rows.get("HP123456")?.quizId).toBeNull();
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("evento ignorado responde 200 sem gravar; inválido responde 400", async () => {
    expect(await handler().handle({ hottok: SECRET, body: payload("PURCHASE_DELAYED") })).toEqual({ status: 200 });
    expect(await handler().handle({ hottok: SECRET, body: { nada: 1 } })).toEqual({ status: 400 });
    expect(rows.size).toBe(0);
  });
});

describe("handler com atribuição (xcod)", () => {
  const OTHER_QUIZ = "6f1c2a3e-1111-4222-8333-000000000002";
  const VERSION = "7a1c2a3e-1111-4222-8333-944455556666";
  const session: CheckoutSession = {
    xcod: "sess_12345678",
    quizId: OTHER_QUIZ,
    versionId: VERSION,
    pixelId: "1234567890",
    capiAllowed: true,
    fbp: "fb.1.1.2",
    fbc: "fb.1.1.abc",
    ip: "200.1.2.3",
    userAgent: "Mozilla/5.0 lead",
    country: "CO",
    sourceUrl: "https://oferta.com/q",
    utm: { utm_source: "fb", utm_content: "ad9" },
    visitorId: "vid_1234567890abcdef",
    abVariant: "B",
  };
  let rows: PurchaseRecord[];
  let capi: ReturnType<typeof vi.fn>;
  const handler = (over: Partial<Parameters<typeof createHotmartHandler>[0]> = {}) =>
    createHotmartHandler({
      secret: SECRET,
      findQuizByProduct: vi.fn().mockResolvedValue(QUIZ),
      upsertPurchase: async (p) => void rows.push(p),
      revalidate: vi.fn(),
      findCheckoutSession: async (xcod) => (xcod === session.xcod ? session : null),
      sendCapi: capi,
      ...over,
    });
  const withXcod = (event = "PURCHASE_APPROVED") => payload(event, { origin: { xcod: session.xcod } });

  beforeEach(() => {
    rows = [];
    capi = vi.fn().mockResolvedValue(undefined);
  });

  it("liga a compra ao quiz, versão e UTMs da sessão, não ao produto", async () => {
    await handler().handle({ hottok: SECRET, body: withXcod() });
    expect(rows[0]).toMatchObject({ quizId: OTHER_QUIZ, versionId: VERSION, xcod: session.xcod, utm: session.utm });
  });

  it("envia Purchase com a navegação do lead, comprador com hash, valor e event_id da transação", async () => {
    await handler().handle({ hottok: SECRET, body: withXcod() });
    expect(capi).toHaveBeenCalledOnce();
    const [pixelId, event] = capi.mock.calls[0];
    expect(pixelId).toBe("1234567890");
    expect(event).toMatchObject({
      event_name: "Purchase",
      event_id: "HP123456",
      event_time: 1_793_800_000,
      event_source_url: "https://oferta.com/q",
      custom_data: { ab_variant: "B", value: 97.5, currency: "COP" },
      user_data: { client_ip_address: "200.1.2.3", client_user_agent: "Mozilla/5.0 lead", fbp: "fb.1.1.2", fbc: "fb.1.1.abc" },
    });
    expect(event.user_data.em).toHaveLength(1);
    expect(JSON.stringify(event)).not.toMatch(/ana@mail/);
  });

  it("não envia Purchase em reembolso, sem consentimento ou sem sessão", async () => {
    await handler().handle({ hottok: SECRET, body: withXcod("PURCHASE_REFUNDED") });
    await handler({ findCheckoutSession: async () => ({ ...session, capiAllowed: false }) }).handle({ hottok: SECRET, body: withXcod() });
    await handler().handle({ hottok: SECRET, body: payload() });
    expect(capi).not.toHaveBeenCalled();
  });

  it("falha da Meta não derruba o webhook", async () => {
    capi.mockRejectedValue(new Error("meta fora"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await handler().handle({ hottok: SECRET, body: withXcod() })).toEqual({ status: 200 });
    expect(rows).toHaveLength(1);
  });
});
