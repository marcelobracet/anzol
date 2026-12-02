import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CheckoutSession } from "@/features/tracking/track-service";
import type { PurchaseRecord } from "./hotmart";

export function createSupabasePurchaseStore(db: SupabaseClient) {
  return {
    async findQuizByProduct(productId: string): Promise<string | null> {
      const { data, error } = await db.rpc("quiz_for_product", { p_product_id: productId });
      if (error) throw new Error(`Supabase quiz_for_product: ${error.message}`);
      return (data as string | null) ?? null;
    },
    async upsertPurchase(p: PurchaseRecord): Promise<void> {
      const { error } = await db.rpc("record_purchase", {
        p_order_id: p.orderId,
        p_quiz_id: p.quizId,
        p_product_id: p.productId,
        p_status: p.status,
        p_first_name: p.firstName,
        p_city: p.city,
        p_country: p.country,
        p_amount: p.amount,
        p_currency: p.currency,
        p_created_at: p.createdAt,
        p_xcod: p.xcod,
        p_version_id: p.versionId,
        p_utm: p.utm,
      });
      if (error) throw new Error(`Supabase record_purchase: ${error.message}`);
    },
    async findCheckoutSession(xcod: string): Promise<CheckoutSession | null> {
      const { data, error } = await db.from("checkout_sessions").select("*").eq("xcod", xcod).maybeSingle();
      if (error) throw new Error(`Supabase checkout_sessions: ${error.message}`);
      if (!data) return null;
      return {
        xcod: data.xcod,
        quizId: data.quiz_id,
        versionId: data.version_id,
        pixelId: data.pixel_id,
        capiAllowed: data.capi_allowed,
        fbp: data.fbp,
        fbc: data.fbc,
        ip: data.ip,
        userAgent: data.user_agent,
        country: data.country,
        sourceUrl: data.source_url,
        utm: data.utm ?? {},
        visitorId: data.visitor_id ?? null,
        abVariant: data.ab_variant ?? null,
      };
    },
  };
}
