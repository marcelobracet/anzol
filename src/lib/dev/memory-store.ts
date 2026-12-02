import "server-only";
import { createInMemoryAuthStore } from "@/features/auth/in-memory-store";
import { createInMemoryDomainRepository, type InMemoryDomainRepository } from "@/features/domains/in-memory-repository";
import { createInMemoryExperimentRepository } from "@/features/experiments/repository";
import { createInMemoryQuizRepository } from "@/features/quiz/in-memory-repository";
import type { QuizRepository } from "@/features/quiz/repository";
import { createInMemoryTemplateRepository } from "@/features/templates/in-memory-repository";
import type { TemplateRepository } from "@/features/templates/repository";
import { createInMemoryTrackingRepository } from "@/features/tracking/in-memory-repository";
import { createInMemoryPurchaseStore } from "@/features/webhooks/in-memory-purchases";

// Só em `next dev` sem Supabase configurado: permite usar o Studio localmente. Some ao reiniciar.
export function devMemoryEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.VERCEL_ENV === undefined &&
    !process.env.SUPABASE_URL
  );
}

type Store = {
  quizzes: QuizRepository;
  domains: InMemoryDomainRepository;
  tracking: ReturnType<typeof createInMemoryTrackingRepository>;
  purchases: ReturnType<typeof createInMemoryPurchaseStore>;
  templates: TemplateRepository;
  auth: ReturnType<typeof createInMemoryAuthStore>;
  experiments: ReturnType<typeof createInMemoryExperimentRepository>;
};
const globalStore = globalThis as typeof globalThis & { __anzolDevStore?: Store };

export function devMemoryStore(): Store {
  if (!globalStore.__anzolDevStore) {
    const quizzes = createInMemoryQuizRepository();
    const tracking = createInMemoryTrackingRepository();
    globalStore.__anzolDevStore = {
      quizzes,
      domains: createInMemoryDomainRepository(),
      tracking,
      purchases: createInMemoryPurchaseStore(quizzes, tracking.checkoutSessions),
      templates: createInMemoryTemplateRepository(),
      auth: createInMemoryAuthStore(),
      experiments: createInMemoryExperimentRepository(),
    };
  }
  return globalStore.__anzolDevStore;
}
