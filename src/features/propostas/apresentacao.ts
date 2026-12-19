import { deepEqual } from "./units";
import type { HistoricoOrigem, HistoricoResumo, ItemStatus, ItemTipo, PropostaItem, PropostaResumo } from "./types";

// Funções puras que preparam o que as telas "O que mudou" e "Histórico" mostram. Sem React, sem banco.

// ---- nomes ----

/** "marcelo.silva@x.com" vira "Marcelo". Só para a tela; o e-mail continua sendo o autor gravado. */
export function nomeDaPessoa(email: string): string {
  const local = email.split("@")[0] ?? "";
  const first = local.split(/[._+-]/)[0] ?? "";
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : email;
}

/** Quem fez: pelo MCP aparece como "Claude do Marcelo". */
export function quemFez(autor: string, origem: string): string {
  return origem === "mcp" ? `Claude do ${nomeDaPessoa(autor)}` : nomeDaPessoa(autor);
}

// ---- datas ----

const TZ = "America/Sao_Paulo";
const diaFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const horaFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const diaMesFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });

/** "Hoje 17:42", "Ontem 21:02" ou "08/12 09:15". */
export function quandoLabel(iso: string, agora: Date): string {
  const data = new Date(iso);
  const dia = diaFmt.format(data);
  const hora = horaFmt.format(data);
  if (dia === diaFmt.format(agora)) return `Hoje ${hora}`;
  if (dia === diaFmt.format(new Date(agora.getTime() - 24 * 3600 * 1000))) return `Ontem ${hora}`;
  return `${diaMesFmt.format(data)} ${hora}`;
}

/** "agora", "há 4 min", "há 3 h", "há 2 dias". */
export function haQuanto(iso: string, agora: Date): string {
  const min = Math.max(0, Math.floor((agora.getTime() - new Date(iso).getTime()) / 60000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return `há ${d} ${d === 1 ? "dia" : "dias"}`;
}

// ---- diff de texto ----

export type Parte = { tipo: "igual" | "del" | "ins"; texto: string };

const MAX_TOKENS = 400;

/**
 * Diferença por palavra entre dois textos. `antes` mostra só igual/del; `depois` só igual/ins (o que a tela precisa
 * para pintar os dois lados). Textos grandes demais caem para "tudo trocado", para não custar O(n²).
 */
export function diffPalavras(antes: string, depois: string): { antes: Parte[]; depois: Parte[] } {
  const a = antes.split(/(\s+)/).filter((t) => t !== "");
  const b = depois.split(/(\s+)/).filter((t) => t !== "");
  if (a.length > MAX_TOKENS || b.length > MAX_TOKENS) return trocaTotal(antes, depois);

  // LCS clássico por programação dinâmica.
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const pa: Parte[] = [];
  const pb: Parte[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      pa.push({ tipo: "igual", texto: a[i] });
      pb.push({ tipo: "igual", texto: b[j] });
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && lcs[i + 1][j] >= lcs[i][j + 1])) {
      pa.push({ tipo: "del", texto: a[i++] });
    } else {
      pb.push({ tipo: "ins", texto: b[j++] });
    }
  }
  return { antes: juntar(pa), depois: juntar(pb) };
}

function trocaTotal(antes: string, depois: string) {
  return {
    antes: antes ? [{ tipo: "del" as const, texto: antes }] : [],
    depois: depois ? [{ tipo: "ins" as const, texto: depois }] : [],
  };
}

/** Une partes vizinhas do mesmo tipo; espaço solto entre duas mudanças entra na mudança (sem "buracos" riscados). */
function juntar(partes: Parte[]): Parte[] {
  const out: Parte[] = [];
  for (const p of partes) {
    const last = out[out.length - 1];
    if (last && last.tipo === p.tipo) last.texto += p.texto;
    else out.push({ ...p });
  }
  for (let k = 1; k < out.length - 1; k++) {
    const p = out[k];
    if (p.tipo === "igual" && p.texto.trim() === "" && out[k - 1].tipo !== "igual" && out[k + 1].tipo === out[k - 1].tipo) {
      out[k - 1].texto += p.texto + out[k + 1].texto;
      out.splice(k, 2);
      k--;
    }
  }
  return out;
}

// ---- campos de um item ----

