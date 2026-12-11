import { describe, expect, it, vi } from "vitest";
import { captura, tela } from "./fixtures";
import { subirMidias } from "./subir-midias";

const credenciais = { cloudName: "demo", apiKey: "chave", apiSecret: "segredo" };
const midia = (url: string, tipo: "imagem" | "gif" | "video" = "imagem") => ({ url, tipo, largura: null, altura: null, arquivo: null, bytes: null, telas: ["a"] });

describe("subirMidias", () => {
  it("envia imagens https e devolve o mapa por URL", async () => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const arquivo = (init!.body as FormData).get("file") as string;
      return Response.json({ public_id: `anzol/importacao/${arquivo.split("/").pop()}`, width: 10, height: 20 });
    });
    const c = captura([tela("a")], [], { midias: [midia("https://cdn/a.png"), midia("https://cdn/b.gif", "gif"), midia("http://cdn/c.png"), midia("https://cdn/v.mp4", "video")] });
    const { midias, avisos } = await subirMidias(c, credenciais, { fetch: fetch as unknown as typeof globalThis.fetch, agora: () => 1 });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(midias.get("https://cdn/a.png")).toEqual({ kind: "image", publicId: "anzol/importacao/a.png", width: 10, height: 20, alt: "" });
    expect(midias.get("https://cdn/b.gif")?.kind).toBe("animated");
    expect(avisos).toEqual([]);
    const corpo = fetch.mock.calls[0][1]!.body as FormData;
    expect(corpo.get("signature")).toMatch(/^[0-9a-f]{40}$/);
    expect(corpo.get("folder")).toBe("anzol/importacao");
  });

  it("falha numa imagem vira aviso e não derruba as outras", async () => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
      ((init!.body as FormData).get("file") as string).endsWith("ruim.png")
        ? Response.json({ error: { message: "Resource not found" } }, { status: 400 })
        : Response.json({ public_id: "ok", width: 1, height: 1 }),
    );
    const c = captura([tela("a")], [], { midias: [midia("https://cdn/ruim.png"), midia("https://cdn/boa.png")] });
    const { midias, avisos } = await subirMidias(c, credenciais, { fetch: fetch as unknown as typeof globalThis.fetch });
    expect([...midias.keys()]).toEqual(["https://cdn/boa.png"]);
    expect(avisos).toEqual(["Imagem não enviada (Resource not found): https://cdn/ruim.png"]);
  });

  it("nunca passa de 4 envios ao mesmo tempo", async () => {
    let ativos = 0;
    let pico = 0;
    const fetch = vi.fn(async () => {
      pico = Math.max(pico, ++ativos);
      await new Promise((r) => setTimeout(r, 5));
      ativos--;
      return Response.json({ public_id: "x", width: 1, height: 1 });
    });
    const c = captura([tela("a")], [], { midias: Array.from({ length: 10 }, (_, i) => midia(`https://cdn/${i}.png`)) });
    await subirMidias(c, credenciais, { fetch: fetch as unknown as typeof globalThis.fetch });
    expect(fetch).toHaveBeenCalledTimes(10);
    expect(pico).toBe(4);
  });
});
