import { beforeEach, describe, expect, it } from "vitest";
import { createInMemoryHistoricoRepository } from "@/features/propostas/in-memory-repository";
import { createInMemoryQuizRepository } from "@/features/quiz/in-memory-repository";
import { createQuizService } from "@/features/quiz/service";
import { createInMemoryCapturaRepository } from "./capturas";
import { captura, tela } from "./fixtures";
import { criarQuizDeCaptura, idiomaDoQuiz, slugDoNome, type NovoQuizDeps } from "./novo-quiz";

const CAPTURA_ID = "0b6f7e0e-6a43-4d6e-9d1c-3f0f3a2b9c11";
const AUTOR = "vitral@example.com";

// a → b (X) ou c (Y); b e c → d. c só aparece num ramo.
const funil = () =>
  captura(
    [
      tela("a", { textos: ["Descubra seu perfil"], clicaveis: [{ rotulo: "Começar", tag: "button", destino: "interno" }] }),
      tela("b", { textos: ["Qual seu objetivo?"], clicaveis: [{ rotulo: "Emagrecer", tag: "button", destino: "interno" }, { rotulo: "Ganhar", tag: "button", destino: "interno" }] }),
      tela("c", { textos: ["Uma dica só para quem quer ganhar"] }),
      tela("d", { textos: ["Obrigado por responder"] }),
    ],
    [["a", "b", "Começar"], ["b", "c", "Emagrecer", "opcao"], ["b", "d", "Ganhar", "opcao"], ["c", "d", "Continuar"]],
  );

let capturas: ReturnType<typeof createInMemoryCapturaRepository>;
let repo: ReturnType<typeof createInMemoryQuizRepository>;
let deps: NovoQuizDeps;
let traduzidos: string[][];
let pastas: string[];

beforeEach(() => {
  repo = createInMemoryQuizRepository();
  capturas = createInMemoryCapturaRepository([{ id: CAPTURA_ID, status: "pronta", resultado: funil(), quizId: null }]);
  traduzidos = [];
  pastas = [];
  deps = {
    capturas,
    quizzes: createQuizService(repo, createInMemoryHistoricoRepository()),
    subirMidias: async (_c, id) => {
      pastas.push(id);
      return { midias: new Map(), avisos: [] };
    },
    tradutor: { async traduzir(textos) { traduzidos.push(textos); return textos.map((t) => `ES ${t}`); } },
  };
});

const entrada = (parcial: Partial<Parameters<typeof criarQuizDeCaptura>[1]> = {}) => ({ capturaId: CAPTURA_ID, nome: "Nutri Bebê · Quiz LATAM", idioma: "es-419", modo: "ramificar" as const, autor: AUTOR, ...parcial });

