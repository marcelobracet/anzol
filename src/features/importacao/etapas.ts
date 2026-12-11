import { newId } from "@/features/steps/shared/primitives";
import type { Block } from "@/features/steps/blocks/schema";
import type { AnimatedMedia, ImageMedia } from "@/features/steps/shared/primitives";
import type { z } from "zod";
import type { Captura, Tela } from "./captura";

// Regras tela → etapa, testadas em ordem: a primeira que reconhece a tela decide o tipo.
// Para acrescentar um tipo, crie uma regra e coloque na lista REGRAS na posição certa.

// Imagem da captura já enviada ao Cloudinary, indexada pela URL original (ver subir-midias.ts).
export type MidiaAnzol = z.infer<typeof ImageMedia> | z.infer<typeof AnimatedMedia>;
export type Contexto = {
  captura: Captura;
  saidas: Map<string, Captura["grafo"]["arestas"]>;
  checkouts: Set<string>;
  midias: Map<string, MidiaAnzol>;
  avisos: string[];
};
export type Entrada = { tela: Tela; textos: string[]; titulo: string; indice: number; ctx: Contexto };
// Sem id e sem name: quem monta o nome e o id é o mapear.ts.
export type Resultado = { step: Record<string, unknown> & { type: string; title?: string }; marcas: string[]; motivo: string };
type Regra = (e: Entrada) => Resultado | null;

export const MAX_TEXTO = 500;
const MAX_OPCOES = 12;
const MAX_BLOCOS = 30;

export const limpar = (texto: string) => texto.replace(/\s+/g, " ").trim();
export const cortar = (texto: string, max = MAX_TEXTO) => (texto.length > max ? `${texto.slice(0, max - 1)}…` : texto);

const CAMPO_EMAIL = /e-?mail|correo/i;
const CAMPO_TELEFONE = /phone|telefone|whats|celular|\btel\b/i;
const CAMPO_NOME = /\bnome\b|\bname\b|nombre/i;
const CARREGANDO = /analisando|calculando|carregando|preparando|processando|gerando|analyzing|calculating|loading|preparing|\d{1,3}\s?%/i;
const PROVA_SOCIAL = /\d+[.,]?\d*\s*(mil|k|milh|thousand|million)?\s*(pessoas|clientes|alunos|people|customers|users)|★|⭐|avalia[çc]|depoimento|review|testimon/i;
const DEPOIMENTO = /^["“”«].{20,}["“”»]$/;
const AUTOR = /^[-—–]\s*\S/;
const MARCADOR_LISTA = /^([✓✔✅☑•▪◦*-]|\d+[.)])\s+/;
const EMOJI_INICIAL = /^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)\s*/u;
const RESULTADO = /seu resultado|resultado d[oa]|seu perfil|seu plano|seu diagn[oó]stico|your result|your plan|your profile|tu resultado/i;
const CAMPO_DATA = /\b(dia|day|d[ií]a|m[eê]s|month|mes|ano|year|a[ñn]o)\b|nascimento|birth/i;

const FAIXAS: [RegExp, string[]][] = [
  [/peso|weight|kg/i, ["Menos de 60 kg", "60–74 kg", "75–89 kg", "90–104 kg", "105 kg ou mais"]],
  [/altura|height|cm\b/i, ["Menos de 1,60 m", "1,60–1,69 m", "1,70–1,79 m", "1,80–1,89 m", "1,90 m ou mais"]],
  [/idade|age|anos\b/i, ["18–24", "25–34", "35–44", "45–54", "55+"]],
];
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

// Imagens da tela que já estão no Cloudinary, na ordem da captura.
export function midiasDaTela(tela: Tela, ctx: Contexto): MidiaAnzol[] {
  const urls = [...tela.midias, ...ctx.captura.midias.filter((m) => m.telas.includes(tela.id)).map((m) => m.url)];
  return [...new Set(urls)].flatMap((url) => {
    const midia = ctx.midias.get(url);
    return midia ? [midia] : [];
  });
}

const textoDoCampo = (c: Tela["campos"][number]) => `${c.tipo} ${c.nome} ${c.placeholder}`;
const opcao = (label: string) => ({ id: newId(), label, score: 0, tags: [] as string[] });

function rotuloBotao(tela: Tela): string | undefined {
  const botao = tela.clicaveis.find((c) => c.destino === "interno" && limpar(c.rotulo));
  return botao ? cortar(limpar(botao.rotulo), 60) : undefined;
}

