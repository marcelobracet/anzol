import { randomUUID } from "node:crypto";
import type { HistoricoRepository, PropostaRepository } from "./repository";
import type { HistoricoEntrada, HistoricoResumo, Proposta, PropostaResumo } from "./types";

// Testes e `next dev` sem Supabase. Mesmo contrato da versão Supabase.
const copy = <T>(value: T): T => structuredClone(value);

export function createInMemoryPropostaRepository(now: () => string = () => new Date().toISOString()): PropostaRepository {
  let rows: Proposta[] = [];
  return {
    async criar(nova) {
      const row: Proposta = { ...copy(nova), id: randomUUID(), status: "aberta", criadoEm: now(), decididoEm: null, decididoPor: null };
      rows = [...rows, row];
      return copy(row);
    },
    async buscar(id) {
      const row = rows.find((r) => r.id === id);
      return row ? copy(row) : null;
    },
    async listar(quizId, status) {
      return [...rows]
        .reverse()
        .filter((r) => r.quizId === quizId && (!status || r.status === status))
        .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
        .map((r): PropostaResumo => copy({ id: r.id, quizId: r.quizId, revisaoBase: r.revisaoBase, autor: r.autor, origem: r.origem, status: r.status, resumo: r.resumo, itens: r.itens, criadoEm: r.criadoEm, decididoEm: r.decididoEm, decididoPor: r.decididoPor }));
    },
    async atualizar(id, patch) {
      const current = rows.find((r) => r.id === id);
      if (!current) return null;
      const updated: Proposta = { ...current, ...copy(patch) };
      rows = rows.map((r) => (r.id === id ? updated : r));
      return copy(updated);
    },
  };
}

export function createInMemoryHistoricoRepository(): HistoricoRepository & { entries: HistoricoEntrada[] } {
  const entries: HistoricoEntrada[] = [];
  return {
    entries,
    async ultimo(quizId) {
      const last = [...entries].reverse().find((e) => e.quizId === quizId);
      return last ? copy(last) : null;
    },
    async inserir(entrada, agora) {
      const row: HistoricoEntrada = { ...copy(entrada), id: randomUUID(), criadoEm: agora, atualizadoEm: agora };
      entries.push(row);
      return copy(row);
    },
    async atualizar(id, patch) {
      const row = entries.find((e) => e.id === id);
      if (row) Object.assign(row, copy(patch));
    },
    async buscar(id) {
      const row = entries.find((e) => e.id === id);
      return row ? copy(row) : null;
    },
    async listar(quizId, limite) {
      return entries
        .filter((e) => e.quizId === quizId)
        .reverse()
        .slice(0, limite)
        .map((e): HistoricoResumo => ({ id: e.id, quizId: e.quizId, revisaoAntes: e.revisaoAntes, revisaoDepois: e.revisaoDepois, autor: e.autor, origem: e.origem, resumo: e.resumo, propostaId: e.propostaId, desfazId: e.desfazId, criadoEm: e.criadoEm, atualizadoEm: e.atualizadoEm }));
    },
  };
}
