import "server-only";
import { demoDocument } from "@/features/runtime/demo-document";
import { playableSteps } from "@/features/runtime/engine";
import { devMemoryStore } from "@/lib/dev/memory-store";
import type { createInMemoryMcpStore } from "./in-memory-repository";
import { hashToken } from "./token-service";

const DEV_OWNER = "dev@anzol.local";

/**
 * Só em `next dev` sem Supabase: com MCP_DEV_TOKEN=anz_... no ambiente, registra esse token (escopo
 * leitura+escrita+leads) e um quiz publicado com algumas sessões, para testar o MCP localmente. Some ao reiniciar.
 */
export async function seedDevMcp(store: ReturnType<typeof createInMemoryMcpStore>): Promise<void> {
  const token = process.env.MCP_DEV_TOKEN;
  if (!token?.startsWith("anz_") || store.tokens.rows.length > 0) return;
  await store.tokens.create({
    ownerEmail: DEV_OWNER,
    name: "dev",
    prefix: token.slice(0, 8),
    tokenHash: hashToken(token),
    scope: "leitura+escrita+leads",
    createdAt: new Date().toISOString(),
    expiresAt: null,
  });

  const quizzes = devMemoryStore().quizzes;
  const quiz = await quizzes.create({ name: "Quiz demo (MCP)", slug: "demo-mcp", locale: "pt-BR", currency: "BRL", draftDocument: demoDocument(), createdBy: DEV_OWNER });
  const { versionId } = await quizzes.publish(quiz.id, quiz.draftRevision, DEV_OWNER);
  const steps = playableSteps(demoDocument());
  const events = devMemoryStore().tracking.events;
  // 10 sessões; cada uma vê uma etapa a menos que a anterior a partir da metade.
  for (let s = 0; s < 10; s++) {
    const seen = Math.max(1, steps.length - s);
    steps.slice(0, seen).forEach((step, i) =>
      events.push({
        eventId: `dev-${s}-${i}`,
        quizId: quiz.id,
        versionId,
        sessionId: `sessao-${s}`,
        stepId: step.id,
        type: "step_view",
        videoSecond: null,
        optionIds: null,
        utm: { utm_source: s % 2 ? "facebook" : "google" },
        visitorId: null,
        device: s % 3 ? "mobile" : "desktop",
        country: "BR",
        referrer: null,
        fbclid: null,
        abVariant: null,
      }),
    );
  }
}
