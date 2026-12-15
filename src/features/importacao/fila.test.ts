import { describe, expect, it } from "vitest";
import { createInMemoryFilaCapturas } from "./fila";
import { LIMITES_PADRAO } from "./link";

const pedido = { url: "https://exemplo.com/quiz", idioma: "es-419", nomeInterno: null, limites: { ...LIMITES_PADRAO } };

describe("fila de capturas (memória)", () => {
  it("enfileira como na_fila, com quem pediu", async () => {
    const fila = createInMemoryFilaCapturas();
    const id = await fila.enfileirar(pedido, "vitral@example.com");
    expect(await fila.buscar(id)).toMatchObject({ id, status: "na_fila", url: pedido.url, idioma: "es-419", criadoPor: "vitral@example.com", limites: LIMITES_PADRAO });
  });

  it("lista a mais nova primeiro e respeita o limite", async () => {
    let t = 0;
    const fila = createInMemoryFilaCapturas(() => new Date(Date.UTC(2026, 11, 14, 12, 0, t++)));
    const a = await fila.enfileirar(pedido, "x");
    const b = await fila.enfileirar(pedido, "x");
    await fila.enfileirar(pedido, "x");
    const lista = await fila.listar(2);
    expect(lista).toHaveLength(2);
    expect(lista.map((l) => l.id)).not.toContain(a);
    expect(lista[0].criadoEm > lista[1].criadoEm).toBe(true);
    expect(lista.map((l) => l.id)).toContain(b);
  });

  it("cancela quem está na fila ou capturando, uma vez só", async () => {
    const fila = createInMemoryFilaCapturas();
    const id = await fila.enfileirar(pedido, "x");
    expect(await fila.cancelar(id)).toBe(true);
    expect((await fila.buscar(id))?.status).toBe("cancelada");
    expect(await fila.cancelar(id)).toBe(false);
  });

  it("não cancela captura que já terminou nem id que não existe", async () => {
    const fila = createInMemoryFilaCapturas();
    const id = await fila.enfileirar(pedido, "x");
    fila.linhas.get(id)!.status = "pronta";
    expect(await fila.cancelar(id)).toBe(false);
    expect((await fila.buscar(id))?.status).toBe("pronta");
    expect(await fila.cancelar("nao-existe")).toBe(false);
  });

  it("buscar devolve cópia: mexer nela não muda a fila", async () => {
    const fila = createInMemoryFilaCapturas();
    const id = await fila.enfileirar(pedido, "x");
    const copia = await fila.buscar(id);
    copia!.status = "falhou";
    expect((await fila.buscar(id))?.status).toBe("na_fila");
  });
});
