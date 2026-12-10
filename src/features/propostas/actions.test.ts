import { beforeEach, describe, expect, it, vi } from "vitest";

// As actions só validam o pedido, pegam o e-mail do Studio e chamam o serviço; aqui o serviço e a sessão são falsos.
const service = vi.hoisted(() => ({
  aceitar: vi.fn(),
  recusar: vi.fn(),
  desfazer: vi.fn(),
}));
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/features/auth/require-studio-user", () => ({ requireStudioUser: async () => ({ email: "vitral@example.com" }) }));
vi.mock("./server", () => ({ propostaService: () => service }));

import { aceitarItensAction, desfazerAction, recusarItensAction } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const decisao = { proposta: { quizId: "q-1" }, aplicados: [], obsoletos: [] };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("aceitarItensAction", () => {
  it("sem lista de itens aceita todos os pendentes, em nome de quem está logado", async () => {
    service.aceitar.mockResolvedValue({ success: true, data: decisao });
    const r = await aceitarItensAction(ID);
    expect(r.success).toBe(true);
    expect(service.aceitar).toHaveBeenCalledWith(ID, "todos", "vitral@example.com");
    expect(revalidatePath).toHaveBeenCalledWith("/studio/quizzes/q-1");
  });

  it("repassa os itens escolhidos", async () => {
    service.aceitar.mockResolvedValue({ success: true, data: decisao });
    await aceitarItensAction(ID, ["etapa:abc", "tema"]);
    expect(service.aceitar).toHaveBeenCalledWith(ID, ["etapa:abc", "tema"], "vitral@example.com");
  });

  it("recusa pedido inválido sem chamar o serviço", async () => {
    for (const [pid, itens] of [
      ["não-é-id", undefined],
      [ID, []],
      [ID, ["ITEM COM ESPAÇO"]],
      [ID, Array.from({ length: 201 }, (_, i) => `etapa:${i}`)],
    ] as const) {
      const r = await aceitarItensAction(pid, itens as string[] | undefined);
      expect(r).toEqual({ success: false, error: "Pedido inválido" });
    }
    expect(service.aceitar).not.toHaveBeenCalled();
  });

  it("devolve o erro do serviço e não revalida", async () => {
    service.aceitar.mockResolvedValue({ success: false, error: "Essa proposta já foi decidida" });
    const r = await aceitarItensAction(ID);
    expect(r).toEqual({ success: false, error: "Essa proposta já foi decidida" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("recusarItensAction", () => {
  it("chama recusar, não aceitar", async () => {
    service.recusar.mockResolvedValue({ success: true, data: decisao });
    await recusarItensAction(ID, ["tema"]);
    expect(service.recusar).toHaveBeenCalledWith(ID, ["tema"], "vitral@example.com");
    expect(service.aceitar).not.toHaveBeenCalled();
  });
});

describe("desfazerAction", () => {
  it("desfaz a entrada e revalida o quiz", async () => {
    service.desfazer.mockResolvedValue({ success: true, data: { quiz: { id: "q-1" }, aplicados: [], ignorados: [] } });
    const r = await desfazerAction(ID);
    expect(r.success).toBe(true);
    expect(service.desfazer).toHaveBeenCalledWith(ID, "vitral@example.com");
    expect(revalidatePath).toHaveBeenCalledWith("/studio/quizzes/q-1");
  });

  it("recusa id inválido", async () => {
    expect(await desfazerAction("x")).toEqual({ success: false, error: "Pedido inválido" });
    expect(service.desfazer).not.toHaveBeenCalled();
  });
});
