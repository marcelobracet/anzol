import type { Capturada } from "./captura";

const tela = (id: string, p: Partial<Capturada["telas"][number]>): Capturada["telas"][number] => ({
  id, url: `https://original.example/${id}`, titulo: "", textos: [], clicaveis: [], campos: [], midias: [], animacoes: [], cores: [], fontes: [], print: null, ...p,
});
const botao = (rotulo: string) => ({ rotulo, tag: "button", destino: "interno" as const });

/** Funil ramificado como o de `tools/captura/fixtures/ramificado`, com foto, GIF, vídeo e prova social. */
export function capturaRamificada(): Capturada {
  return {
    versao: 1,
    origem: "https://original.example/quiz",
    capturadoEm: "2026-12-10T12:00:00.000Z",
    idioma: { detectado: "pt-BR", metodo: "html-lang" },
    telas: [
      tela("inicio", { textos: ["Qual seu objetivo?", "Escolha uma opção.", "Emagrecer", "Ganhar massa"], clicaveis: [botao("Emagrecer"), botao("Ganhar massa")] }),
      tela("q_a", {
        textos: ["Quantos quilos quer perder?", "5 kg", "10 kg"], clicaveis: [botao("5 kg"), botao("10 kg")],
        midias: ["https://original.example/foto.svg", "https://original.example/carregando.gif"],
        animacoes: [{ elemento: "button.pulsa", tipo: "css-animation", nome: "pulsar", duracaoMs: 1500 }],
      }),
      tela("q_b", { textos: ["Quantas vezes treina por semana?", "2 vezes", "4 vezes"], clicaveis: [botao("2 vezes"), botao("4 vezes")] }),
      tela("prova", {
        textos: ["Mais de 2 milhões de downloads", "Veja quem já usou", "Continuar"], clicaveis: [botao("Continuar")],
        midias: ["https://original.example/mae.png"],
      }),
      tela("lead", {
        textos: ["Onde enviamos seu resultado?", "Enviar"], clicaveis: [botao("Enviar")],
        campos: [
          { tag: "input", tipo: "text", nome: "nome", placeholder: "Seu nome", obrigatorio: true },
          { tag: "input", tipo: "email", nome: "email", placeholder: "Seu e-mail", obrigatorio: true },
        ],
      }),
    ],
    grafo: {
      inicio: "inicio",
      nos: [...["inicio", "q_a", "q_b", "prova", "lead"].map((id) => ({ id, tipo: "tela" as const })), { id: "checkout:pay.example", tipo: "checkout", dominio: "pay.example" }],
      arestas: [
        { de: "inicio", para: "q_a", rotulo: "Emagrecer", acao: "opcao" },
        { de: "inicio", para: "q_b", rotulo: "Ganhar massa", acao: "opcao" },
        { de: "q_a", para: "prova", rotulo: "5 kg", acao: "opcao" },
        { de: "q_a", para: "prova", rotulo: "10 kg", acao: "opcao" },
        { de: "q_b", para: "prova", rotulo: "2 vezes", acao: "opcao" },
        { de: "q_b", para: "prova", rotulo: "4 vezes", acao: "opcao" },
        { de: "prova", para: "lead", rotulo: "Continuar", acao: "continuar" },
      ],
    },
    midias: [
      { url: "https://original.example/foto.svg", tipo: "imagem", largura: 200, altura: 120, arquivo: null, bytes: null, telas: ["q_a"] },
      { url: "https://original.example/carregando.gif", tipo: "gif", largura: 40, altura: 40, arquivo: null, bytes: null, telas: ["q_a"] },
      { url: "https://original.example/mae.png", tipo: "imagem", largura: 300, altura: 300, arquivo: null, bytes: null, telas: ["prova"] },
    ],
    checkoutsEncontrados: ["pay.example"],
    avisos: [],
  };
}

export const midiaGuardada = (nome: string, gif = false) => ({ kind: gif ? ("animated" as const) : ("image" as const), publicId: `anzol/original/c1/${nome}`, width: 200, height: 120, alt: "" });