function comEmoji(rotulo: string) {
  const emoji = EMOJI_INICIAL.exec(rotulo);
  const label = cortar(emoji ? rotulo.slice(emoji[0].length) : rotulo) || rotulo;
  return { ...opcao(label), ...(emoji && emoji[1].length <= 8 ? { emoji: emoji[1] } : {}) };
}

function opcoes(rotulos: string[], e: Entrada, marcas: string[]) {
  const unicos = [...new Set(rotulos.map(limpar).filter(Boolean))];
  if (unicos.length > MAX_OPCOES) {
    e.ctx.avisos.push(`Etapa ${e.indice + 1}: ${unicos.length} opções, ficaram as ${MAX_OPCOES} primeiras`);
    marcas.push("[TROCAR]");
  }
  return unicos.slice(0, MAX_OPCOES);
}

// Título e subtítulo: os textos da tela que não são rótulo de opção nem de botão.
function cabecalho(e: Entrada, usados: Iterable<string>) {
  const fora = new Set(usados);
  const restantes = e.textos.filter((t) => !fora.has(t));
  return { title: cortar(restantes[0] ?? e.titulo), ...(restantes[1] ? { subtitle: cortar(restantes[1]) } : {}) };
}

const formulario: Regra = (e) => {
  const { tela } = e;
  const casa = (re: RegExp) => (c: Tela["campos"][number]) => re.test(textoDoCampo(c));
  const email = tela.campos.find((c) => c.tipo === "email" || casa(CAMPO_EMAIL)(c));
  const phone = tela.campos.find((c) => c.tipo === "tel" || casa(CAMPO_TELEFONE)(c));
  const name = tela.campos.find((c) => casa(CAMPO_NOME)(c) && !casa(CAMPO_EMAIL)(c));
  if (!email && !phone && !name) return null;
  const campo = (achado: Tela["campos"][number] | undefined, label: string) => ({
    enabled: Boolean(achado),
    required: achado?.obrigatorio ?? false,
    label,
    ...(achado?.placeholder ? { placeholder: cortar(limpar(achado.placeholder)) } : {}),
  });
  e.ctx.avisos.push(`Etapa ${e.indice + 1}: formulário sem consentimento; adicione a política de privacidade do Anzol`);
  const extras = tela.campos.length - [email, phone, name].filter(Boolean).length;
  return {
    step: {
      type: "leadForm",
      title: e.textos[0] ? e.titulo : "Seus dados",
      ...(e.textos[1] ? { subtitle: cortar(e.textos[1]) } : {}),
      fields: { name: campo(name, "Nome"), email: campo(email, "E-mail"), phone: campo(phone, "WhatsApp") },
      ctaLabel: rotuloBotao(tela) ?? "Continuar",
    },
    marcas: extras > 0 ? ["[SEM EQUIVALENTE: campos extras]"] : [],
    motivo: "Formulário de contato",
  };
};

// Data de nascimento: campo date ou três caixas dia/mês/ano. Vira o layout "date" (as respostas são os meses).
const data: Regra = (e) => {
  const campos = e.tela.campos;
  const temDate = campos.some((c) => c.tipo === "date");
  const caixas = campos.filter((c) => CAMPO_DATA.test(`${c.nome} ${c.placeholder}`)).length;
  if (!temDate && caixas < 3) return null;
  const ano = new Date().getFullYear();
  return {
    step: {
      type: "question",
      ...cabecalho(e, []),
      layout: "date",
      date: { dayLabel: "Dia", monthLabel: "Mês", yearLabel: "Ano", yearFrom: ano - 90, yearTo: ano - 16 },
      selection: { mode: "single", autoAdvance: true },
      options: MESES.map(opcao),
    },
    marcas: [],
    motivo: "Data de nascimento",
  };
};

// Idade, peso e altura digitados viram pergunta com faixas, marcada para alguém conferir as faixas.
const numero: Regra = (e) => {
  const campo = e.tela.campos.find((c) => c.tipo === "number" || FAIXAS.some(([re]) => re.test(`${c.nome} ${c.placeholder}`)));
  if (!campo) return null;
  const dica = `${campo.nome} ${campo.placeholder} ${e.textos.join(" ")}`;
  const faixas = FAIXAS.find(([re]) => re.test(dica))?.[1] ?? FAIXAS[2][1];
  return {
    step: { type: "question", ...cabecalho(e, []), selection: { mode: "single", autoAdvance: true }, options: faixas.map(opcao) },
    marcas: ["[SEM EQUIVALENTE: campo de número]"],
    motivo: "Campo de número virou pergunta com faixas",
  };
};

