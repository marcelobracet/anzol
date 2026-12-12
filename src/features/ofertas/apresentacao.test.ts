import { describe, expect, it } from "vitest";
import { conteudoLabel, estadoDosPassos, linkCurto, percentual, quandoLabel, tamanhoLabel } from "./apresentacao";
import type { OfertaResumo } from "./types";

const base: OfertaResumo = {
  id: "1", fonteId: "abc", url: "u", titulo: null, status: "pronta", motivo: null, progresso: {}, porPasta: {}, totalBytes: 0,
  worker: null, capturaStatus: null, criadoEm: "", atualizadoEm: "", pegoEm: null,
};

describe("apresentação das ofertas", () => {
  it("tamanhos e links", () => {
    expect(tamanhoLabel(512)).toBe("512 B");
    expect(tamanhoLabel(214 * 1024 * 1024)).toBe("214 MB");
    expect(tamanhoLabel(1.5 * 1024 ** 3)).toBe("1,5 GB");
    expect(linkCurto("https://quiz.mimika-app.com/quiz?variant=emailtraf")).toBe("quiz.mimika-app.com/quiz?variant=emailtraf");
  });

  it("quando: hoje, ontem e data", () => {
    const agora = new Date("2026-12-12T21:10:00Z"); // 18:10 em Brasília
    expect(quandoLabel("2026-12-12T21:02:00Z", agora)).toBe("Hoje 18:02");
    expect(quandoLabel("2026-12-12T00:40:00Z", agora)).toBe("Ontem 21:40");
    expect(quandoLabel("2026-12-01T15:00:00Z", agora)).toBe("01/12 12:00");
  });

  it("coluna Conteúdo", () => {
    expect(conteudoLabel({ ...base, porPasta: { ADS: 7, FUNIL: 7 }, capturaStatus: "pronta" })).toBe("7 anúncios · 7 arquivos de funil · quiz capturado");
    expect(conteudoLabel({ ...base, status: "coletando", progresso: { arquivosFeitos: 12, arquivosTotal: 19 } })).toBe("Baixando 12 de 19 arquivos");
    expect(conteudoLabel({ ...base, status: "parou", motivo: "sessao_expirada" })).toBe("Sessão do Swipe Offers expirou");
  });

  it("passos da coleta", () => {
    expect(estadoDosPassos("na_fila", undefined)).toEqual(["esperando", "esperando", "esperando", "esperando", "esperando"]);
    expect(estadoDosPassos("coletando", "baixar")).toEqual(["feito", "feito", "agora", "esperando", "esperando"]);
    expect(estadoDosPassos("parou", "abrir")[0]).toBe("parou");
    expect(percentual(12, 19)).toBe(63);
    expect(percentual(undefined, 0)).toBe(0);
  });
});