const ROTULOS: Record<string, string> = {
  title: "Título",
  subtitle: "Subtítulo",
  name: "Nome interno",
  type: "Tipo",
  hidden: "Oculta",
  description: "Descrição",
  text: "Texto",
  body: "Texto",
  label: "Rótulo",
  options: "Opções",
  media: "Mídia",
  cta: "Botão",
  button: "Botão",
  buttonLabel: "Texto do botão",
  question: "Pergunta",
  answers: "Respostas",
  routes: "Regras de navegação",
  next: "Próxima etapa",
  colors: "Cores",
  primary: "Cor principal",
  background: "Fundo",
  foreground: "Texto",
  accent: "Destaque",
  fontHeading: "Fonte dos títulos",
  fontBody: "Fonte do texto",
  radius: "Arredondamento",
  productId: "Produto",
  checkoutUrl: "Link de checkout",
  price: "Preço",
  currency: "Moeda",
  progressBar: "Barra de progresso",
  allowBack: "Permitir voltar",
  showProgress: "Mostrar barra de progresso",
  top: "Topo da página",
  preload: "Preload",
  blockStyles: "Estilo por tipo de bloco",
  section: "Seção",
  blocks: "Blocos",
  ctaLabel: "Texto do botão",
  verticalAlign: "Conteúdo na tela",
  rules: "Regras de exibição",
  style: "Estilo",
};

/** "buttonLabel" sem rótulo conhecido vira "Button label". */
export function rotuloDoCampo(chave: string): string {
  if (ROTULOS[chave]) return ROTULOS[chave];
  const solto = chave.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
  return solto.charAt(0).toUpperCase() + solto.slice(1);
}

const MAX_TEXTO = 300;

/** Texto de um valor para mostrar; `null` quando não há valor (campo que não existia ou foi apagado). */
export function formatarValor(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "string") return valor;
  if (typeof valor === "boolean") return valor ? "sim" : "não";
  if (typeof valor === "number") return String(valor);
  if (Array.isArray(valor) && valor.every((v) => ["string", "number", "boolean"].includes(typeof v))) return valor.map(String).join(", ");
  const json = JSON.stringify(valor);
  return json.length > MAX_TEXTO ? `${json.slice(0, MAX_TEXTO)}…` : json;
}

const COR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
export const ehCor = (texto: string | null): texto is string => texto !== null && COR.test(texto);

export type CampoDiff = {
  chave: string;
  rotulo: string;
  antes: string | null;
  depois: string | null;
  /** Só quando os dois lados são texto: palavras mudadas marcadas. */
  partes?: { antes: Parte[]; depois: Parte[] };
};

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Campos que mudaram (um nível de objeto aninhado é aberto: "Cores · Cor principal"). */
function camposEntre(antes: unknown, depois: unknown, chaves: string[], prefixo: string, nivel: number): CampoDiff[] {
  const ra = ehObjeto(antes) ? antes : {};
  const rb = ehObjeto(depois) ? depois : {};
  const out: CampoDiff[] = [];
  for (const chave of chaves) {
    const a = ra[chave];
    const b = rb[chave];
    if (deepEqual(a, b)) continue;
    const rotulo = prefixo ? `${prefixo} · ${rotuloDoCampo(chave)}` : rotuloDoCampo(chave);
    if (nivel === 0 && ehObjeto(a) && ehObjeto(b)) {
      const sub = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
      out.push(...camposEntre(a, b, sub, rotuloDoCampo(chave), 1));
      continue;
    }
    const ta = formatarValor(a);
    const tb = formatarValor(b);
    const campo: CampoDiff = { chave: prefixo ? `${prefixo}.${chave}` : chave, rotulo, antes: ta, depois: tb };
    if (typeof a === "string" && typeof b === "string") campo.partes = diffPalavras(a, b);
    out.push(campo);
  }
  return out;
}

/** O que mudou dentro de um item `editar`, campo a campo, com rótulo em português. */
export function camposDoItem(item: PropostaItem): CampoDiff[] {
  if (item.acao !== "editar" || item.tipo === "ordem") return [];
  const ra = ehObjeto(item.antes) ? item.antes : {};
  const rb = ehObjeto(item.depois) ? item.depois : {};
  const chaves = item.campos?.length ? item.campos : [...new Set([...Object.keys(ra), ...Object.keys(rb)])].sort();
  return camposEntre(item.antes, item.depois, chaves, "", 0);
}

export type LinhaUnidade = { rotulo: string; texto: string };

const IGNORADOS = new Set(["id", "tracking"]);

/** Resumo de uma unidade inteira que entra ou sai (etapa nova, oferta removida): só campos simples, no máximo 6. */
export function resumoDaUnidade(valor: unknown, limite = 6): LinhaUnidade[] {
  if (!ehObjeto(valor)) return [];
  const linhas: LinhaUnidade[] = [];
  for (const [chave, v] of Object.entries(valor)) {
    if (IGNORADOS.has(chave)) continue;
    if (typeof v === "string" ? v.trim() === "" : !["number", "boolean"].includes(typeof v)) continue;
    linhas.push({ rotulo: rotuloDoCampo(chave), texto: formatarValor(v) ?? "" });
    if (linhas.length === limite) break;
  }
  return linhas;
}