describe("criarQuizDeCaptura", () => {
  it("cria o rascunho traduzido, liga a captura e devolve o resumo do mapeamento", async () => {
    const r = await criarQuizDeCaptura(deps, entrada());
    if (!r.success) throw new Error(r.error);
    const quiz = await repo.findById(r.data.quizId);
    expect(quiz).toMatchObject({ name: "Nutri Bebê · Quiz LATAM", locale: "es-MX", currency: "MXN", status: "draft", createdBy: AUTOR });
    expect(quiz?.slug).toMatch(/^nutri-bebe-quiz-latam-[a-z0-9]{6}$/);
    expect(quiz?.draftDocument.steps.length).toBe(r.data.importacao.etapas);
    expect(quiz?.draftDocument.steps[0].name).toContain("ES");
    expect(r.data.importacao).toMatchObject({ origem: "captura" });
    expect(r.data.avisos.join(" ")).toContain("es-MX"); // es-419 gravado como es-MX
    expect(capturas.linhas.get(CAPTURA_ID)?.quizId).toBe(r.data.quizId);
    expect(pastas).toEqual([CAPTURA_ID]);
  });

  it("ramificar mantém a tela de ramo oculta e marcada; encaixar põe tudo na ordem", async () => {
    const ramificado = await criarQuizDeCaptura(deps, entrada({ modo: "ramificar" }));
    const encaixado = await criarQuizDeCaptura(deps, entrada({ modo: "encaixar", nome: "Outro" }));
    if (!ramificado.success || !encaixado.success) throw new Error("falhou");
    const a = (await repo.findById(ramificado.data.quizId))!.draftDocument.steps;
    const b = (await repo.findById(encaixado.data.quizId))!.draftDocument.steps;
    expect(a.some((s) => s.hidden)).toBe(true);
    expect(a.some((s) => s.name.includes("SEM EQUIVALENTE"))).toBe(true);
    expect(b.some((s) => s.hidden)).toBe(false);
    expect(b.every((s) => !s.name.includes("SEM EQUIVALENTE"))).toBe(true);
  });

  it("sem idioma o texto fica como veio", async () => {
    const r = await criarQuizDeCaptura(deps, entrada({ idioma: undefined }));
    expect(r.success).toBe(true);
    expect(traduzidos).toEqual([]);
  });

  it("pt-BR grava locale e moeda do Brasil, sem aviso", async () => {
    const r = await criarQuizDeCaptura(deps, entrada({ idioma: "pt-BR" }));
    if (!r.success) throw new Error(r.error);
    expect(await repo.findById(r.data.quizId)).toMatchObject({ locale: "pt-BR", currency: "BRL" });
    expect(r.data.avisos).toEqual([]);
  });

  it("recusa nome vazio e não cria nada", async () => {
    const r = await criarQuizDeCaptura(deps, entrada({ nome: "   " }));
    expect(r.success).toBe(false);
    expect(await repo.list()).toHaveLength(0);
  });

  it("captura inexistente, ainda rodando ou sem resultado dá erro claro e não cria quiz", async () => {
    expect(await criarQuizDeCaptura(deps, entrada({ capturaId: "11111111-1111-4111-8111-111111111111" }))).toMatchObject({ success: false, error: "Captura não encontrada" });
    capturas.linhas.get(CAPTURA_ID)!.status = "capturando";
    expect(await criarQuizDeCaptura(deps, entrada())).toMatchObject({ success: false, error: expect.stringContaining("ainda não terminou") });
    Object.assign(capturas.linhas.get(CAPTURA_ID)!, { status: "pronta", resultado: null });
    expect(await criarQuizDeCaptura(deps, entrada())).toMatchObject({ success: false, error: expect.stringContaining("worker antigo") });
    expect(await repo.list()).toHaveLength(0);
  });

  it("captura já ligada a outro quiz avisa e passa para o novo", async () => {
    capturas.linhas.get(CAPTURA_ID)!.quizId = "99999999-9999-4999-8999-999999999999";
    const r = await criarQuizDeCaptura(deps, entrada());
    if (!r.success) throw new Error(r.error);
    expect(r.data.avisos.join(" ")).toContain("estava ligada a outro quiz");
    expect(capturas.linhas.get(CAPTURA_ID)?.quizId).toBe(r.data.quizId);
  });

  it("captura sem telas vira erro, não exceção", async () => {
    capturas.linhas.get(CAPTURA_ID)!.resultado = { ...funil(), telas: [] };
    const r = await criarQuizDeCaptura(deps, entrada());
    expect(r).toMatchObject({ success: false, error: expect.stringContaining("sem telas") });
  });
});

describe("idiomaDoQuiz e slugDoNome", () => {
  it("es-419 vira es-MX com aviso; idioma que o Studio tem passa direto", () => {
    expect(idiomaDoQuiz(undefined)).toMatchObject({ idioma: "es-419", locale: "es-MX", currency: "MXN" });
    expect(idiomaDoQuiz("es-419").aviso).toContain("es-MX");
    expect(idiomaDoQuiz("en-US")).toMatchObject({ locale: "en-US", currency: "USD", aviso: null });
  });

  it("slug sem acento, em minúsculas, com sufixo único", () => {
    expect(slugDoNome("Yoga Facial · 28 Días")).toMatch(/^yoga-facial-28-dias-[a-z0-9]{6}$/);
    expect(slugDoNome("!!!")).toMatch(/^quiz-[a-z0-9]{6}$/);
    expect(slugDoNome("Mesmo nome")).not.toBe(slugDoNome("Mesmo nome"));
  });
});
