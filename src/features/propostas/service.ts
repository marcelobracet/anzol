import { parseDocument, type QuizDocument } from "@/features/quiz/document/schema";
import type { QuizRecord, Result } from "@/features/quiz/types";
import type { HistoricoRepository, PropostaRepository } from "./repository";
import type { HistoricoEntrada, HistoricoResumo, Proposta, PropostaItem, PropostaOrigem, PropostaResumo, PropostaStatus, SaveMeta } from "./types";
import { aplicarItens, conflitoDoItem, diffItens } from "./units";

/** O pedaço do serviço do quiz que as propostas usam (o serviço inteiro, ou um falso nos testes). */
export type QuizPort = {
  findById(id: string): Promise<QuizRecord | null>;
  saveDraft(id: string, document: unknown, expectedRevision: number, meta?: SaveMeta): Promise<Result<QuizRecord>>;
};

export type PropostaServiceDeps = { quizzes: QuizPort; propostas: PropostaRepository; historico: HistoricoRepository };

export type NovaPropostaInput = {
  quizId: string;
  revisaoBase: number;
  autor: string;
  origem: PropostaOrigem;
  resumo: string;
  /** Rascunho em `revisaoBase`. */
  antes: QuizDocument;
  /** Documento depois das operações, já validado. */
  depois: QuizDocument;
};

export type Selecao = readonly string[] | "todos";
export type Decisao = { proposta: Proposta; aplicados: string[]; obsoletos: { id: string; motivo: string }[] };
export type Desfeito = { quiz: QuizRecord; aplicados: string[]; ignorados: { alvo: string; motivo: string }[] };

const fail = (error: string) => ({ success: false, error }) as const;
const ok = <T>(data: T): Result<T> => ({ success: true, data });

/** `aberta` enquanto houver item pendente; senão deriva do que foi decidido. */
export function statusDaProposta(itens: PropostaItem[]): PropostaStatus {
  if (itens.some((i) => i.status === "pendente")) return "aberta";
  const aceitos = itens.filter((i) => i.status === "aceito").length;
  if (aceitos === itens.length) return "aceita";
  if (aceitos > 0) return "parcial";
  return itens.every((i) => i.status === "obsoleto") ? "obsoleta" : "recusada";
}

/** Troca antes e depois: o item que reverte o que a entrada fez. `antesDeE` é o documento antes da entrada. */
function inverter(item: PropostaItem, antesDeE: QuizDocument): PropostaItem {
  const acao = item.acao === "adicionar" ? "remover" : item.acao === "remover" ? "adicionar" : "editar";
  const inverso: PropostaItem = { ...item, acao, antes: item.depois, depois: item.antes, status: "pendente" };
  delete inverso.apos;
  delete inverso.motivo;
  if (item.tipo === "etapa" && acao === "adicionar") {
    const at = antesDeE.steps.findIndex((s) => s.id === item.alvo);
    inverso.apos = at <= 0 ? null : antesDeE.steps[at - 1].id;
  }
  return inverso;
}

