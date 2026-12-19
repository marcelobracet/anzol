import { beforeEach, describe, expect, it, vi } from "vitest";

// Sem sessão válida do Studio, requireStudioUser redireciona pro login e nada é convertido.
const converter = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ logado: true }));
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/features/auth/require-studio-user", () => ({
  requireStudioUser: async () => {
    if (!auth.logado) throw new Error("REDIRECT /login");
    return { email: "vitral@example.com" };
  },
}));
vi.mock("./server", () => ({ quizService: () => ({ dep: "quizzes" }) }));
vi.mock("./converter-rascunhos", () => ({ converterRascunhos: converter }));

import { aplicarConversaoAction, verConversaoAction } from "./converter-actions";

beforeEach(() => {
  vi.clearAllMocks();
  auth.logado = true;
  converter.mockResolvedValue([]);
});

describe("converter-actions", () => {
  it("sem login no Studio, não simula nem converte", async () => {
    auth.logado = false;
    await expect(verConversaoAction()).rejects.toThrow("REDIRECT");
    await expect(aplicarConversaoAction()).rejects.toThrow("REDIRECT");
    expect(converter).not.toHaveBeenCalled();
  });

  it("simulação não grava; converter grava com o e-mail de quem clicou", async () => {
    await verConversaoAction();
    expect(converter).toHaveBeenLastCalledWith({ dep: "quizzes" }, { aplicar: false });
    await aplicarConversaoAction();
    expect(converter).toHaveBeenLastCalledWith({ dep: "quizzes" }, { aplicar: true, autor: "vitral@example.com" });
    expect(revalidatePath).toHaveBeenCalledWith("/studio");
  });
});
