import { describe, expect, it } from "vitest";
import {
  avisoDoWorker,
  classificarMarca,
  contarMarcas,
  contarMidias,
  contarRamos,
  linhasDoResultado,
  marcasDaEtapa,
  midiaLabel,
  passoAtual,
  tempoDecorrido,
  tipoAoVivo,
  tipoLabel,
} from "./apresentacao";
import { captura, tela } from "./fixtures";
import type { ItemRelatorio } from "./mapear";

const item = (parcial: Partial<ItemRelatorio>): ItemRelatorio => ({ stepId: "s", telaId: "a", tipo: "info", situacao: "igual", motivo: "", marcacoes: [], ...parcial });
const T0 = new Date("2026-12-14T12:00:00Z");
const minAtras = (m: number) => new Date(T0.getTime() - m * 60_000).toISOString();

describe("marcações", () => {
  it("classifica os três tipos", () => {
    expect(classificarMarca("[IMG: 03-mamas]")).toMatchObject({ tipo: "img", rotulo: "[IMG]" });
    expect(classificarMarca("[TROCAR: número]")).toMatchObject({ tipo: "trocar", rotulo: "[TROCAR]" });
    expect(classificarMarca('[SEM EQUIVALENTE: ramo de "Sim"]')).toMatchObject({ tipo: "sem", rotulo: "[SEM EQUIVALENTE]" });
  });

  it("um chip por tipo, na ordem em que aparecem", () => {
    const m = marcasDaEtapa(["[IMG: 01-a]", "[IMG: 02-b]", "[TROCAR]", "[SEM EQUIVALENTE: lottie]"]);
    expect(m.map((x) => x.tipo)).toEqual(["img", "trocar", "sem"]);
  });

  it("conta todas as marcações do relatório, não só uma por etapa", () => {
    const r = [item({ marcacoes: ["[IMG: 01-a]", "[IMG: 02-b]"] }), item({ marcacoes: ["[TROCAR]", '[SEM EQUIVALENTE: ramo de "x"]'] }), item({})];
    expect(contarMarcas(r)).toEqual({ img: 2, trocar: 1, sem: 1 });
    expect(contarRamos(r)).toBe(1);
  });
});

describe("linhasDoResultado", () => {
  const c = captura(
    [
      tela("a", { textos: ["¿Cuántos meses tiene tu bebé?"], clicaveis: [{ rotulo: "0 a 6", tag: "button", destino: "interno" }, { rotulo: "6 a 12", tag: "button", destino: "interno" }, { rotulo: "Comprar", tag: "a", destino: "checkout" }] }),
      tela("b", { titulo: "Prova", textos: [], midias: ["https://x/1.png"] }),
      tela("c", { titulo: "", textos: [] }),
    ],
    [],
    { midias: [{ url: "https://x/1.png", tipo: "imagem", largura: 1, altura: 1, arquivo: "1.png", bytes: 1, telas: ["b"] }] },
  );
  const relatorio = [item({ telaId: "a", tipo: "question" }), item({ telaId: "b", tipo: "socialProof", marcacoes: ["[IMG: 02-prova]"] })];

  it("junta tela e relatório: tipo, opções, mídia e marcas", () => {
    const l = linhasDoResultado(c, relatorio);
    expect(l[0]).toMatchObject({ numero: 1, titulo: "¿Cuántos meses tiene tu bebé?", tipoRotulo: "Pergunta", opcoes: 2, marcas: [] });
    expect(l[1]).toMatchObject({ numero: 2, titulo: "Prova", tipoRotulo: "Prova social", opcoes: null, midia: "1 imagem" });
    expect(l[1].marcas.map((m) => m.tipo)).toEqual(["img"]);
  });

  it("tela sem item no relatório foi fundida em outra e tem título de reserva", () => {
    const l = linhasDoResultado(c, relatorio)[2];
    expect(l).toMatchObject({ fundida: true, titulo: "Tela 3", tipoRotulo: "Vira variante do resultado" });
  });

  it("plural de mídia", () => {
    const m = captura([tela("a", { midias: ["u1", "u2", "u3"] })], [], {
      midias: ["u1", "u2"].map((url) => ({ url, tipo: "imagem" as const, largura: 1, altura: 1, arquivo: null, bytes: 1, telas: ["a"] })).concat([{ url: "u3", tipo: "gif" as never, largura: 1, altura: 1, arquivo: null, bytes: 1, telas: ["a"] }]),
    });
    expect(midiaLabel(m, "a")).toBe("2 imagens, 1 GIF");
    expect(midiaLabel(m, "zzz")).toBe("");
  });
});