/** Ordem das etapas com os nomes que a pessoa conhece, não os ids. */
export function ordemLegivel(item: PropostaItem, nomes: Record<string, string>): { antes: string[]; depois: string[] } {
  const nome = (id: string) => nomes[id] ?? "Etapa sem nome";
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map(nome) : []);
  return { antes: lista(item.antes), depois: lista(item.depois) };
}

/** id da etapa -> título (ou nome interno), juntando vários documentos; o último vence. */
export function nomesDasEtapas(...docs: { steps: { id: string; name: string; title?: unknown }[] }[]): Record<string, string> {
  const nomes: Record<string, string> = {};
  for (const doc of docs) {
    for (const s of doc.steps) nomes[s.id] = typeof s.title === "string" && s.title.trim() ? s.title : s.name;
  }
  return nomes;
}

/** Marcações do playbook que moram no nome interno da etapa: [IMG: ...], [TROCAR], [SEM EQUIVALENTE: ...]. */
export type Marcacao = { tipo: "img" | "trocar" | "sem"; texto: string };

export function marcacoesDoTexto(texto: string): Marcacao[] {
  const found: Marcacao[] = [];
  for (const m of texto.matchAll(/\[(IMG|TROCAR|SEM EQUIVALENTE)[^\]]*\]/gi)) {
    const t = m[1].toUpperCase();
    found.push({ tipo: t === "IMG" ? "img" : t === "TROCAR" ? "trocar" : "sem", texto: m[0] });
  }
  return found;
}

// ---- lista de itens ----

export const FILTROS_TIPO = ["todos", "etapas", "tema", "navegacao", "ofertas"] as const;
export type FiltroTipo = (typeof FILTROS_TIPO)[number];

export const ROTULO_FILTRO_TIPO: Record<FiltroTipo, string> = {
  todos: "Todas",
  etapas: "Etapas",
  tema: "Tema",
  navegacao: "Navegação",
  ofertas: "Ofertas",
};

const TIPOS_DO_FILTRO: Record<Exclude<FiltroTipo, "todos">, ItemTipo[]> = {
  etapas: ["etapa", "ordem"],
  tema: ["tema"],
  navegacao: ["navegacao"],
  ofertas: ["oferta"],
};

export function filtroTipoValido(valor: string | undefined): FiltroTipo {
  return (FILTROS_TIPO as readonly string[]).includes(valor ?? "") ? (valor as FiltroTipo) : "todos";
}

export function filtrarItens(itens: PropostaItem[], filtro: FiltroTipo): PropostaItem[] {
  if (filtro === "todos") return itens;
  return itens.filter((i) => TIPOS_DO_FILTRO[filtro].includes(i.tipo));
}

export function contarPorFiltro(itens: PropostaItem[]): Record<FiltroTipo, number> {
  return Object.fromEntries(FILTROS_TIPO.map((f) => [f, filtrarItens(itens, f).length])) as Record<FiltroTipo, number>;
}

export function contarPendentes(itens: PropostaItem[]): number {
  return itens.filter((i) => i.status === "pendente").length;
}

/** "Editar etapa", "Adicionar oferta"... para a linha pequena do cartão. */
export function descricaoDaAcao(item: Pick<PropostaItem, "acao" | "tipo">): string {
  const verbo = { adicionar: "Adicionar", remover: "Remover", editar: "Editar" }[item.acao];
  const alvo = { etapa: "etapa", ordem: "ordem das etapas", tema: "tema", navegacao: "navegação", oferta: "oferta" }[item.tipo];
  return `${verbo} ${alvo}`;
}

export const ROTULO_STATUS_ITEM: Record<Exclude<ItemStatus, "pendente">, string> = {
  aceito: "Aceita",
  recusado: "Recusada",
  obsoleto: "Obsoleta",
};

export const ROTULO_STATUS_PROPOSTA: Record<PropostaResumo["status"], string> = {
  aberta: "Aberta",
  aceita: "Aceita",
  recusada: "Recusada",
  parcial: "Parcial",
  obsoleta: "Obsoleta",
};

// ---- histórico ----

export type PublicacaoResumo = { id: string; versionNumber: number; createdAt: string; createdBy: string };

