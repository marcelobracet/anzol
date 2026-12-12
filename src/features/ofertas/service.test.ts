import { describe, expect, it } from "vitest";
import { createInMemoryOfertaRepository } from "./in-memory-repository";
import { createOfertaService } from "./service";

const LINK = "https://www.swipeoffers.com.br/swipe-files/i3XSKewZilY2oO7Uio5a";
const novo = () => {
  const repo = createInMemoryOfertaRepository();
  return { repo, service: createOfertaService(repo) };
};

describe("ofertaService", () => {
  it("enfileira um link válido uma vez só e reaproveita a oferta", async () => {
    const { repo, service } = novo();
    const a = await service.enfileirar(LINK, "vitral@x.com");
    expect(a.success && a.data.jaExistia).toBe(false);
    const b = await service.enfileirar(`${LINK}/`, "vitral@x.com");
    expect(b.success && b.data.jaExistia).toBe(true);
    expect(repo.linhas.size).toBe(1);
    expect(a.success && b.success && a.data.id === b.data.id).toBe(true);
  });

  it("link inválido não cria nada", async () => {
    const { repo, service } = novo();
    const r = await service.enfileirar("https://evil.com/swipe-files/i3XSKewZilY2oO7Uio5a", "vitral@x.com");
    expect(r.success).toBe(false);
    expect(repo.linhas.size).toBe(0);
  });

  it("o mesmo link de uma oferta parada volta para a fila", async () => {
    const { repo, service } = novo();
    const r = await service.enfileirar(LINK, "v@x.com");
    if (!r.success) throw new Error("esperava sucesso");
    const linha = repo.linhas.get(r.data.id)!;
    Object.assign(linha, { status: "parou", motivo: "sessao_expirada" });
    await service.enfileirar(LINK, "v@x.com");
    expect(linha.status).toBe("na_fila");
    expect(linha.motivo).toBeNull();
  });

  it("cancelar e recoletar", async () => {
    const { repo, service } = novo();
    const r = await service.enfileirar(LINK, "v@x.com");
    if (!r.success) throw new Error("esperava sucesso");
    const linha = repo.linhas.get(r.data.id)!;
    expect(await service.recoletar(r.data.id)).toEqual({ success: false, error: "A coleta já está em andamento" });
    expect((await service.cancelar(r.data.id)).success).toBe(true);
    expect(linha.status).toBe("cancelada");
    expect((await service.recoletar(r.data.id)).success).toBe(true);
    expect(linha.status).toBe("na_fila");
    expect((await service.cancelar("00000000-0000-4000-8000-000000000000")).success).toBe(false);
  });
});
