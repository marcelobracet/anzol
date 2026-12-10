// Procura a definição do funil: JSON grande com etapas/perguntas, ou __NEXT_DATA__.
const CHAVES_ETAPA = ["type", "question", "pergunta", "title", "titulo", "options", "opcoes", "answers", "choices", "next", "nextStep", "components", "blocks"];

function pontuar(arr: unknown): number {
  if (!Array.isArray(arr) || arr.length < 3) return 0;
  const objs = arr.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));
  if (objs.length < arr.length * 0.8) return 0;
  const media = objs.reduce((n, o) => n + CHAVES_ETAPA.filter((k) => k in o).length, 0) / objs.length;
  return media >= 2 ? arr.length : 0;
}

export function acharEtapas(node: unknown, prof = 0): { caminho: string; etapas: number } | null {
  if (prof > 8 || !node || typeof node !== "object") return null;
  let melhor: { caminho: string; etapas: number } | null = null;
  const tentar = (caminho: string, etapas: number) => { if (etapas && (!melhor || etapas > melhor.etapas)) melhor = { caminho, etapas }; };
  if (Array.isArray(node)) tentar("$", pontuar(node));
  for (const [k, v] of Object.entries(node)) {
    if (Array.isArray(v)) tentar(k, pontuar(v));
    if (v && typeof v === "object") {
      const dentro = acharEtapas(v, prof + 1);
      if (dentro) tentar(`${k}.${dentro.caminho}`, dentro.etapas);
    }
  }
  return melhor;
}

export interface RespostaJson { url: string; body: string }
export interface Definicao { tipo: "json-da-rede" | "next-data"; url: string; dados: unknown; etapas: number; caminho: string }

export function ehLottie(dados: unknown): boolean {
  return !!dados && typeof dados === "object" && "layers" in dados && "fr" in dados && "v" in dados;
}

export function detectarDefinicao(respostas: RespostaJson[], html: string, urlPagina: string): Definicao | null {
  let melhor: Definicao | null = null;
  for (const r of respostas) {
    let dados: unknown;
    try { dados = JSON.parse(r.body); } catch { continue; }
    if (ehLottie(dados)) continue;
    const a = acharEtapas(dados);
    if (a && (!melhor || a.etapas > melhor.etapas)) melhor = { tipo: "json-da-rede", url: r.url, dados, etapas: a.etapas, caminho: a.caminho };
  }
  const m = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (m) {
    try {
      const dados = JSON.parse(m[1]);
      const a = acharEtapas(dados);
      if (a && (!melhor || a.etapas > melhor.etapas)) melhor = { tipo: "next-data", url: urlPagina, dados, etapas: a.etapas, caminho: a.caminho };
    } catch { /* JSON inválido: ignora */ }
  }
  return melhor;
}
