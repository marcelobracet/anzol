import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { XCOD } from "@/features/checkout/checkout-url";
import { buildCapiEvent, type CapiEvent } from "@/features/tracking/capi";
import type { CheckoutSession } from "@/features/tracking/track-service";

export type PurchaseStatus = "approved" | "refunded" | "chargeback" | "canceled";
export type ParsedPurchase = {
  orderId: string;
  productId: string;
  status: PurchaseStatus;
  firstName: string | null;
  city: string | null;
  country: string | null;
  amount: number | null;
  currency: string | null;
  createdAt: string;
  // Indexador vindo do link do checkout (= sessionId do quiz). Nulo em compra por link direto.
  xcod: string | null;
};
// Dados do comprador: só para o hash do Purchase na CAPI. Nunca gravados.
export type BuyerContact = { email?: string; phone?: string; name?: string };
export type PurchaseRecord = ParsedPurchase & {
  quizId: string | null;
  versionId: string | null;
  utm: Record<string, string>;
};

const STATUS_BY_EVENT: Record<string, PurchaseStatus> = {
  PURCHASE_APPROVED: "approved",
  PURCHASE_COMPLETE: "approved",
  PURCHASE_REFUNDED: "refunded",
  PURCHASE_CHARGEBACK: "chargeback",
  PURCHASE_CANCELED: "canceled",
};

export function verifyHottok(received: string | null, expected: string): boolean {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Webhook v2 da Hotmart. Só os campos usados; e-mail e telefone só viram hash para a CAPI, documento nunca é lido.
const Payload = z.object({
  event: z.string(),
  data: z.object({
    product: z.object({ id: z.union([z.number(), z.string()]) }),
    buyer: z
      .object({
        name: z.string().optional(),
        email: z.string().max(254).optional(),
        phone: z.string().max(40).optional(),
        checkout_phone: z.string().max(40).optional(),
        address: z.object({ city: z.string().optional(), country_iso: z.string().length(2).optional() }).optional(),
      })
      .optional(),
    purchase: z.object({
      transaction: z.string().min(1).max(64),
      approved_date: z.number().optional(),
      order_date: z.number().optional(),
      price: z.object({ value: z.number().optional(), currency_value: z.string().max(3).optional() }).optional(),
      origin: z.object({ xcod: z.string().optional() }).optional(),
    }),
  }),
});

const firstName = (name?: string) => {
  const word = name?.trim().split(/\s+/)[0];
  return word ? word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase() : null;
};

export function parseHotmartEvent(
  raw: unknown,
): { kind: "purchase"; purchase: ParsedPurchase; buyer: BuyerContact } | { kind: "ignored" } | { kind: "invalid" } {
  const eventName = (raw as { event?: unknown } | null)?.event;
  if (typeof eventName === "string" && !(eventName in STATUS_BY_EVENT)) return { kind: "ignored" };
  const parsed = Payload.safeParse(raw);
  if (!parsed.success) return { kind: "invalid" };
  const { data } = parsed.data;
  const when = data.purchase.approved_date ?? data.purchase.order_date ?? Date.now();
  const xcod = data.purchase.origin?.xcod?.trim();
  return {
    kind: "purchase",
    purchase: {
      orderId: data.purchase.transaction,
      productId: String(data.product.id),
      status: STATUS_BY_EVENT[parsed.data.event],
      firstName: firstName(data.buyer?.name),
      city: data.buyer?.address?.city?.trim().slice(0, 80) || null,
      country: data.buyer?.address?.country_iso?.toUpperCase() ?? null,
      amount: data.purchase.price?.value ?? null,
      currency: data.purchase.price?.currency_value ?? null,
      createdAt: new Date(when).toISOString(),
      xcod: xcod && XCOD.test(xcod) ? xcod : null,
    },
    buyer: {
      email: data.buyer?.email?.trim() || undefined,
      phone: (data.buyer?.checkout_phone ?? data.buyer?.phone)?.trim() || undefined,
      name: data.buyer?.name?.trim() || undefined,
    },
  };
}

// Purchase para a CAPI: navegação da sessão gravada no clique do checkout + comprador com hash.
// event_id = transação (reenvio do webhook não duplica); event_time = aprovação.
export function buildPurchaseEvent(purchase: ParsedPurchase, session: CheckoutSession, buyer: BuyerContact): CapiEvent {
  return buildCapiEvent({
    eventName: "Purchase",
    eventId: purchase.orderId,
    eventTime: Math.floor(new Date(purchase.createdAt).getTime() / 1000),
    sourceUrl: session.sourceUrl,
    ip: session.ip ?? undefined,
    userAgent: session.userAgent ?? undefined,
    fbp: session.fbp ?? undefined,
    fbc: session.fbc ?? undefined,
    country: purchase.country ?? session.country ?? undefined,
    externalId: session.visitorId ?? undefined,
    custom: session.abVariant ? { ab_variant: session.abVariant } : undefined,
    lead: buyer,
    value: purchase.amount !== null && purchase.currency ? { amount: purchase.amount, currency: purchase.currency } : undefined,
  });
}

type Deps = {
  secret: string;
  findQuizByProduct: (productId: string) => Promise<string | null>;
  /** Insere ou, se o order_id já existe, atualiza só o status. */
  upsertPurchase: (purchase: PurchaseRecord) => Promise<void>;
  revalidate: (quizId: string) => void;
  /** Navegação gravada no clique do checkout. */
  findCheckoutSession: (xcod: string) => Promise<CheckoutSession | null>;
  /** Ausente quando não há token da CAPI: a compra é gravada mesmo assim. */
  sendCapi?: (pixelId: string, event: CapiEvent) => Promise<void>;
};

export function createHotmartHandler(deps: Deps) {
  return {
    async handle({ hottok, body }: { hottok: string | null; body: unknown }): Promise<{ status: 200 | 400 | 401 }> {
      if (!verifyHottok(hottok, deps.secret)) return { status: 401 };
      const parsed = parseHotmartEvent(body);
      if (parsed.kind === "invalid") return { status: 400 };
      if (parsed.kind === "ignored") return { status: 200 };
      const { purchase, buyer } = parsed;
      const session = purchase.xcod ? await deps.findCheckoutSession(purchase.xcod) : null;
      // A sessão diz exatamente qual quiz vendeu; o produto é o plano B (vários quizzes podem vender o mesmo produto).
      const quizId = session?.quizId ?? (await deps.findQuizByProduct(purchase.productId));
      await deps.upsertPurchase({ ...purchase, quizId, versionId: session?.versionId ?? null, utm: session?.utm ?? {} });
      if (quizId) deps.revalidate(quizId);

      if (purchase.status === "approved" && session?.capiAllowed && session.pixelId && deps.sendCapi) {
        try {
          await deps.sendCapi(session.pixelId, buildPurchaseEvent(purchase, session, buyer));
        } catch (error) {
          // Não devolve erro: a compra já foi gravada e o reenvio da Hotmart não deve depender da Meta.
          console.error("[capi] falha ao enviar Purchase", { orderId: purchase.orderId, error: String(error) });
        }
      }
      return { status: 200 };
    },
  };
}
