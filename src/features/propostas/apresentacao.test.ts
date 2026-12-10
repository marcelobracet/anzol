import { describe, expect, it } from "vitest";
import {
  camposDoItem,
  contarPorFiltro,
  diffPalavras,
  filtrarEventos,
  filtrarItens,
  filtroTipoValido,
  haQuanto,
  lerFiltroHistorico,
  marcacoesDoTexto,
  montarLinhaDoTempo,
  nomeDaPessoa,
  nomesDasEtapas,
  ordemLegivel,
  pessoasDoHistorico,
  podeDesfazer,
  quandoLabel,
  quemFez,
  resumoDaUnidade,
  rotuloDoCampo,
} from "./apresentacao";
import type { HistoricoResumo, PropostaItem, PropostaResumo } from "./types";

const item = (over: Partial<PropostaItem>): PropostaItem => ({
  id: "etapa:a",
  tipo: "etapa",
  alvo: "a",
  acao: "editar",
  rotulo: "A",
  antes: {},
  depois: {},
  status: "pendente",
  ...over,
});

const entrada = (over: Partial<HistoricoResumo>): HistoricoResumo => ({
  id: "e1",
  quizId: "q",
  revisaoAntes: 1,
  revisaoDepois: 2,
  autor: "vitral@x.com",
  origem: "editor",
  resumo: "",
  propostaId: null,
  desfazId: null,
  criadoEm: "2026-12-10T20:00:00Z",
  atualizadoEm: "2026-12-10T20:00:00Z",
  ...over,
});

const proposta = (over: Partial<PropostaResumo>): PropostaResumo => ({
  id: "p1",
  quizId: "q",
  revisaoBase: 1,
  autor: "marcelo@x.com",
  origem: "mcp",
  status: "aberta",
  resumo: "",
  itens: [item({}), item({ id: "tema", tipo: "tema" })],
  criadoEm: "2026-12-10T19:00:00Z",
  decididoEm: null,
  decididoPor: null,
  ...over,
});

describe("nomes", () => {
  it("pega o primeiro nome do e-mail", () => {
    expect(nomeDaPessoa("marcelo.silva@x.com")).toBe("Marcelo");
    expect(nomeDaPessoa("dev@anzol.local")).toBe("Dev");
  });
  it("MCP vira Claude do fulano", () => {
    expect(quemFez("marcelo@x.com", "mcp")).toBe("Claude do Marcelo");
    expect(quemFez("marcelo@x.com", "editor")).toBe("Marcelo");
  });
});

describe("datas", () => {
  const agora = new Date("2026-12-10T21:00:00Z"); // 18:00 em São Paulo
  it("rotula hoje, ontem e dias antigos no fuso de São Paulo", () => {
    expect(quandoLabel("2026-12-10T20:42:00Z", agora)).toBe("Hoje 17:42");
    expect(quandoLabel("2026-12-10T00:30:00Z", agora)).toBe("Ontem 21:30");
    expect(quandoLabel("2026-12-01T12:15:00Z", agora)).toBe("01/12 09:15");
  });
  it("diz há quanto tempo", () => {
    expect(haQuanto("2026-12-10T20:59:30Z", agora)).toBe("agora");
    expect(haQuanto("2026-12-10T20:56:00Z", agora)).toBe("há 4 min");
    expect(haQuanto("2026-12-10T18:00:00Z", agora)).toBe("há 3 h");
    expect(haQuanto("2026-12-09T18:00:00Z", agora)).toBe("há 1 dia");
    expect(haQuanto("2026-12-07T18:00:00Z", agora)).toBe("há 3 dias");
  });
});

describe("diffPalavras", () => {
  it("marca só o que saiu e o que entrou", () => {
    const d = diffPalavras("¿Cuántos años tiene tu hijo?", "¿Cuántos años tiene tu pequeño explorador?");
    expect(d.antes.filter((p) => p.tipo === "del").map((p) => p.texto.trim())).toEqual(["hijo?"]);
    expect(d.depois.filter((p) => p.tipo === "ins").map((p) => p.texto.trim())).toEqual(["pequeño explorador?"]);
    expect(d.antes.map((p) => p.texto).join("")).toBe("¿Cuántos años tiene tu hijo?");
    expect(d.depois.map((p) => p.texto).join("")).toBe("¿Cuántos años tiene tu pequeño explorador?");
  });
  it("texto igual não marca nada", () => {
    const d = diffPalavras("igual", "igual");
    expect(d.antes).toEqual([{ tipo: "igual", texto: "igual" }]);
  });
  it("texto novo ou apagado vira tudo inserido ou tudo removido", () => {
    expect(diffPalavras("", "novo").depois).toEqual([{ tipo: "ins", texto: "novo" }]);
    expect(diffPalavras("velho", "").antes).toEqual([{ tipo: "del", texto: "velho" }]);
  });
  it("texto enorme não trava: cai para troca total", () => {
    const a = Array.from({ length: 500 }, (_, i) => `a${i}`).join(" ");
    const d = diffPalavras(a, `${a} fim`);
    expect(d.antes).toEqual([{ tipo: "del", texto: a }]);
  });
});