describe("avisoDoWorker", () => {
  const base = { worker: null, pegoEm: null, batimentoEm: null };
  it("fila há mais de 3 min é worker parado; antes disso, não", () => {
    expect(avisoDoWorker({ ...base, status: "na_fila", criadoEm: minAtras(1) }, T0)).toBeNull();
    const a = avisoDoWorker({ ...base, status: "na_fila", criadoEm: minAtras(7) }, T0);
    expect(a?.tipo).toBe("fila_parada");
    expect(a?.mensagem).toContain("7 min");
  });

  it("capturando sem batimento há mais de 2 min avisa com o nome do worker", () => {
    const ok = avisoDoWorker({ status: "capturando", criadoEm: minAtras(10), pegoEm: minAtras(9), batimentoEm: minAtras(0.2), worker: "vps-a" }, T0);
    expect(ok).toBeNull();
    const a = avisoDoWorker({ status: "capturando", criadoEm: minAtras(10), pegoEm: minAtras(9), batimentoEm: minAtras(4), worker: "vps-a" }, T0);
    expect(a?.tipo).toBe("sem_batimento");
    expect(a?.mensagem).toContain("vps-a");
  });

  it("sem batimento ainda usa a hora em que foi pega", () => {
    expect(avisoDoWorker({ status: "capturando", criadoEm: minAtras(9), pegoEm: minAtras(5), batimentoEm: null, worker: null }, T0)?.tipo).toBe("sem_batimento");
  });

  it("captura terminada nunca avisa", () => {
    for (const status of ["pronta", "parou_no_limite", "falhou", "cancelada"] as const) {
      expect(avisoDoWorker({ ...base, status, criadoEm: minAtras(60) }, T0)).toBeNull();
    }
  });
});

describe("passos e rótulos", () => {
  it("passo atual da importação", () => {
    expect(passoAtual(null)).toBe(1);
    expect(passoAtual({ status: "na_fila", quizId: null })).toBe(2);
    expect(passoAtual({ status: "capturando", quizId: null })).toBe(2);
    expect(passoAtual({ status: "pronta", quizId: null })).toBe(3);
    expect(passoAtual({ status: "parou_no_limite", quizId: null })).toBe(3);
    expect(passoAtual({ status: "pronta", quizId: "q" })).toBe(4);
  });

  it("tempo decorrido", () => {
    expect(tempoDecorrido(minAtras(0.5), T0)).toBe("30 s");
    expect(tempoDecorrido(new Date(T0.getTime() - 100_000).toISOString(), T0)).toBe("1 min 40 s");
    expect(tempoDecorrido(minAtras(75), T0)).toBe("1 h 15 min");
    expect(tempoDecorrido(null, T0)).toBe("");
  });

  it("tipo de etapa em português e tipo desconhecido passa como veio", () => {
    expect(tipoLabel("leadForm")).toBe("Captura de lead");
    expect(tipoLabel("novo-tipo")).toBe("novo-tipo");
  });

  it("palpite de tipo de uma tela que acabou de chegar", () => {
    const base = { campos: [], clicaveis: [], midias: [] };
    expect(tipoAoVivo({ ...base, clicaveis: [{ rotulo: "a", tag: "b", destino: "interno" }, { rotulo: "b", tag: "b", destino: "interno" }] })).toBe("Pergunta");
    expect(tipoAoVivo({ ...base, campos: [{ tag: "input", tipo: "email", nome: "e", placeholder: "", obrigatorio: true }] })).toBe("Formulário");
    expect(tipoAoVivo({ ...base, clicaveis: [{ rotulo: "Comprar", tag: "a", destino: "checkout" }] })).toBe("Resultado");
    expect(tipoAoVivo(base)).toBe("Informação");
  });

  it("mídias distintas entre as telas", () => {
    expect(contarMidias([{ midias: ["a", "b"] }, { midias: ["b", "c"] }])).toBe(3);
  });
});
