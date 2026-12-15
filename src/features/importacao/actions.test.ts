import { beforeEach, describe, expect, it, vi } from "vitest";

// As actions validam o pedido, pegam o e-mail do Studio e chamam o serviço; aqui a fila, os serviços e a sessão são falsos.
const fila = vi.hoisted(() => ({ enfileirar: vi.fn(), cancelar: vi.fn() }));
const criarQuiz = vi.hoisted(() => vi.fn());
const copiar = vi.hoisted(() => vi.fn());
const quizzes = vi.hoisted(() => ({ findById: vi.fn() }));
const revalidatePath = vi.hoisted(() => vi.fn());
const redirect = vi.hoisted(() => vi.fn((destino: string) => { throw new Error(`REDIRECT ${destino}`); }));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/features/auth/require-studio-user", () => ({ requireStudioUser: async () => ({ email: "vitral@example.com" }) }));
vi.mock("@/features/quiz/server", () => ({ quizService: () => quizzes }));
vi.mock("./server", () => ({ filaCapturas: () => fila, novoQuizDeps: () => ({ dep: "novo" }), copiarDeps: () => ({ dep: "copiar" }) }));
vi.mock("./novo-quiz", () => ({ criarQuizDeCaptura: criarQuiz }));
vi.mock("./copiar", () => ({ copiarEtapas: copiar }));