// Tela de "analisando…": sem botão para avançar e com texto de progresso.
const carregando: Regra = (e) => {
  if (rotuloBotao(e.tela) || !CARREGANDO.test(e.textos.join(" "))) return null;
  const mensagens = e.textos.slice(1).filter((t) => !/^\d{1,3}\s?%$/.test(t)).slice(0, 10);
  return {
    step: {
      type: "loading",
      title: cortar(e.textos[0] ?? "Analisando suas respostas"),
      messages: (mensagens.length ? mensagens : [e.textos[0] ?? "Analisando suas respostas"]).map((text) => ({
        text: cortar(text),
        durationMs: 1500,
      })),
    },
    marcas: [],
    motivo: "Tela de carregamento",
  };
};

// Escolha múltipla: as opções não mudam de tela (destino "nenhum") e um botão avança.
const multipla: Regra = (e) => {
  const botao = rotuloBotao(e.tela);
  const marcaveis = e.tela.clicaveis.filter((c) => c.destino === "nenhum").map((c) => c.rotulo);
  const checkboxes = e.tela.campos.filter((c) => c.tipo === "checkbox").map((c) => c.placeholder || c.nome);
  const rotulos = marcaveis.length >= 2 ? marcaveis : checkboxes;
  if (!botao || rotulos.filter((r) => limpar(r)).length < 2) return null;
  const marcas: string[] = [];
  const lista = opcoes(rotulos, e, marcas);
  if (lista.length < 2) return null;
  return {
    step: {
      type: "question",
      ...cabecalho(e, [...lista, botao]),
      selection: { mode: "multi", min: 1, ctaLabel: botao },
      options: lista.map(comEmoji),
    },
    marcas,
    motivo: "Pergunta de escolha múltipla",
  };
};

// Escolha única: duas ou mais respostas diferentes levam para a frente.
const unica: Regra = (e) => {
  const deArestas = (e.ctx.saidas.get(e.tela.id) ?? []).filter((a) => a.acao === "opcao").map((a) => a.rotulo);
  const internos = e.tela.clicaveis.filter((c) => c.destino === "interno").map((c) => c.rotulo);
  const base = new Set(deArestas.map(limpar).filter(Boolean)).size >= 2 ? deArestas : internos;
  const marcas: string[] = [];
  const lista = opcoes(base, e, marcas);
  if (lista.length < 2) return null;
  return {
    step: { type: "question", ...cabecalho(e, lista), selection: { mode: "single", autoAdvance: true }, options: lista.map(comEmoji) },
    marcas,
    motivo: "Pergunta de escolha única",
  };
};

// Resultado: a tela que leva ao checkout ou que fala em "seu resultado/perfil/plano".
// Resultados de ramos diferentes viram variantes por tag no mapear.ts (juntarResultados).
const resultado: Regra = (e) => {
  const saidas = e.ctx.saidas.get(e.tela.id) ?? [];
  const levaAoCheckout = saidas.some((a) => e.ctx.checkouts.has(a.para));
  // "Descubra seu perfil" na abertura não é resultado: pelo texto, só conta a tela que não leva a outra tela.
  const fimDoFunil = saidas.every((a) => e.ctx.checkouts.has(a.para));
  if (!levaAoCheckout && !(fimDoFunil && RESULTADO.test(e.textos.slice(0, 2).join(" ")))) return null;
  const botao = rotuloBotao(e.tela) ?? e.tela.clicaveis.find((c) => c.destino === "checkout")?.rotulo;
  const corpo = e.textos.slice(1).filter((t) => t !== botao).join("\n\n");
  return {
    step: {
      type: "result",
      variants: [],
      fallback: { title: e.titulo, ...(corpo ? { body: cortar(corpo, 5000) } : {}) },
      ctaLabel: cortar(limpar(botao ?? "") || "Continuar", 60),
    },
    marcas: [],
    motivo: "Tela de resultado",
  };
};

