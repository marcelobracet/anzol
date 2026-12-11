import type { Captura, Tela } from "./captura";

// Capturas montadas à mão para os testes do mapeamento.
export function tela(id: string, parcial: Partial<Tela> = {}): Tela {
  return {
    id,
    url: `https://exemplo.com/${id}`,
    titulo: id,
    textos: [],
    clicaveis: [],
    campos: [],
    midias: [],
    animacoes: [],
    cores: [],
    fontes: [],
    print: null,
    ...parcial,
  };
}

type ArestaCurta = [de: string, para: string, rotulo?: string, acao?: "opcao" | "continuar" | "formulario"];

export function captura(telas: Tela[], arestas: ArestaCurta[], parcial: Partial<Captura> = {}): Captura {
  return {
    versao: 1,
    origem: "https://exemplo.com",
    idioma: { detectado: "pt", metodo: "html-lang" },
    telas,
    grafo: {
      inicio: telas[0]?.id ?? null,
      nos: telas.map((t) => ({ id: t.id, tipo: "tela" as const })),
      arestas: arestas.map(([de, para, rotulo = "Continuar", acao = "continuar"]) => ({ de, para, rotulo, acao })),
    },
    midias: [],
    fontes: [],
    cores: [],
    avisos: [],
    ...parcial,
  };
}
