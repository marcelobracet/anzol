import type { Capturada } from "./captura";

/** Traduz textos para o idioma alvo (ex.: es-419), mesma ordem e mesma quantidade na saída. */
export interface Tradutor {
  traduzir(textos: string[], idioma: string): Promise<string[]>;
}

/** Mantém o texto como está (sem chave de API ou idioma igual ao do original). */
export const tradutorNulo: Tradutor = { async traduzir(textos) { return [...textos]; } };

const MODELO = "claude-haiku-5-5";
const LOTE = 80;

type Fetch = typeof fetch;

/** Usa a API de mensagens da Anthropic por fetch (o projeto não tem o SDK). */
export function tradutorAnthropic(chave: string, doFetch: Fetch = fetch): Tradutor {
  async function lote(textos: string[], idioma: string): Promise<string[]> {
    const resposta = await doFetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": chave, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODELO,
        max_tokens: 8000,
        system:
          `Você traduz textos de telas de um quiz de vendas para o idioma ${idioma}. Mantenha o tom, os emojis, a pontuação e os símbolos. ` +
          "Não traduza nomes de marca. Responda somente com um array JSON de strings, na mesma ordem e com a mesma quantidade de itens da entrada.",
        messages: [{ role: "user", content: JSON.stringify(textos) }],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!resposta.ok) throw new Error(`Tradução falhou (HTTP ${resposta.status})`);
    const corpo = (await resposta.json()) as { content?: { type: string; text?: string }[] };
    const texto = corpo.content?.find((c) => c.type === "text")?.text ?? "";
    const json = texto.slice(texto.indexOf("["), texto.lastIndexOf("]") + 1);
    let saida: unknown;
    try {
      saida = JSON.parse(json);
    } catch {
      throw new Error("Tradução devolveu algo que não é JSON");
    }
    if (!Array.isArray(saida) || saida.length !== textos.length || saida.some((s) => typeof s !== "string")) {
      throw new Error("Tradução devolveu quantidade diferente de textos");
    }
    return saida as string[];
  }

  return {
    async traduzir(textos, idioma) {
      const saida: string[] = [];
      for (let i = 0; i < textos.length; i += LOTE) saida.push(...(await lote(textos.slice(i, i + LOTE), idioma)));
      return saida;
    },
  };
}

/** Com `ANTHROPIC_API_KEY` usa a Anthropic; sem ela, mantém o texto. */
export function tradutorPadrao(env: Record<string, string | undefined> = process.env): Tradutor {
  const chave = env.ANTHROPIC_API_KEY?.trim();
  return chave ? tradutorAnthropic(chave) : tradutorNulo;
}

/**
 * Cópia da captura com textos, rótulos e placeholders traduzidos. Cada texto distinto é traduzido uma vez,
 * então um rótulo de opção continua igual ao da aresta que leva a ele.
 */
export async function traduzirCaptura(captura: Capturada, idioma: string, tradutor: Tradutor): Promise<Capturada> {
  const unicos = new Set<string>();
  const ver = (s: string) => s.trim() && unicos.add(s);
  for (const t of captura.telas) {
    t.textos.forEach(ver);
    t.clicaveis.forEach((c) => ver(c.rotulo));
    t.campos.forEach((c) => ver(c.placeholder));
  }
  captura.grafo.arestas.forEach((a) => ver(a.rotulo));
  const lista = [...unicos];
  const traduzidos = lista.length ? await tradutor.traduzir(lista, idioma) : [];
  if (traduzidos.length !== lista.length) throw new Error("O tradutor devolveu quantidade diferente de textos");
  const mapa = new Map(lista.map((s, i) => [s, traduzidos[i]]));
  const t = (s: string) => mapa.get(s) ?? s;
  return {
    ...captura,
    telas: captura.telas.map((tela) => ({
      ...tela,
      textos: tela.textos.map(t),
      clicaveis: tela.clicaveis.map((c) => ({ ...c, rotulo: t(c.rotulo) })),
      campos: tela.campos.map((c) => ({ ...c, placeholder: t(c.placeholder) })),
    })),
    grafo: { ...captura.grafo, arestas: captura.grafo.arestas.map((a) => ({ ...a, rotulo: t(a.rotulo) })) },
  };
}