// Prova social com fotos: só quando as imagens já estão no Cloudinary. Sem elas, cai em informação [TROCAR].
const provaSocial: Regra = (e) => {
  const imagens = midiasDaTela(e.tela, e.ctx).filter((m) => m.kind === "image");
  if (imagens.length < 2 || !PROVA_SOCIAL.test(e.textos.join(" "))) return null;
  return {
    step: {
      type: "socialProof",
      ...(e.textos[0] ? { title: e.titulo } : {}),
      layout: "carousel",
      // consentConfirmed false: a publicação exige confirmar o consentimento de cada foto.
      items: imagens.slice(0, 10).map((image) => ({ id: newId(), image, consentConfirmed: false })),
      ctaLabel: rotuloBotao(e.tela) ?? "Continuar",
    },
    marcas: ["[TROCAR]"],
    motivo: "Prova social com fotos",
  };
};

// Depoimentos em texto viram blocos de citação, marcados: depoimento tem que ser nosso.
const depoimentos: Regra = (e) => {
  const blocos: Block[] = [];
  e.textos.forEach((texto, i) => {
    if (!DEPOIMENTO.test(texto)) return;
    const seguinte = e.textos[i + 1];
    const autor = seguinte && AUTOR.test(seguinte) ? cortar(seguinte.replace(AUTOR, (m) => m.slice(-1)).trim()) : undefined;
    blocos.push({ id: newId(), type: "quote", text: cortar(texto.replace(/^["“”«]|["“”»]$/g, "")), ...(autor ? { author: autor } : {}) });
  });
  if (!blocos.length) return null;
  const titulo = e.textos.find((t) => !DEPOIMENTO.test(t) && !AUTOR.test(t));
  return {
    step: {
      type: "blocks",
      blocks: [...(titulo ? [{ id: newId(), type: "title" as const, text: cortar(titulo) }] : []), ...blocos].slice(0, MAX_BLOCOS),
      ctaLabel: rotuloBotao(e.tela) ?? "Continuar",
    },
    marcas: ["[TROCAR]"],
    motivo: "Depoimentos viraram blocos de citação",
  };
};

// Tela longa (mais de 3 textos): título, listas com marcador viram linha do tempo e o resto vira texto.
const longa: Regra = (e) => {
  const botao = rotuloBotao(e.tela);
  const textos = e.textos.filter((t) => t !== botao);
  if (textos.length <= 3) return null;
  const blocos: Block[] = [{ id: newId(), type: "title", text: cortar(textos[0]) }];
  let lista: string[] = [];
  const fecharLista = () => {
    for (let i = 0; i < lista.length; i += 8) blocos.push({ id: newId(), type: "timeline", items: lista.slice(i, i + 8) });
    lista = [];
  };
  for (const texto of textos.slice(1)) {
    if (MARCADOR_LISTA.test(texto)) lista.push(cortar(texto.replace(MARCADOR_LISTA, "")));
    else {
      fecharLista();
      blocos.push({ id: newId(), type: "text", body: cortar(texto, 5000) });
    }
  }
  fecharLista();
  if (blocos.length > MAX_BLOCOS) e.ctx.avisos.push(`Etapa ${e.indice + 1}: ${blocos.length} blocos, ficaram ${MAX_BLOCOS}`);
  return {
    step: { type: "blocks", blocks: blocos.slice(0, MAX_BLOCOS), ctaLabel: botao ?? "Continuar" },
    marcas: PROVA_SOCIAL.test(textos.join(" ")) ? ["[TROCAR]"] : [],
    motivo: "Tela longa virou blocos",
  };
};

const informacao: Regra = (e) => {
  const botao = rotuloBotao(e.tela);
  const corpo = e.textos.slice(1).filter((t) => t !== botao).join("\n\n");
  return {
    step: { type: "info", title: e.titulo, ...(corpo ? { body: cortar(corpo, 5000) } : {}), ctaLabel: botao ?? "Continuar" },
    marcas: PROVA_SOCIAL.test(e.textos.join(" ")) ? ["[TROCAR]"] : [],
    motivo: "Tela de texto",
  };
};

// A ordem importa: formulário antes de data (um formulário pode pedir nascimento junto com e-mail),
// carregamento antes das perguntas, resultado antes das telas de texto, e informação por último, porque sempre reconhece a tela.
const REGRAS: Regra[] = [formulario, data, numero, carregando, multipla, unica, resultado, provaSocial, depoimentos, longa, informacao];

export function etapaDaTela(e: Entrada): Resultado {
  for (const regra of REGRAS) {
    const r = regra(e);
    if (r) return r;
  }
  return informacao(e)!;
}