import { cancelarCapturaAction, copiarEtapasAction, criarQuizDeCapturaAction, enfileirarCapturaAction, etapasDoQuizAction } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const QUIZ = "22222222-2222-4222-8222-222222222222";
const form = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("enfileirarCapturaAction", () => {
  it("enfileira com o e-mail de quem pediu e leva para o acompanhamento", async () => {
    fila.enfileirar.mockResolvedValue(ID);
    await expect(
      enfileirarCapturaAction(null, form({ url: "https://nutribebe.com.br/metodo/", idioma: "es-419", nome: "Nutri", maxTelas: "30", maxCaminhos: "100", maxArquivoMb: "8" })),
    ).rejects.toThrow(`REDIRECT /importar/${ID}`);
    expect(fila.enfileirar).toHaveBeenCalledWith(
      { url: "https://nutribebe.com.br/metodo/", idioma: "es-419", nomeInterno: "Nutri", limites: { maxTelas: 30, maxCaminhos: 100, maxArquivoMb: 8 } },
      "vitral@example.com",
    );
    expect(revalidatePath).toHaveBeenCalledWith("/studio/importar");
  });

  it("link inválido volta como erro e não enfileira", async () => {
    for (const url of ["", "http://exemplo.com/q", "https://localhost/q", "texto"]) {
      const r = await enfileirarCapturaAction(null, form({ url }));
      expect(r).toMatchObject({ success: false });
    }
    expect(fila.enfileirar).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("limite fora da faixa e idioma desconhecido não enfileiram", async () => {
    expect(await enfileirarCapturaAction(null, form({ url: "https://exemplo.com/q", maxTelas: "0" }))).toMatchObject({ success: false });
    expect(await enfileirarCapturaAction(null, form({ url: "https://exemplo.com/q", idioma: "xx-XX" }))).toMatchObject({ success: false });
    expect(fila.enfileirar).not.toHaveBeenCalled();
  });

  it("campos em branco usam o padrão (es-419, 40 telas)", async () => {
    fila.enfileirar.mockResolvedValue(ID);
    await expect(enfileirarCapturaAction(null, form({ url: "https://exemplo.com/q", idioma: "", nome: "", maxTelas: "" }))).rejects.toThrow("REDIRECT");
    expect(fila.enfileirar.mock.calls[0][0]).toMatchObject({ idioma: "es-419", nomeInterno: null, limites: { maxTelas: 40, maxCaminhos: 200, maxArquivoMb: 10 } });
  });
});

describe("cancelarCapturaAction", () => {
  it("cancela e diz se mudou alguma coisa", async () => {
    fila.cancelar.mockResolvedValue(true);
    expect(await cancelarCapturaAction(ID)).toEqual({ success: true, data: { cancelada: true } });
    expect(fila.cancelar).toHaveBeenCalledWith(ID);
    expect(revalidatePath).toHaveBeenCalledWith(`/studio/importar/${ID}`);
    fila.cancelar.mockResolvedValue(false);
    expect(await cancelarCapturaAction(ID)).toEqual({ success: true, data: { cancelada: false } });
  });

  it("id inválido não chega na fila", async () => {
    for (const id of ["", "abc", "../etc", 7 as unknown as string]) expect(await cancelarCapturaAction(id)).toEqual({ success: false, error: "Pedido inválido" });
    expect(fila.cancelar).not.toHaveBeenCalled();
  });
});

describe("criarQuizDeCapturaAction", () => {
  const pedido = { capturaId: ID, nome: "Nutri Bebê", idioma: "es-419", modo: "ramificar" as const };
  const ok = { quizId: QUIZ, revisao: 1, importacao: { origem: "captura" }, avisos: [] };

  it("cria em nome de quem está logado e devolve o quiz para abrir no editor", async () => {
    criarQuiz.mockResolvedValue({ success: true, data: ok });
    const r = await criarQuizDeCapturaAction(pedido);
    expect(r).toEqual({ success: true, data: ok });
    expect(criarQuiz).toHaveBeenCalledWith({ dep: "novo" }, { ...pedido, autor: "vitral@example.com" });
    expect(revalidatePath).toHaveBeenCalledWith("/studio");
  });

  it("repassa o erro do serviço", async () => {
    criarQuiz.mockResolvedValue({ success: false, error: "A captura ainda não terminou (status: capturando)" });
    expect(await criarQuizDeCapturaAction(pedido)).toEqual({ success: false, error: "A captura ainda não terminou (status: capturando)" });
  });

  it("recusa pedido inválido sem chamar o serviço", async () => {
    for (const p of [
      { ...pedido, capturaId: "x" },
      { ...pedido, nome: "  " },
      { ...pedido, nome: "n".repeat(121) },
      { ...pedido, modo: "outro" as never },
      { ...pedido, idioma: "klingon" },
    ]) {
      expect(await criarQuizDeCapturaAction(p)).toEqual({ success: false, error: "Pedido inválido" });
    }
    expect(criarQuiz).not.toHaveBeenCalled();
  });

  it("idioma é opcional (texto como veio)", async () => {
    criarQuiz.mockResolvedValue({ success: true, data: ok });
    const r = await criarQuizDeCapturaAction({ capturaId: ID, nome: "N", modo: "encaixar" });
    expect(r.success).toBe(true);
  });
});

describe("copiarEtapasAction", () => {
  const pedido = { capturaId: ID, quizId: QUIZ, telas: ["a", "b"], aposEtapa: null, modo: "encaixar" as const, idioma: "es-419" };
  const ok = { propostaId: "p1", revisaoBase: 3, etapas: 2, itens: 2, avisos: [], relatorio: [] };

  it("gera a proposta no quiz escolhido, com o autor, e revalida o quiz", async () => {
    copiar.mockResolvedValue({ success: true, data: ok });
    const r = await copiarEtapasAction(pedido);
    expect(r).toEqual({ success: true, data: ok });
    expect(copiar).toHaveBeenCalledWith({ dep: "copiar" }, { ...pedido, autor: "vitral@example.com" });
    expect(revalidatePath).toHaveBeenCalledWith(`/studio/quizzes/${QUIZ}`);
  });

  it("recusa lista de telas vazia ou grande demais, modo errado e etapa inválida", async () => {
    for (const p of [
      { ...pedido, telas: [] },
      { ...pedido, telas: Array.from({ length: 201 }, (_, i) => `t${i}`) },
      { ...pedido, modo: "x" as never },
      { ...pedido, aposEtapa: "" },
      { ...pedido, quizId: "nao-e-id" },
    ]) {
      expect(await copiarEtapasAction(p)).toEqual({ success: false, error: "Pedido inválido" });
    }
    expect(copiar).not.toHaveBeenCalled();
  });

  it("erro do serviço volta sem revalidar", async () => {
    copiar.mockResolvedValue({ success: false, error: "A etapa escolhida não existe no quiz", codigo: "etapa" });
    expect(await copiarEtapasAction({ ...pedido, aposEtapa: "s1" })).toEqual({ success: false, error: "A etapa escolhida não existe no quiz" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("etapasDoQuizAction", () => {
  it("lista as etapas do rascunho", async () => {
    quizzes.findById.mockResolvedValue({ status: "draft", draftDocument: { steps: [{ id: "s1", name: "Boas-vindas" }, { id: "s2", name: "" }] } });
    expect(await etapasDoQuizAction(QUIZ)).toEqual({ success: true, data: [{ id: "s1", nome: "Boas-vindas" }, { id: "s2", nome: "s2" }] });
  });

  it("quiz arquivado ou que não existe, e id ruim", async () => {
    quizzes.findById.mockResolvedValueOnce(null);
    expect(await etapasDoQuizAction(QUIZ)).toEqual({ success: false, error: "Quiz não encontrado" });
    quizzes.findById.mockResolvedValueOnce({ status: "archived", draftDocument: { steps: [] } });
    expect(await etapasDoQuizAction(QUIZ)).toEqual({ success: false, error: "Quiz não encontrado" });
    expect(await etapasDoQuizAction("x")).toEqual({ success: false, error: "Pedido inválido" });
  });
});
