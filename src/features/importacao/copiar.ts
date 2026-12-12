import type { PropostaService } from "@/features/propostas/service";
import { QuizDocument } from "@/features/quiz/document/schema";
import type { QuizRecord, Result } from "@/features/quiz/types";
import { Captura } from "./captura";
import type { CapturaRepository } from "./capturas";
import { mapearCaptura, type ItemRelatorio } from "./mapear";
import type { ResultadoEnvio } from "./subir-midias";
import { traduzirSePreciso, tradutorNulo, type Tradutor } from "./traduzir";

// Copia etapas escolhidas de uma captura para um quiz que já existe. Usa o mesmo mapeamento do criar_quiz e
// sempre abre uma PROPOSTA (origem "importacao"): o rascunho só muda quando uma pessoa aceita no Studio.
// Só etapas entram; tema, ofertas, settings e tracking do quiz ficam como estão.

export type ModoCopia = "encaixar" | "ramificar";

const CAPTURAS_PRONTAS = ["pronta", "parou_no_limite"];
const MAX_ETAPAS = 60;

/** `naoEncontrada` deixa quem chama escolher o erro certo (o MCP separa "não existe" de "não serve"). */
export type FalhaCaptura = { success: false; error: string; naoEncontrada?: true };

/** Lê e valida a captura. Erro claro quando ela não existe, não terminou ou veio de um worker antigo. */
export async function lerCaptura(repo: CapturaRepository, id: string): Promise<{ success: true; data: { dados: Captura; quizAnterior: string | null } } | FalhaCaptura> {
  const linha = await repo.buscar(id);
  if (!linha) return { success: false, error: "Captura não encontrada", naoEncontrada: true };
  if (!CAPTURAS_PRONTAS.includes(linha.status)) return { success: false, error: `A captura ainda não terminou (status: ${linha.status})` };
  if (linha.resultado == null) return { success: false, error: "A captura não tem o resultado completo no banco (worker antigo). Capture o funil de novo." };
  const lida = Captura.safeParse(linha.resultado);
  if (!lida.success) return { success: false, error: "A captura está num formato que esta versão do Anzol não lê" };
  return { success: true, data: { dados: lida.data, quizAnterior: linha.quizId } };
}

/**
 * Captura só com as telas escolhidas, na ordem em que foram descobertas. Uma tela de fora do recorte some,
 * mas o caminho que passava por ela continua: A → (B fora) → C vira A → C, com o rótulo da primeira aresta.
 */
export function recortarCaptura(captura: Captura, telaIds: readonly string[]): Result<Captura> {
  const conhecidas = new Set(captura.telas.map((t) => t.id));
  const faltando = telaIds.filter((id) => !conhecidas.has(id));
  if (faltando.length) return { success: false, error: `Tela(s) que não existem na captura: ${faltando.slice(0, 5).join(", ")}` };
  const escolhidas = new Set(telaIds);
  const telas = captura.telas.filter((t) => escolhidas.has(t.id));
  if (!telas.length) return { success: false, error: "Escolha ao menos uma tela" };

  const checkouts = new Set(captura.grafo.nos.filter((n) => n.tipo === "checkout").map((n) => n.id));
  const fica = (id: string) => escolhidas.has(id) || checkouts.has(id);
  const saidas = new Map<string, Captura["grafo"]["arestas"]>();
  for (const a of captura.grafo.arestas) saidas.set(a.de, [...(saidas.get(a.de) ?? []), a]);

  const vistas = new Set<string>();
  const arestas: Captura["grafo"]["arestas"] = [];
  for (const tela of telas) {
    for (const a of saidas.get(tela.id) ?? []) {
      const visitadas = new Set<string>();
      const fila = [a.para];
      while (fila.length) {
        const id = fila.shift()!;
        if (visitadas.has(id)) continue;
        visitadas.add(id);
        if (fica(id)) {
          const chave = `${tela.id}>${id}>${a.rotulo}`;
          if (id !== tela.id && !vistas.has(chave)) {
            vistas.add(chave);
            arestas.push({ ...a, para: id });
          }
        } else {
          for (const proxima of saidas.get(id) ?? []) fila.push(proxima.para);
        }
      }
    }
  }

  const comEntrada = new Set(arestas.map((a) => a.para));
  const inicio = telas.find((t) => !comEntrada.has(t.id))?.id ?? telas[0].id;
  const usadas = new Set(telas.map((t) => t.id));
  const midias = captura.midias.filter((m) => m.telas.some((t) => usadas.has(t)) || telas.some((t) => t.midias.includes(m.url)));
  return {
    success: true,
    data: {
      ...captura,
      telas,
      grafo: { inicio, nos: captura.grafo.nos.filter((n) => fica(n.id)), arestas },
      midias,
      // O tema do quiz não muda: cores e fontes da captura ficam de fora para não gerar avisos de tema.
      cores: [],
      fontes: [],
      avisos: [],
    },
  };
}