export type EventoTempo =
  | { tipo: "historico"; id: string; quando: string; quem: string; email: string; origem: HistoricoOrigem; titulo: string; detalhe: string; entrada: HistoricoResumo }
  | { tipo: "proposta"; id: string; quando: string; quem: string; email: string; origem: "mcp"; titulo: string; detalhe: string; propostaId: string }
  | { tipo: "publicacao"; id: string; quando: string; quem: string; email: string; origem: "publicacao"; titulo: string; detalhe: string; versaoId: string };

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function tituloDaEntrada(e: HistoricoResumo, quem: string, propostas: Map<string, PropostaResumo>): string {
  const resumo = e.resumo ? `: ${e.resumo}` : "";
  switch (e.origem) {
    case "editor":
      return `${quem} editou no editor${resumo}`;
    case "mcp":
      return `${quem} alterou o quiz${resumo}`;
    case "importacao":
      return `${quem} importou o funil${resumo}`;
    case "restaurar":
      return `${quem} restaurou uma versão${resumo}`;
    case "desfazer":
      return `${quem} desfez uma alteração${e.resumo ? ` (${e.resumo.replace(/^Desfez:\s*/i, "")})` : ""}`;
    case "proposta": {
      const p = e.propostaId ? propostas.get(e.propostaId) : undefined;
      const de = p ? ` de ${quemFez(p.autor, p.origem)}` : "";
      return `${quem} aceitou mudanças${de}${resumo}`;
    }
  }
}

/** Mistura histórico, propostas e publicações em uma linha do tempo só, da mais nova para a mais antiga. */
export function montarLinhaDoTempo(
  entradas: HistoricoResumo[],
  propostas: PropostaResumo[],
  publicacoes: PublicacaoResumo[],
): EventoTempo[] {
  const porId = new Map(propostas.map((p) => [p.id, p]));
  const eventos: EventoTempo[] = [];
  for (const e of entradas) {
    eventos.push({
      tipo: "historico",
      id: `h:${e.id}`,
      quando: e.criadoEm,
      quem: quemFez(e.autor, e.origem),
      email: e.autor,
      origem: e.origem,
      titulo: tituloDaEntrada(e, quemFez(e.autor, e.origem), porId),
      detalhe: `revisão ${e.revisaoDepois}`,
      entrada: e,
    });
  }
  for (const p of propostas) {
    const quem = quemFez(p.autor, p.origem);
    eventos.push({
      tipo: "proposta",
      id: `p:${p.id}`,
      quando: p.criadoEm,
      quem,
      email: p.autor,
      origem: "mcp",
      titulo: `${quem} propôs ${plural(p.itens.length, "mudança", "mudanças")}${p.origem === "mcp" ? " (MCP)" : ""}`,
      detalhe: p.status === "aberta" ? "proposta aberta" : `proposta ${ROTULO_STATUS_PROPOSTA[p.status].toLowerCase()}`,
      propostaId: p.id,
    });
  }
  for (const v of publicacoes) {
    eventos.push({
      tipo: "publicacao",
      id: `v:${v.id}`,
      quando: v.createdAt,
      quem: nomeDaPessoa(v.createdBy),
      email: v.createdBy,
      origem: "publicacao",
      titulo: `${nomeDaPessoa(v.createdBy)} publicou a versão ${v.versionNumber}`,
      detalhe: `versão ${v.versionNumber}`,
      versaoId: v.id,
    });
  }
  return eventos.sort((a, b) => b.quando.localeCompare(a.quando));
}

export type FiltroHistorico = { tipo: "tudo" } | { tipo: "mcp" } | { tipo: "publicacoes" } | { tipo: "pessoa"; email: string };

/** Lê `?filtro=` : "mcp", "publicacoes" ou "p:<email>"; qualquer outra coisa é "tudo". */
export function lerFiltroHistorico(valor: string | undefined): FiltroHistorico {
  if (valor === "mcp") return { tipo: "mcp" };
  if (valor === "publicacoes") return { tipo: "publicacoes" };
  if (valor?.startsWith("p:") && valor.length > 2) return { tipo: "pessoa", email: valor.slice(2) };
  return { tipo: "tudo" };
}

export const filtroParaQuery = (f: FiltroHistorico): string => (f.tipo === "tudo" ? "" : f.tipo === "pessoa" ? `p:${f.email}` : f.tipo);

export function filtrarEventos(eventos: EventoTempo[], filtro: FiltroHistorico): EventoTempo[] {
  switch (filtro.tipo) {
    case "tudo":
      return eventos;
    case "mcp":
      return eventos.filter((e) => e.origem === "mcp");
    case "publicacoes":
      return eventos.filter((e) => e.tipo === "publicacao");
    case "pessoa":
      return eventos.filter((e) => e.email === filtro.email);
  }
}

/** Pessoas que aparecem na linha do tempo (humanas: quem publicou, editou ou aceitou), em ordem alfabética. */
export function pessoasDoHistorico(eventos: EventoTempo[]): { email: string; nome: string }[] {
  const emails = new Set(eventos.filter((e) => e.origem !== "mcp").map((e) => e.email));
  return [...emails].map((email) => ({ email, nome: nomeDaPessoa(email) })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Entrada que já foi desfeita por outra não oferece "Desfazer" de novo; o serviço decide o que dá para reverter. */
export function podeDesfazer(entrada: HistoricoResumo, todas: HistoricoResumo[]): boolean {
  return !todas.some((o) => o.desfazId === entrada.id);
}
