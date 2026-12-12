import { beforeEach, describe, expect, it, vi } from "vitest";

const servico = vi.hoisted(() => ({ importarComoQuizNovo: vi.fn(), importarParaQuizExistente: vi.fn() }));
const revalidatePath = vi.hoisted(() => vi.fn());
const requireStudioUser = vi.hoisted(() => vi.fn(async () => ({ email: "vitral@example.com" })));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/features/auth/require-studio-user", () => ({ requireStudioUser }));
vi.mock("./server", () => ({ servicoImportacao: () => servico }));

import { importarComoQuizNovoAction, importarParaQuizExistenteAction } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
beforeEach(() => vi.clearAllMocks());

describe("actions de importação", () => {
  it("exigem o usuário do Studio antes de qualquer coisa", async () => {
    requireStudioUser.mockRejectedValueOnce(new Error("redirect"));
    await expect(importarComoQuizNovoAction(ID, "pt-BR", "x")).rejects.toThrow("redirect");
    expect(servico.importarComoQuizNovo).not.toHaveBeenCalled();
  });

  it("quiz novo: passa o e-mail de quem está logado", async () => {
    servico.importarComoQuizNovo.mockResolvedValue({ success: true, data: { quizId: "q" } });
    const r = await importarComoQuizNovoAction(ID, "es-419", "Clon", ["a1"], "encaixar");
    expect(r.success).toBe(true);
    expect(servico.importarComoQuizNovo).toHaveBeenCalledWith(ID, "es-419", "Clon", "vitral@example.com", { telas: ["a1"], modoNavegacao: "encaixar" });
  });

  it("existente: valida e repassa", async () => {
    servico.importarParaQuizExistente.mockResolvedValue({ success: true, data: {} });
    await importarParaQuizExistenteAction(ID, ID, ["a1"], "step_0001", "ramificar", "pt-BR");
    expect(servico.importarParaQuizExistente).toHaveBeenCalledWith(ID, ID, ["a1"], "step_0001", "ramificar", "pt-BR", "vitral@example.com");
    expect(revalidatePath).toHaveBeenCalledWith(`/studio/quizzes/${ID}`);
  });

  it("recusa pedido inválido sem chamar o serviço", async () => {
    for (const r of [
      await importarComoQuizNovoAction("x", "pt-BR", "n"),
      await importarComoQuizNovoAction(ID, "klingon", "n"),
      await importarComoQuizNovoAction(ID, "pt-BR", "n", []),
      await importarParaQuizExistenteAction(ID, ID, [], null, "encaixar", "pt-BR"),
      await importarParaQuizExistenteAction(ID, ID, ["a"], "../x", "encaixar", "pt-BR"),
      await importarParaQuizExistenteAction(ID, ID, ["a"], null, "outro" as never, "pt-BR"),
    ]) expect(r).toEqual({ success: false, error: "Pedido inválido" });
    expect(servico.importarComoQuizNovo).not.toHaveBeenCalled();
    expect(servico.importarParaQuizExistente).not.toHaveBeenCalled();
  });
});
