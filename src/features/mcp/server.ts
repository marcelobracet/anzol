import "server-only";
import { loadExperimentResults, loadFunnelReport } from "@/features/dashboard/report";
import { loadAnswerStats, loadResponses } from "@/features/dashboard/responses";
import { loadVersionStats } from "@/features/dashboard/stats";
import { createSupabaseDomainRepository } from "@/features/domains/supabase-repository";
import { experimentRepository } from "@/features/experiments/server";
import { createInMemoryCapturaRepository, createSupabaseCapturaRepository } from "@/features/importacao/capturas";
import { subirMidias } from "@/features/importacao/subir-midias";
import { propostaService } from "@/features/propostas/server";
import { loadRecentPurchasesForReport } from "@/features/purchases/load-recent";
import { quizService } from "@/features/quiz/server";
import { BUILT_IN_TEMPLATES } from "@/features/templates/service";
import { createSupabaseTemplateRepository } from "@/features/templates/supabase-repository";
import { templateService } from "@/features/templates/server";
import { devMemoryEnabled, devMemoryStore } from "@/lib/dev/memory-store";
import { cloudinaryUploadEnv } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/server";
import { seedDevMcp } from "./dev-seed";
import { createMcpHandler } from "./handler";
import { createInMemoryMcpStore } from "./in-memory-repository";
import type { ReadDeps } from "./read-tools";
import { createSupabaseMcpStore } from "./supabase-repository";
import { createTokenService } from "./token-service";
import type { WriteDeps } from "./write-tools";

const devGlobal = globalThis as typeof globalThis & { __anzolMcpStore?: ReturnType<typeof createInMemoryMcpStore> };

export function mcpStore() {
  if (!devMemoryEnabled()) return createSupabaseMcpStore(supabaseAdmin());
  devGlobal.__anzolMcpStore ??= createInMemoryMcpStore();
  return devGlobal.__anzolMcpStore;
}

export const mcpTokenService = () => {
  const store = mcpStore();
  return createTokenService(store.tokens, store.audit);
};

function readDeps(): ReadDeps {
  const domains = devMemoryEnabled() ? devMemoryStore().domains : createSupabaseDomainRepository(supabaseAdmin());
  return {
    quizzes: quizService(),
    funnelReport: loadFunnelReport,
    answerStats: loadAnswerStats,
    versionStats: loadVersionStats,
    experiments: (quizId) => experimentRepository().list(quizId),
    experimentResults: loadExperimentResults,
    recentPurchases: loadRecentPurchasesForReport,
    responses: loadResponses,
    templates: () => templateService().list(),
    domains: (quizId) => domains.listForQuiz(quizId),
    propostas: propostaService(),
    now: () => new Date(),
  };
}

function writeDeps(): WriteDeps {
  const templates = devMemoryEnabled() ? devMemoryStore().templates : createSupabaseTemplateRepository(supabaseAdmin());
  return {
    quizzes: quizService(),
    async templateDocument(id) {
      const template = BUILT_IN_TEMPLATES.find((t) => t.id === id) ?? (await templates.findById(id));
      return template ? structuredClone(template.document) : null;
    },
    flags: mcpStore().quizFlags,
    propostas: propostaService(),
    capturas: devMemoryEnabled() ? createInMemoryCapturaRepository() : createSupabaseCapturaRepository(supabaseAdmin()),
    async subirMidias(captura, capturaId) {
      let env: ReturnType<typeof cloudinaryUploadEnv>;
      try {
        env = cloudinaryUploadEnv();
      } catch {
        return { midias: new Map(), avisos: ["Cloudinary não configurado: as imagens ficam marcadas com [IMG] para subir pelo Studio"] };
      }
      const credenciais = { cloudName: env.CLOUDINARY_CLOUD_NAME, apiKey: env.CLOUDINARY_API_KEY, apiSecret: env.CLOUDINARY_API_SECRET };
      return subirMidias(captura, credenciais, { pasta: `anzol/original/${capturaId}` });
    },
    now: () => new Date(),
  };
}

/** A página do editor marca a primeira abertura: daí em diante o MCP só propõe mudanças. */
export const mcpQuizFlags = () => mcpStore().quizFlags;

// Origens de navegador aceitas, além das do próprio Studio. Lista extra em MCP_ALLOWED_ORIGINS (vírgulas).
function allowedOrigins(): string[] {
  const extra = (process.env.MCP_ALLOWED_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  const studio = process.env.STUDIO_HOST ? [`https://${process.env.STUDIO_HOST.toLowerCase()}`] : [];
  return ["https://claude.ai", ...studio, ...extra];
}

export async function mcpHandler() {
  const store = mcpStore();
  if (devMemoryEnabled()) await seedDevMcp(store as ReturnType<typeof createInMemoryMcpStore>);
  return createMcpHandler({
    tokens: createTokenService(store.tokens, store.audit),
    audit: store.audit,
    read: readDeps(),
    write: writeDeps(),
    allowedOrigins: allowedOrigins(),
  });
}
