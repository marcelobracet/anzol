import type { SupabaseClient } from "@supabase/supabase-js";
import { Captura, type Tela } from "./captura";
import type { LimitesCaptura, PedidoCaptura } from "./link";

// A fila `capturas` vista pelo Studio: enfileirar, listar, acompanhar e cancelar. Quem captura é o worker em tools/captura.
// O que o criar_quiz e a cópia de etapas leem (o captura.json inteiro) continua em ./capturas.ts.

export const STATUS_CAPTURA = ["na_fila", "capturando", "pronta", "parou_no_limite", "falhou", "cancelada"] as const;
export type StatusCaptura = (typeof STATUS_CAPTURA)[number];
export const EM_ANDAMENTO: readonly StatusCaptura[] = ["na_fila", "capturando"];

export type CapturaLinha = {
  id: string;
  url: string;
  idioma: string | null;
  nomeInterno: string | null;
  limites: Partial<LimitesCaptura>;
  status: StatusCaptura;
  worker: string | null;
  tentativas: number;
  avisos: string[];
  contagens: { telas?: number; arestas?: number; midias?: number };
  erro: string | null;
  quizId: string | null;
  criadoPor: string | null;
  criadoEm: string;
  pegoEm: string | null;
  batimentoEm: string | null;
  atualizadoEm: string;
};

/** Tela que chegou enquanto a captura ainda anda (capturas_telas). */
export type TelaAoVivo = { ordem: number; tela: Tela; printUrl: string | null };

export interface FilaCapturas {
  enfileirar(pedido: PedidoCaptura, criadoPor: string): Promise<string>;
  listar(limite: number): Promise<CapturaLinha[]>;
  buscar(id: string): Promise<CapturaLinha | null>;
  telas(id: string): Promise<TelaAoVivo[]>;
  /** `false` quando a captura já tinha terminado (ou não existe): nada muda. */
  cancelar(id: string): Promise<boolean>;
}

const TelaCaptura = Captura.shape.telas.element;
function lerTela(dados: unknown, ordem: number): Tela {
  const r = TelaCaptura.safeParse(dados);
  if (r.success) return r.data;
  // Dado fora do formato (worker mais novo ou antigo): mostra o que der, sem derrubar a tela.
  const d = (dados && typeof dados === "object" ? dados : {}) as Record<string, unknown>;
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return {
    id: typeof d.id === "string" ? d.id : `tela-${ordem}`,
    url: typeof d.url === "string" ? d.url : "",
    titulo: typeof d.titulo === "string" ? d.titulo : "",
    textos: lista(d.textos), clicaveis: [], campos: [], midias: lista(d.midias), animacoes: [], cores: [], fontes: [],
    print: null,
  };
}

const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const listaTexto = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const statusValido = (v: unknown): StatusCaptura => ((STATUS_CAPTURA as readonly unknown[]).includes(v) ? (v as StatusCaptura) : "falhou");

type Linha = Record<string, unknown>;
const COLUNAS = "id, url, idioma, nome_interno, limites, status, worker, tentativas, avisos, contagens, erro, quiz_id, criado_por, criado_em, pego_em, batimento_em, atualizado_em";

function deLinha(l: Linha): CapturaLinha {
  const lim = (l.limites && typeof l.limites === "object" ? l.limites : {}) as Record<string, unknown>;
  const cont = (l.contagens && typeof l.contagens === "object" ? l.contagens : {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === "string" ? v : null);
  return {
    id: String(l.id),
    url: String(l.url),
    idioma: texto(l.idioma),
    nomeInterno: texto(l.nome_interno),
    limites: { maxTelas: numero(lim.maxTelas), maxCaminhos: numero(lim.maxCaminhos), maxArquivoMb: numero(lim.maxArquivoMb) },
    status: statusValido(l.status),
    worker: texto(l.worker),
    tentativas: numero(l.tentativas) ?? 0,
    avisos: listaTexto(l.avisos),
    contagens: { telas: numero(cont.telas), arestas: numero(cont.arestas), midias: numero(cont.midias) },
    erro: texto(l.erro),
    quizId: texto(l.quiz_id),
    criadoPor: texto(l.criado_por),
    criadoEm: String(l.criado_em),
    pegoEm: texto(l.pego_em),
    batimentoEm: texto(l.batimento_em),
    atualizadoEm: String(l.atualizado_em),
  };
}

export function createSupabaseFilaCapturas(db: SupabaseClient): FilaCapturas {
  const check = (error: { message: string } | null) => {
    if (error) throw new Error(`Supabase capturas: ${error.message}`);
  };
  return {
    async enfileirar(pedido, criadoPor) {
      const { data, error } = await db
        .from("capturas")
        .insert({ url: pedido.url, idioma: pedido.idioma, nome_interno: pedido.nomeInterno, limites: pedido.limites, criado_por: criadoPor })
        .select("id")
        .single();
      check(error);
      return String(data!.id);
    },
    async listar(limite) {
      const { data, error } = await db.from("capturas").select(COLUNAS).order("criado_em", { ascending: false }).limit(limite);
      check(error);
      return (data ?? []).map(deLinha);
    },
    async buscar(id) {
      const { data, error } = await db.from("capturas").select(COLUNAS).eq("id", id).maybeSingle();
      check(error);
      return data ? deLinha(data) : null;
    },
    async telas(id) {
      const { data, error } = await db.from("capturas_telas").select("ordem, dados, print_url").eq("captura_id", id).order("ordem");
      check(error);
      return (data ?? []).map((t) => ({ ordem: Number(t.ordem), tela: lerTela(t.dados, Number(t.ordem)), printUrl: typeof t.print_url === "string" ? t.print_url : null }));
    },
    async cancelar(id) {
      const { data, error } = await db
        .from("capturas")
        .update({ status: "cancelada", atualizado_em: new Date().toISOString() })
        .eq("id", id)
        .in("status", [...EM_ANDAMENTO])
        .select("id");
      check(error);
      return (data ?? []).length > 0;
    },
  };
}

/** Para o modo de desenvolvimento sem banco (ninguém captura de verdade) e para os testes. */
export function createInMemoryFilaCapturas(agora: () => Date = () => new Date()): FilaCapturas & { linhas: Map<string, CapturaLinha>; telasPorCaptura: Map<string, TelaAoVivo[]> } {
  const linhas = new Map<string, CapturaLinha>();
  const telasPorCaptura = new Map<string, TelaAoVivo[]>();
  let n = 0;
  return {
    linhas,
    telasPorCaptura,
    async enfileirar(pedido, criadoPor) {
      const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
      const t = agora().toISOString();
      linhas.set(id, {
        id, url: pedido.url, idioma: pedido.idioma, nomeInterno: pedido.nomeInterno, limites: { ...pedido.limites }, status: "na_fila",
        worker: null, tentativas: 0, avisos: [], contagens: {}, erro: null, quizId: null, criadoPor, criadoEm: t, pegoEm: null, batimentoEm: null, atualizadoEm: t,
      });
      return id;
    },
    async listar(limite) {
      return [...linhas.values()].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).slice(0, limite).map((l) => structuredClone(l));
    },
    async buscar(id) {
      const l = linhas.get(id);
      return l ? structuredClone(l) : null;
    },
    async telas(id) {
      return structuredClone(telasPorCaptura.get(id) ?? []);
    },
    async cancelar(id) {
      const l = linhas.get(id);
      if (!l || !EM_ANDAMENTO.includes(l.status)) return false;
      l.status = "cancelada";
      l.atualizadoEm = agora().toISOString();
      return true;
    },
  };
}
