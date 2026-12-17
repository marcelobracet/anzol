import type { SupabaseClient } from "@supabase/supabase-js";
import type { OfertaRepository } from "./repository";
import type { ArquivoOferta, CapturaDaOferta, LinksOferta, OfertaResumo, ProgressoOferta, StatusOferta } from "./types";

const LIMITE_LISTA = 100;

type Linha = {
  id: string; fonte_id: string; url: string; titulo: string | null; status: StatusOferta; motivo: string | null;
  progresso: ProgressoOferta | null; links: LinksOferta | null; avisos: string[] | null; total_bytes: number | string | null;
  worker: string | null; captura_id: string | null; criado_em: string; atualizado_em: string; pego_em: string | null;
};
const COLUNAS = "id, fonte_id, url, titulo, status, motivo, progresso, links, avisos, total_bytes, worker, captura_id, criado_em, atualizado_em, pego_em";

export function createSupabaseOfertaRepository(db: SupabaseClient): OfertaRepository {
  const check = (error: { message: string } | null) => {
    if (error) throw new Error(`Supabase ofertas: ${error.message}`);
  };
  const ofertas = () => db.from("ofertas");

  const resumo = (l: Linha, porPasta: Record<string, number>, capturaStatus: string | null): OfertaResumo => ({
    id: l.id, fonteId: l.fonte_id, url: l.url, titulo: l.titulo, status: l.status, motivo: l.motivo, progresso: l.progresso ?? {},
    porPasta, totalBytes: Number(l.total_bytes ?? 0), worker: l.worker, capturaStatus,
    criadoEm: l.criado_em, atualizadoEm: l.atualizado_em, pegoEm: l.pego_em,
  });

  async function contarPorPasta(ids: string[]): Promise<Map<string, Record<string, number>>> {
    const mapa = new Map<string, Record<string, number>>();
    if (!ids.length) return mapa;
    const { data, error } = await db.from("ofertas_arquivos").select("oferta_id, pasta").eq("status", "ok").in("oferta_id", ids);
    check(error);
    for (const a of data ?? []) {
      const pastas = mapa.get(a.oferta_id) ?? {};
      pastas[a.pasta] = (pastas[a.pasta] ?? 0) + 1;
      mapa.set(a.oferta_id, pastas);
    }
    return mapa;
  }

  async function capturas(ids: string[]): Promise<Map<string, { status: string; contagens: { telas?: number } | null; avisos: string[] | null; quiz_id: string | null }>> {
    const mapa = new Map<string, { status: string; contagens: { telas?: number } | null; avisos: string[] | null; quiz_id: string | null }>();
    if (!ids.length) return mapa;
    const { data, error } = await db.from("capturas").select("id, status, contagens, avisos, quiz_id").in("id", ids);
    check(error);
    for (const c of data ?? []) mapa.set(c.id, c);
    return mapa;
  }

  return {
    async listar() {
      const { data, error } = await ofertas().select(COLUNAS).order("criado_em", { ascending: false }).limit(LIMITE_LISTA);
      check(error);
      const linhas = (data ?? []) as Linha[];
      const [pastas, caps] = await Promise.all([
        contarPorPasta(linhas.map((l) => l.id)),
        capturas(linhas.flatMap((l) => (l.captura_id ? [l.captura_id] : []))),
      ]);
      return linhas.map((l) => resumo(l, pastas.get(l.id) ?? {}, l.captura_id ? (caps.get(l.captura_id)?.status ?? null) : null));
    },

    async buscar(id) {
      const { data, error } = await ofertas().select(COLUNAS).eq("id", id).maybeSingle();
      check(error);
      if (!data) return null;
      const l = data as Linha;
      const { data: arqs, error: errArqs } = await db
        .from("ofertas_arquivos")
        .select("id, pasta, nome, tipo, bytes, status, erro, chave_armazenamento")
        .eq("oferta_id", id)
        .order("pasta")
        .order("nome");
      check(errArqs);
      const arquivos: ArquivoOferta[] = (arqs ?? []).map((a) => ({
        id: a.id, pasta: a.pasta, nome: a.nome, tipo: a.tipo, bytes: Number(a.bytes ?? 0), status: a.status, erro: a.erro, chave: a.chave_armazenamento,
      }));
      const porPasta: Record<string, number> = {};
      for (const a of arquivos) if (a.status === "ok") porPasta[a.pasta] = (porPasta[a.pasta] ?? 0) + 1;
      const cap = l.captura_id ? (await capturas([l.captura_id])).get(l.captura_id) : undefined;
      const captura: CapturaDaOferta | null =
        l.captura_id && cap
          ? { id: l.captura_id, status: cap.status, telas: cap.contagens?.telas ?? null, avisos: cap.avisos ?? [], quizId: cap.quiz_id }
          : null;
      return { ...resumo(l, porPasta, cap?.status ?? null), links: l.links ?? {}, avisos: l.avisos ?? [], arquivos, captura };
    },

    async acharPorFonteId(fonteId) {
      const { data, error } = await ofertas().select(COLUNAS).eq("fonte", "swipeoffers").eq("fonte_id", fonteId).maybeSingle();
      check(error);
      return data ? resumo(data as Linha, {}, null) : null;
    },

    async acharPorId(id) {
      const { data, error } = await ofertas().select(COLUNAS).eq("id", id).maybeSingle();
      check(error);
      return data ? resumo(data as Linha, {}, null) : null;
    },

    async criar({ fonteId, url, criadoPor }) {
      const { data, error } = await ofertas().insert({ fonte: "swipeoffers", fonte_id: fonteId, url, criado_por: criadoPor }).select("id").single();
      check(error);
      return String(data!.id);
    },

    async cancelar(id) {
      const { error } = await ofertas()
        .update({ status: "cancelada", atualizado_em: new Date().toISOString() })
        .eq("id", id)
        .in("status", ["na_fila", "coletando", "parou"]);
      check(error);
    },

    async vincularCaptura(id, capturaId, anterior) {
      const q = ofertas().update({ captura_id: capturaId, atualizado_em: new Date().toISOString() }).eq("id", id);
      const { data, error } = await (anterior ? q.eq("captura_id", anterior) : q.is("captura_id", null)).select("id");
      check(error);
      return (data ?? []).length > 0;
    },

    async reiniciar(id) {
      const apagar = await db.from("ofertas_arquivos").delete().eq("oferta_id", id);
      check(apagar.error);
      const { error } = await ofertas()
        .update({
          status: "na_fila", motivo: null, progresso: {}, avisos: [], total_bytes: 0, worker: null, pego_em: null, batimento_em: null,
          tentativas: 0, atualizado_em: new Date().toISOString(),
        })
        .eq("id", id)
        .not("status", "in", "(na_fila,coletando)");
      check(error);
    },
  };
}