describe("camposDoItem", () => {
  it("dá rótulo em português e diff de palavras para texto", () => {
    const campos = camposDoItem(item({ antes: { title: "Olá mundo", hidden: false }, depois: { title: "Olá Brasil", hidden: true }, campos: ["hidden", "title"] }));
    expect(campos.map((c) => c.rotulo)).toEqual(["Oculta", "Título"]);
    expect(campos[0]).toMatchObject({ antes: "não", depois: "sim" });
    expect(campos[1].partes?.depois.some((p) => p.tipo === "ins" && p.texto.includes("Brasil"))).toBe(true);
  });
  it("abre objeto aninhado do tema", () => {
    const campos = camposDoItem(
      item({ tipo: "tema", id: "tema", antes: { colors: { primary: "#2d5bff", accent: "#fff" } }, depois: { colors: { primary: "#0f7b4c", accent: "#fff" } }, campos: ["colors"] }),
    );
    expect(campos).toHaveLength(1);
    expect(campos[0]).toMatchObject({ rotulo: "Cores · Cor principal", antes: "#2d5bff", depois: "#0f7b4c" });
  });
  it("campo que passou a existir tem antes nulo", () => {
    const [c] = camposDoItem(item({ antes: {}, depois: { subtitle: "novo" }, campos: ["subtitle"] }));
    expect(c).toMatchObject({ antes: null, depois: "novo" });
  });
  it("sem lista de campos, descobre os que mudaram", () => {
    const campos = camposDoItem(item({ antes: { a: 1, b: 2 }, depois: { a: 1, b: 3 } }));
    expect(campos.map((c) => c.chave)).toEqual(["b"]);
  });
  it("adicionar, remover e ordem não têm campos", () => {
    expect(camposDoItem(item({ acao: "adicionar", antes: null, depois: { name: "x" } }))).toEqual([]);
    expect(camposDoItem(item({ tipo: "ordem", antes: ["a"], depois: ["b"] }))).toEqual([]);
  });
  it("rótulo desconhecido vira texto legível", () => {
    expect(rotuloDoCampo("showSocialProof")).toBe("Show social proof");
  });
});

describe("resumoDaUnidade e ordem", () => {
  it("lista só campos simples, sem id, no máximo o limite", () => {
    const linhas = resumoDaUnidade({ id: "x", type: "question", title: "Oi", options: [{ a: 1 }], vazio: "", hidden: false, n: 3 }, 3);
    expect(linhas).toEqual([
      { rotulo: "Tipo", texto: "question" },
      { rotulo: "Título", texto: "Oi" },
      { rotulo: "Oculta", texto: "não" },
    ]);
  });
  it("ordem mostra nomes", () => {
    const r = ordemLegivel(item({ tipo: "ordem", antes: ["a", "b"], depois: ["b", "a"] }), { a: "Início", b: "Idade" });
    expect(r).toEqual({ antes: ["Início", "Idade"], depois: ["Idade", "Início"] });
  });
});

describe("nomesDasEtapas", () => {
  it("usa o título quando há e o nome interno quando não; documento mais novo vence", () => {
    const antes = { steps: [{ id: "a", name: "Etapa A", title: "Idade" }, { id: "b", name: "Etapa B" }] };
    const depois = { steps: [{ id: "b", name: "Etapa B", title: "  " }, { id: "c", name: "Etapa C", title: "Novo" }] };
    expect(nomesDasEtapas(antes, depois)).toEqual({ a: "Idade", b: "Etapa B", c: "Novo" });
  });
});

