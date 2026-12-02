import { beforeEach, describe, expect, it } from "vitest";
import { createInMemoryQuizRepository } from "@/features/quiz/in-memory-repository";
import type { QuizRepository } from "@/features/quiz/repository";
import { createQuizService } from "@/features/quiz/service";
import { createInMemoryExperimentRepository } from "./repository";
import { createExperimentService } from "./service";

const USER = "vitral@example.com";
let quizzes: QuizRepository;
let experiments: ReturnType<typeof createInMemoryExperimentRepository>;
let service: ReturnType<typeof createExperimentService>;
let quizId: string;
let v1: string;
let v2: string;

async function publish(id: string) {
  const quiz = await quizzes.findById(id);
  const published = await quizzes.publish(id, quiz!.draftRevision, USER);
  return published.versionId;
}

beforeEach(async () => {
  quizzes = createInMemoryQuizRepository();
  experiments = createInMemoryExperimentRepository();
  service = createExperimentService(experiments, quizzes);
  const created = await createQuizService(quizzes).create({ name: "Yoga", slug: "yoga", locale: "es-MX", currency: "USD" }, USER);
  if (!created.success) throw new Error(created.error);
  quizId = created.data.id;
  v1 = await publish(quizId);
  v2 = await publish(quizId);
});

const input = (over: Record<string, unknown> = {}) => ({
  name: "Formato da página",
  variants: [
    { key: "A", versionId: v1, weight: 50, label: "Quiz + VSL" },
    { key: "B", versionId: v2, weight: 50, label: "Só VSL" },
  ],
  ...over,
});

describe("start", () => {
  it("inicia com duas versões do próprio quiz", async () => {
    const result = await service.start(quizId, input());
    expect(result.success).toBe(true);
    expect(await service.running(quizId)).toMatchObject({ name: "Formato da página", status: "running" });
  });

  it("recusa a mesma versão duas vezes e versão de outro quiz", async () => {
    const same = await service.start(quizId, input({ variants: [input().variants[0], { ...input().variants[1], versionId: v1 }] }));
    expect(same).toEqual({ success: false, error: "Cada variante precisa de uma versão diferente" });
    const foreign = await service.start(quizId, input({ variants: [input().variants[0], { ...input().variants[1], versionId: crypto.randomUUID() }] }));
    expect(foreign).toEqual({ success: false, error: "Versão não encontrada" });
  });

  it("só um teste rodando por quiz", async () => {
    await service.start(quizId, input());
    expect(await service.start(quizId, input())).toEqual({ success: false, error: "Já existe um teste A/B rodando neste quiz" });
  });
});

describe("stop", () => {
  it("com vencedora, publica a vencedora e encerra", async () => {
    await service.start(quizId, input());
    expect(await service.stop(quizId, v1)).toEqual({ success: true, data: null });
    expect((await quizzes.findById(quizId))?.publishedVersionId).toBe(v1);
    expect(await service.running(quizId)).toBeNull();
    expect(experiments.rows[0]).toMatchObject({ status: "stopped", winnerVersionId: v1 });
  });

  it("sem vencedora, só encerra e mantém a publicada", async () => {
    await service.start(quizId, input());
    await service.stop(quizId, null);
    expect((await quizzes.findById(quizId))?.publishedVersionId).toBe(v2);
  });

  it("vencedora fora do teste é recusada", async () => {
    await service.start(quizId, input());
    expect(await service.stop(quizId, crypto.randomUUID())).toEqual({ success: false, error: "A vencedora precisa ser uma das variantes" });
  });
});
