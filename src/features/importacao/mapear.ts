import { newId } from "@/features/steps/shared/primitives";
import type { Step } from "@/features/steps/schema";
import { QuizDocument, SCHEMA_VERSION } from "@/features/quiz/document/schema";
import type { Captura, Tela } from "./captura";
import { linearizar, type Posicao } from "./linearizar";
import { montarTema } from "./tema";
import { cortar, etapaDaTela, limpar, type Contexto } from "./etapas";

// Captura (grafo de telas) → rascunho de QuizDocument (lista de etapas).
// Tudo que não tem equivalente exato vai marcado no nome da etapa ([IMG], [TROCAR], [SEM EQUIVALENTE]),
// e a regra playbook-marker do publish-rules impede publicar enquanto alguma marcação existir.

export type Situacao = "igual" | "adaptada" | "sem_suporte";
export type ItemRelatorio = {
  stepId: string;
  telaId: string;
  tipo: Step["type"];
  situacao: Situacao;
  motivo: string;
  marcacoes: string[];
};
export type Mapeamento = { documento: QuizDocument; relatorio: ItemRelatorio[]; avisos: string[] };

const MAX_ETAPAS = 60;
const MAX_NOME = 80;

const slug = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24) || "imagem";

function marcacoesDeMidia(tela: Tela, ctx: Contexto, indice: number): string[] {
  const marcas: string[] = [];
  const midias = ctx.captura.midias.filter((m) => tela.midias.includes(m.url) || m.telas.includes(tela.id));
  const imagem = midias.find((m) => m.tipo === "imagem" || m.tipo === "gif");
  if (imagem) {
    const nome = imagem.arquivo?.replace(/\.[a-z0-9]+$/i, "") ?? tela.titulo;
    marcas.push(`[IMG: ${String(indice + 1).padStart(2, "0")}-${slug(nome)}]`);
  }
  if (midias.some((m) => m.tipo === "lottie")) marcas.push("[SEM EQUIVALENTE: lottie]");
  if (midias.some((m) => m.tipo === "video")) marcas.push("[SEM EQUIVALENTE: vídeo]");
  return marcas;
}

function montarNome(base: string, marcas: string[]): string {
  const sufixo = marcas.join(" ");
  if (!sufixo) return cortar(base, MAX_NOME);
  const espaco = MAX_NOME - sufixo.length - 1;
  // Marcações têm prioridade: são elas que travam a publicação.
  return espaco >= 4 ? `${cortar(base, espaco)} ${sufixo}` : cortar(sufixo, MAX_NOME);
}

export function mapearCaptura(captura: Captura): Mapeamento {
  if (!captura.telas.length) throw new Error("Captura sem telas: nada para mapear");
  const avisos = [...captura.avisos];
  const { ordem, avisos: avisosOrdem } = linearizar(captura);
  avisos.push(...avisosOrdem);

  const saidas = new Map<string, Captura["grafo"]["arestas"]>();
  for (const a of captura.grafo.arestas) saidas.set(a.de, [...(saidas.get(a.de) ?? []), a]);
  const ctx: Contexto = { captura, saidas, avisos };
  const telas = new Map(captura.telas.map((t) => [t.id, t]));

  let posicoes: Posicao[] = ordem;
  if (posicoes.length > MAX_ETAPAS) {
    avisos.push(`${posicoes.length} telas; o Anzol aceita ${MAX_ETAPAS} etapas, as demais ficaram de fora`);
    posicoes = posicoes.slice(0, MAX_ETAPAS);
  }

  const relatorio: ItemRelatorio[] = [];
  const steps = posicoes.flatMap((pos, indice) => {
    const tela = telas.get(pos.telaId);
    if (!tela) return [];
    const textos = tela.textos.map(limpar).filter(Boolean);
    const titulo = cortar(textos[0] ?? (limpar(tela.titulo) || `Etapa ${indice + 1}`));
    const resultado = etapaDaTela({ tela, textos, titulo, indice, ctx });
    const step = { id: newId(), ...resultado.step } as Record<string, unknown> & { id: string; type: Step["type"]; title?: string };
    const marcas = [...marcacoesDeMidia(tela, ctx, indice), ...resultado.marcas];
    const motivos = [resultado.motivo];
    if (pos.ramo !== null) {
      marcas.push(`[SEM EQUIVALENTE: ramo de "${cortar(pos.ramo || "outra resposta", 30)}"]`);
      motivos.push("Só aparece em parte dos caminhos");
    }
    const completa = { ...step, name: montarNome(limpar(tela.titulo) || step.title || titulo, marcas), hidden: pos.ramo !== null };
    relatorio.push({
      stepId: step.id,
      telaId: tela.id,
      tipo: step.type,
      situacao: marcas.some((m) => m.startsWith("[SEM EQUIVALENTE")) ? "sem_suporte" : marcas.length ? "adaptada" : "igual",
      motivo: motivos.join("; "),
      marcacoes: marcas,
    });
    return [completa];
  });

  const documento = QuizDocument.parse({ schemaVersion: SCHEMA_VERSION, theme: montarTema(captura, avisos), steps });
  return { documento, relatorio, avisos };
}