describe("marcações do playbook", () => {
  it("acha IMG, TROCAR e SEM EQUIVALENTE", () => {
    expect(marcacoesDoTexto("Depoimento [IMG: 03-mae] [TROCAR] [sem equivalente: quiz 3d]").map((m) => m.tipo)).toEqual(["img", "trocar", "sem"]);
    expect(marcacoesDoTexto("Etapa comum")).toEqual([]);
  });
});

describe("filtro de itens", () => {
  const itens = [item({ id: "etapa:a" }), item({ id: "ordem:etapas", tipo: "ordem" }), item({ id: "tema", tipo: "tema" }), item({ id: "oferta:o", tipo: "oferta" })];
  it("etapas inclui a ordem", () => {
    expect(filtrarItens(itens, "etapas").map((i) => i.id)).toEqual(["etapa:a", "ordem:etapas"]);
    expect(filtrarItens(itens, "todos")).toHaveLength(4);
  });
  it("conta por filtro", () => {
    expect(contarPorFiltro(itens)).toEqual({ todos: 4, etapas: 2, tema: 1, navegacao: 0, ofertas: 1 });
  });
  it("filtro inválido vira todos", () => {
    expect(filtroTipoValido("xyz")).toBe("todos");
    expect(filtroTipoValido("tema")).toBe("tema");
    expect(filtroTipoValido(undefined)).toBe("todos");
  });
});

describe("linha do tempo", () => {
  const entradas = [
    entrada({ id: "e1", criadoEm: "2026-12-10T20:00:00Z", origem: "proposta", propostaId: "p1", resumo: "2 etapas editadas", revisaoDepois: 3 }),
    entrada({ id: "e2", criadoEm: "2026-12-10T10:00:00Z", origem: "editor", autor: "marcelo@x.com" }),
    entrada({ id: "e3", criadoEm: "2026-12-09T10:00:00Z", origem: "mcp", autor: "marcelo@x.com", resumo: "tema" }),
  ];
  const eventos = montarLinhaDoTempo(entradas, [proposta({})], [{ id: "v1", versionNumber: 25, createdAt: "2026-12-10T15:00:00Z", createdBy: "marcelo@x.com" }]);

  it("ordena do mais novo para o mais antigo e mistura os três tipos", () => {
    expect(eventos.map((e) => e.id)).toEqual(["h:e1", "p:p1", "v:v1", "h:e2", "h:e3"]);
  });
  it("escreve os títulos", () => {
    const t = (id: string) => eventos.find((e) => e.id === id)!.titulo;
    expect(t("h:e1")).toBe("Vitral aceitou mudanças de Claude do Marcelo: 2 etapas editadas");
    expect(t("p:p1")).toBe("Claude do Marcelo propôs 2 mudanças (MCP)");
    expect(t("v:v1")).toBe("Marcelo publicou a versão 25");
    expect(t("h:e3")).toBe("Claude do Marcelo alterou o quiz: tema");
  });
  it("filtra por MCP, publicações e pessoa", () => {
    expect(filtrarEventos(eventos, { tipo: "mcp" }).map((e) => e.id)).toEqual(["p:p1", "h:e3"]);
    expect(filtrarEventos(eventos, { tipo: "publicacoes" }).map((e) => e.id)).toEqual(["v:v1"]);
    expect(filtrarEventos(eventos, { tipo: "pessoa", email: "vitral@x.com" }).map((e) => e.id)).toEqual(["h:e1"]);
    expect(filtrarEventos(eventos, { tipo: "tudo" })).toHaveLength(5);
  });
  it("lista as pessoas, sem o Claude", () => {
    expect(pessoasDoHistorico(eventos)).toEqual([
      { email: "marcelo@x.com", nome: "Marcelo" },
      { email: "vitral@x.com", nome: "Vitral" },
    ]);
  });
  it("lê o filtro da URL", () => {
    expect(lerFiltroHistorico("mcp")).toEqual({ tipo: "mcp" });
    expect(lerFiltroHistorico("p:a@b.com")).toEqual({ tipo: "pessoa", email: "a@b.com" });
    expect(lerFiltroHistorico("p:")).toEqual({ tipo: "tudo" });
    expect(lerFiltroHistorico("lixo")).toEqual({ tipo: "tudo" });
  });
});

describe("podeDesfazer", () => {
  it("some quando outra entrada já desfez", () => {
    const a = entrada({ id: "a" });
    const b = entrada({ id: "b", origem: "desfazer", desfazId: "a" });
    expect(podeDesfazer(a, [a, b])).toBe(false);
    expect(podeDesfazer(b, [a, b])).toBe(true);
  });
});