export function createPropostaService({ quizzes, propostas, historico }: PropostaServiceDeps) {
  async function decidir(
    id: string,
    selecao: Selecao,
    por: string,
    decisao: "aceitar" | "recusar",
  ): Promise<Result<Decisao>> {
    const proposta = await propostas.buscar(id);
    if (!proposta) return fail("Proposta não encontrada");
    if (proposta.status !== "aberta") return fail("Essa proposta já foi decidida");

    const ids = selecao === "todos" ? proposta.itens.filter((i) => i.status === "pendente").map((i) => i.id) : [...new Set(selecao)];
    if (ids.length === 0) return fail("Nenhum item selecionado");
    for (const itemId of ids) {
      const item = proposta.itens.find((i) => i.id === itemId);
      if (!item) return fail(`Item não encontrado: ${itemId}`);
      if (item.status !== "pendente") return fail(`O item "${item.rotulo}" já foi decidido`);
    }
    const selecionados = proposta.itens.filter((i) => ids.includes(i.id));
    const decididoEm = new Date().toISOString();

    if (decisao === "recusar") {
      const itens = proposta.itens.map((i): PropostaItem => (ids.includes(i.id) ? { ...i, status: "recusado" } : i));
      const status = statusDaProposta(itens);
      const updated = await propostas.atualizar(id, { itens, status, ...(status === "aberta" ? {} : { decididoEm, decididoPor: por }) });
      return updated ? ok({ proposta: updated, aplicados: [], obsoletos: [] }) : fail("Proposta não encontrada");
    }

    const quiz = await quizzes.findById(proposta.quizId);
    if (!quiz || quiz.status === "archived") return fail("Quiz não encontrado");

    // Revisão base mudou? Re-aplica sobre o rascunho atual: o que a pessoa mexeu no Studio é conflito (sem merge de campo).
    const motivos = new Map<string, string>();
    for (const item of selecionados) {
      const motivo = conflitoDoItem(quiz.draftDocument, item);
      if (motivo) motivos.set(item.id, motivo);
    }
    const aplicaveis = selecionados.filter((i) => !motivos.has(i.id));

    if (aplicaveis.length > 0) {
      const novo = parseDocument(aplicarItens(quiz.draftDocument, proposta.documentoProposto, aplicaveis));
      if (!novo.success) {
        const detalhe = novo.issues?.[0]?.message ?? novo.error;
        return fail(`Essa seleção deixaria o quiz inválido (${detalhe}). Marque também o que ela depende.`);
      }
      const saved = await quizzes.saveDraft(quiz.id, novo.data, quiz.draftRevision, {
        autor: por,
        origem: "proposta",
        propostaId: proposta.id,
        resumo: proposta.resumo || undefined,
      });
      if (!saved.success) return fail(saved.error);
    }

    const itens = proposta.itens.map((i): PropostaItem => {
      if (!ids.includes(i.id)) return i;
      const motivo = motivos.get(i.id);
      return motivo ? { ...i, status: "obsoleto", motivo } : { ...i, status: "aceito" };
    });
    const status = statusDaProposta(itens);
    const updated = await propostas.atualizar(id, { itens, status, ...(status === "aberta" ? {} : { decididoEm, decididoPor: por }) });
    if (!updated) return fail("Proposta não encontrada");
    return ok({ proposta: updated, aplicados: aplicaveis.map((i) => i.id), obsoletos: [...motivos].map(([itemId, motivo]) => ({ id: itemId, motivo })) });
  }

  return {
    /** Guarda as mudanças como proposta; o rascunho não muda. */
    async criar(input: NovaPropostaInput): Promise<Result<Proposta>> {
      const itens = diffItens(input.antes, input.depois);
      if (itens.length === 0) return fail("A mudança não altera nada no quiz");
      const proposta = await propostas.criar({
        quizId: input.quizId,
        revisaoBase: input.revisaoBase,
        autor: input.autor,
        origem: input.origem,
        resumo: input.resumo.slice(0, 200),
        itens,
        documentoBase: input.antes,
        documentoProposto: input.depois,
      });
      return ok(proposta);
    },

    /** Mais operações na mesma proposta (só enquanto nada foi decidido). `depois` parte de `documentoProposto`. */
    async atualizarDocumento(id: string, depois: QuizDocument, resumo?: string): Promise<Result<Proposta>> {
      const proposta = await propostas.buscar(id);
      if (!proposta) return fail("Proposta não encontrada");
      if (proposta.status !== "aberta" || proposta.itens.some((i) => i.status !== "pendente")) return fail("Essa proposta já tem itens decididos");
      const itens = diffItens(proposta.documentoBase, depois);
      if (itens.length === 0) return fail("As operações se anulam: a proposta ficaria vazia");
      const updated = await propostas.atualizar(id, { itens, documentoProposto: depois, ...(resumo ? { resumo: resumo.slice(0, 200) } : {}) });
      return updated ? ok(updated) : fail("Proposta não encontrada");
    },

    buscar(id: string): Promise<Proposta | null> {
      return propostas.buscar(id);
    },

    listar(quizId: string, status?: PropostaStatus): Promise<PropostaResumo[]> {
      return propostas.listar(quizId, status);
    },

    /** Itens pendentes que já não se aplicam ao rascunho de hoje (mudaram no Studio depois da proposta). */
    conflitos(proposta: Pick<Proposta, "itens">, rascunho: QuizDocument): Map<string, string> {
      const result = new Map<string, string>();
      for (const item of proposta.itens) {
        if (item.status !== "pendente") continue;
        const motivo = conflitoDoItem(rascunho, item);
        if (motivo) result.set(item.id, motivo);
      }
      return result;
    },

    /** Aplica os itens escolhidos (ou todos) no rascunho. Item em conflito vira `obsoleto`; o resto entra. */
    aceitar(id: string, selecao: Selecao, por: string): Promise<Result<Decisao>> {
      return decidir(id, selecao, por, "aceitar");
    },

    recusar(id: string, selecao: Selecao, por: string): Promise<Result<Decisao>> {
      return decidir(id, selecao, por, "recusar");
    },

    listarHistorico(quizId: string, limite = 20): Promise<HistoricoResumo[]> {
      return historico.listar(quizId, limite);
    },

    buscarEntrada(id: string): Promise<HistoricoEntrada | null> {
      return historico.buscar(id);
    },

    /**
     * Desfaz uma entrada do histórico gravando uma revisão nova (nada é apagado; desfazer o desfazer refaz).
     * Só reverte as unidades que a entrada mudou e que ninguém mexeu depois; as outras ficam em `ignorados`.
     */
    async desfazer(entradaId: string, por: string): Promise<Result<Desfeito>> {
      const entrada = await historico.buscar(entradaId);
      if (!entrada) return fail("Entrada do histórico não encontrada");
      const quiz = await quizzes.findById(entrada.quizId);
      if (!quiz || quiz.status === "archived") return fail("Quiz não encontrado");

      const inversos = diffItens(entrada.documentoAntes, entrada.documentoDepois).map((i) => inverter(i, entrada.documentoAntes));
      if (inversos.length === 0) return fail("Essa entrada não mudou nada");
      const ignorados: Desfeito["ignorados"] = [];
      const aplicaveis: PropostaItem[] = [];
      for (const item of inversos) {
        const motivo = conflitoDoItem(quiz.draftDocument, item);
        if (motivo) ignorados.push({ alvo: item.id, motivo });
        else aplicaveis.push(item);
      }
      if (aplicaveis.length === 0) return fail("Tudo que essa entrada mudou já foi alterado depois; não há o que desfazer");

      const novo = parseDocument(aplicarItens(quiz.draftDocument, entrada.documentoAntes, aplicaveis));
      if (!novo.success) return fail(`Desfazer deixaria o quiz inválido (${novo.issues?.[0]?.message ?? novo.error})`);
      const saved = await quizzes.saveDraft(quiz.id, novo.data, quiz.draftRevision, {
        autor: por,
        origem: "desfazer",
        desfazId: entrada.id,
        resumo: `Desfez: ${entrada.resumo || "alteração"}`.slice(0, 200),
      });
      if (!saved.success) return fail(saved.error);
      return ok({ quiz: saved.data, aplicados: aplicaveis.map((i) => i.id), ignorados });
    },
  };
}

export type PropostaService = ReturnType<typeof createPropostaService>;
