import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { parseDocument, type QuizDocument } from "@/features/quiz/document/schema";
import type { HistoricoRepository, PropostaRepository } from "./repository";
import type { HistoricoEntrada, HistoricoResumo, Proposta, PropostaItem, PropostaResumo } from "./types";

type Row = Record<string, unknown>;

function check(error: PostgrestError | null): void {
  if (error) throw new Error(`Supabase: ${error.message}`);
}

function doc(raw: unknown, what: string): QuizDocument {
  const parsed = parseDocument(raw);
  if (!parsed.success) throw new Error(`${what} inválido: ${parsed.error}`);
  return parsed.data;
}

const PROPOSTA_RESUMO_COLUMNS = "id, quiz_id, revisao_base, autor, origem, status, resumo, itens, criado_em, decidido_em, decidido_por";
const PROPOSTA_COLUMNS = `${PROPOSTA_RESUMO_COLUMNS}, documento_base, documento_proposto`;

const toPropostaResumo = (r: Row): PropostaResumo => ({
  id: String(r.id),
  quizId: String(r.quiz_id),
  revisaoBase: Number(r.revisao_base),
  autor: String(r.autor),
  origem: r.origem as Proposta["origem"],
  status: r.status as Proposta["status"],
  resumo: String(r.resumo),
  itens: r.itens as PropostaItem[],
  criadoEm: String(r.criado_em),
  decididoEm: (r.decidido_em as string | null) ?? null,
  decididoPor: (r.decidido_por as string | null) ?? null,
});
const toProposta = (r: Row): Proposta => ({
  ...toPropostaResumo(r),
  documentoBase: doc(r.documento_base, `documento_base da proposta ${String(r.id)}`),
  documentoProposto: doc(r.documento_proposto, `documento_proposto da proposta ${String(r.id)}`),
});

export function createSupabasePropostaRepository(db: SupabaseClient): PropostaRepository {
  const table = () => db.from("quiz_propostas");
  return {
    async criar(nova) {
      const { data, error } = await table()
        .insert({
          quiz_id: nova.quizId,
          revisao_base: nova.revisaoBase,
          autor: nova.autor,
          origem: nova.origem,
          resumo: nova.resumo,
          itens: nova.itens,
          documento_base: nova.documentoBase,
          documento_proposto: nova.documentoProposto,
        })
        .select(PROPOSTA_COLUMNS)
        .single();
      check(error);
      return toProposta(data as Row);
    },
    async buscar(id) {
      const { data, error } = await table().select(PROPOSTA_COLUMNS).eq("id", id).maybeSingle();
      check(error);
      return data ? toProposta(data) : null;
    },
    async listar(quizId, status) {
      let query = table().select(PROPOSTA_RESUMO_COLUMNS).eq("quiz_id", quizId);
      if (status) query = query.eq("status", status);
      const { data, error } = await query.order("criado_em", { ascending: false });
      check(error);
      return (data ?? []).map(toPropostaResumo);
    },
    async atualizar(id, patch) {
      const update: Row = {};
      if (patch.itens !== undefined) update.itens = patch.itens;
      if (patch.status !== undefined) update.status = patch.status;
      if (patch.resumo !== undefined) update.resumo = patch.resumo;
      if (patch.documentoProposto !== undefined) update.documento_proposto = patch.documentoProposto;
      if (patch.decididoEm !== undefined) update.decidido_em = patch.decididoEm;
      if (patch.decididoPor !== undefined) update.decidido_por = patch.decididoPor;
      const { data, error } = await table().update(update).eq("id", id).select(PROPOSTA_COLUMNS).maybeSingle();
      check(error);
      return data ? toProposta(data) : null;
    },
  };
}

const HISTORICO_RESUMO_COLUMNS = "id, quiz_id, revisao_antes, revisao_depois, autor, origem, resumo, proposta_id, desfaz_id, criado_em, atualizado_em";
const HISTORICO_COLUMNS = `${HISTORICO_RESUMO_COLUMNS}, documento_antes, documento_depois`;

const toHistoricoResumo = (r: Row): HistoricoResumo => ({
  id: String(r.id),
  quizId: String(r.quiz_id),
  revisaoAntes: Number(r.revisao_antes),
  revisaoDepois: Number(r.revisao_depois),
  autor: String(r.autor),
  origem: r.origem as HistoricoResumo["origem"],
  resumo: String(r.resumo),
  propostaId: (r.proposta_id as string | null) ?? null,
  desfazId: (r.desfaz_id as string | null) ?? null,
  criadoEm: String(r.criado_em),
  atualizadoEm: String(r.atualizado_em),
});
const toHistorico = (r: Row): HistoricoEntrada => ({
  ...toHistoricoResumo(r),
  documentoAntes: doc(r.documento_antes, `documento_antes da entrada ${String(r.id)}`),
  documentoDepois: doc(r.documento_depois, `documento_depois da entrada ${String(r.id)}`),
});

export function createSupabaseHistoricoRepository(db: SupabaseClient): HistoricoRepository {
  const table = () => db.from("quiz_historico");
  return {
    async ultimo(quizId) {
      const { data, error } = await table().select(HISTORICO_COLUMNS).eq("quiz_id", quizId).order("criado_em", { ascending: false }).order("revisao_depois", { ascending: false }).limit(1).maybeSingle();
      check(error);
      return data ? toHistorico(data) : null;
    },
    async inserir(entrada, agora) {
      const { data, error } = await table()
        .insert({
          quiz_id: entrada.quizId,
          revisao_antes: entrada.revisaoAntes,
          revisao_depois: entrada.revisaoDepois,
          autor: entrada.autor,
          origem: entrada.origem,
          resumo: entrada.resumo,
          documento_antes: entrada.documentoAntes,
          documento_depois: entrada.documentoDepois,
          proposta_id: entrada.propostaId,
          desfaz_id: entrada.desfazId,
          criado_em: agora,
          atualizado_em: agora,
        })
        .select(HISTORICO_COLUMNS)
        .single();
      check(error);
      return toHistorico(data as Row);
    },
    async atualizar(id, patch) {
      const { error } = await table()
        .update({ revisao_depois: patch.revisaoDepois, documento_depois: patch.documentoDepois, resumo: patch.resumo, atualizado_em: patch.atualizadoEm })
        .eq("id", id);
      check(error);
    },
    async buscar(id) {
      const { data, error } = await table().select(HISTORICO_COLUMNS).eq("id", id).maybeSingle();
      check(error);
      return data ? toHistorico(data) : null;
    },
    async listar(quizId, limite) {
      const { data, error } = await table().select(HISTORICO_RESUMO_COLUMNS).eq("quiz_id", quizId).order("criado_em", { ascending: false }).order("revisao_depois", { ascending: false }).limit(limite);
      check(error);
      return (data ?? []).map(toHistoricoResumo);
    },
  };
}
