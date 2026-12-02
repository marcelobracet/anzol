import type { QuizRepository } from "@/features/quiz/repository";
import type { CheckoutSession } from "@/features/tracking/track-service";
import type { PurchaseRecord } from "./hotmart";

// Mesmas regras de quiz_for_product() e record_purchase(), para dev sem banco e testes.
export function createInMemoryPurchaseStore(quizzes: QuizRepository, checkoutSessions: Map<string, CheckoutSession> = new Map()) {
  const rows: PurchaseRecord[] = [];
  return {
    rows,
    async findQuizByProduct(productId: string): Promise<string | null> {
      for (const summary of await quizzes.list()) {
        const quiz = await quizzes.findById(summary.id);
        if (quiz?.status !== "published" || !quiz.publishedVersionId) continue;
        const version = await quizzes.findVersion(quiz.publishedVersionId);
        if (version?.document.offers.some((o) => o.productId === productId)) return quiz.id;
      }
      return null;
    },
    async upsertPurchase(purchase: PurchaseRecord): Promise<void> {
      const index = rows.findIndex((r) => r.orderId === purchase.orderId);
      if (index === -1) rows.push(purchase);
      else {
        const row = rows[index];
        rows[index] = {
          ...row,
          status: purchase.status,
          quizId: row.quizId ?? purchase.quizId,
          xcod: row.xcod ?? purchase.xcod,
          versionId: row.versionId ?? purchase.versionId,
          utm: Object.keys(row.utm).length ? row.utm : purchase.utm,
        };
      }
    },
    async findCheckoutSession(xcod: string): Promise<CheckoutSession | null> {
      return checkoutSessions.get(xcod) ?? null;
    },
  };
}