export type CopiarDeps = {
  capturas: CapturaRepository;
  quizzes: { findById(id: string): Promise<QuizRecord | null> };
  propostas: Pick<PropostaService, "criar">;
  subirMidias(captura: Captura, capturaId: string): Promise<ResultadoEnvio>;
  tradutor?: Tradutor;
};

export type CopiarInput = {
  capturaId: string;
  quizId: string;
  telas: readonly string[];
  /** Id da etapa depois da qual as novas entram; null = no fim. */
  aposEtapa: string | null;
  modo: ModoCopia;
  /** Sem idioma, o texto fica como veio. */
  idioma?: string;
  autor: string;
};

export type CopiarResultado = { propostaId: string; revisaoBase: number; etapas: number; itens: number; avisos: string[]; relatorio: ItemRelatorio[] };
/** `codigo` separa o que é "não existe" do resto, para o MCP devolver o código certo. */
export type FalhaCopia = { success: false; error: string; codigo?: "captura" | "quiz" | "etapa" };

export async function copiarEtapas(deps: CopiarDeps, input: CopiarInput): Promise<{ success: true; data: CopiarResultado } | FalhaCopia> {
  const quiz = await deps.quizzes.findById(input.quizId);
  if (!quiz || quiz.status === "archived") return { success: false, error: "Quiz não encontrado", codigo: "quiz" };
  const antes = quiz.draftDocument;
  let posicao = antes.steps.length;
  if (input.aposEtapa !== null) {
    const i = antes.steps.findIndex((s) => s.id === input.aposEtapa);
    if (i < 0) return { success: false, error: "A etapa escolhida não existe no quiz", codigo: "etapa" };
    posicao = i + 1;
  }

  const lida = await lerCaptura(deps.capturas, input.capturaId);
  if (!lida.success) return { success: false, error: lida.error, codigo: lida.naoEncontrada ? "captura" : undefined };
  const recorte = recortarCaptura(lida.data.dados, input.telas);
  if (!recorte.success) return recorte;

  const traduzida = await traduzirSePreciso(recorte.data, input.idioma, deps.tradutor ?? tradutorNulo);
  const envio = await deps.subirMidias(traduzida.captura, input.capturaId);
  let mapa: ReturnType<typeof mapearCaptura>;
  try {
    mapa = mapearCaptura(traduzida.captura, { midias: envio.midias, ramos: input.modo === "encaixar" ? "ignorar" : "marcar" });
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
  const novas = mapa.documento.steps;
  if (antes.steps.length + novas.length > MAX_ETAPAS) {
    return { success: false, error: `O quiz teria ${antes.steps.length + novas.length} etapas; o limite é ${MAX_ETAPAS}` };
  }

  const depois = QuizDocument.safeParse({ ...antes, steps: [...antes.steps.slice(0, posicao), ...novas, ...antes.steps.slice(posicao)] });
  if (!depois.success) return { success: false, error: `As etapas copiadas não passam no schema: ${depois.error.issues[0]?.message ?? "inválido"}` };

  const proposta = await deps.propostas.criar({
    quizId: quiz.id,
    revisaoBase: quiz.draftRevision,
    autor: input.autor,
    origem: "importacao",
    resumo: `Copiar ${novas.length} etapa(s) de ${lida.data.dados.origem}`.slice(0, 200),
    antes,
    depois: depois.data,
  });
  if (!proposta.success) return { success: false, error: proposta.error };
  return {
    success: true,
    data: {
      propostaId: proposta.data.id,
      revisaoBase: quiz.draftRevision,
      etapas: novas.length,
      itens: proposta.data.itens.length,
      avisos: [...traduzida.avisos, ...envio.avisos, ...mapa.avisos],
      relatorio: mapa.relatorio,
    },
  };
}
