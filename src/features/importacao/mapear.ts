import { newId } from "@/features/steps/shared/primitives";
import type { Step } from "@/features/steps/schema";
import { convertToBlocks } from "@/features/steps/blocks/convert";
import { QuizDocument, SCHEMA_VERSION } from "@/features/quiz/document/schema";
import type { Captura, Tela } from "./captura";
import { linearizar, type Posicao } from "./linearizar";
import { montarTema } from "./tema";
import { cortar, etapaDaTela, limpar, midiasDaTela, type Contexto, type MidiaAnzol } from "./etapas";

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
// midias: imagens já enviadas ao Cloudinary, pela URL da captura. Sem elas o rascunho sai sem imagem,
// só com a marcação [IMG] dizendo qual imagem falta.
// ramos: "marcar" (padrão) esconde as telas que só aparecem em parte dos caminhos e as marca; "ignorar" encaixa todas na ordem, sem marca.
export type OpcoesMapeamento = { midias?: Map<string, MidiaAnzol>; ramos?: "marcar" | "ignorar" };

type StepBruto = Record<string, unknown> & { id: string; type: Step["type"]; title?: string };
type StepMontado = StepBruto & { name: string; hidden: boolean };
const TIPOS_COM_MIDIA = new Set<Step["type"]>(["info", "question", "loading"]);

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

const normalizar = (texto: string) =>
  limpar(texto.replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, ""))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

// Resultados que só aparecem num ramo viram variantes de um único resultado: a opção que leva ao ramo
// ganha uma tag, e a variante aparece para quem escolheu essa opção. Assim o resultado deixa de ser
// "sem equivalente" e não precisa ficar oculto.
function juntarResultados(steps: StepMontado[], relatorio: ItemRelatorio[], ramos: Map<string, string | null>, avisos: string[]) {
  const resultados = steps.filter((s) => s.type === "result");
  const deRamo = resultados.filter((s) => ramos.get(s.id));
  if (deRamo.length < 2 && !(deRamo.length === 1 && resultados.length > 1)) return steps;

  const base = resultados.find((s) => !ramos.get(s.id)) ?? deRamo[0];
  const variantes = deRamo.filter((s) => s !== base).slice(0, 10);
  const opcoesPorRotulo = new Map<string, Record<string, unknown> & { tags: string[] }>();
  for (const s of steps) {
    if (s.type !== "question") continue;
    for (const o of s.options as (Record<string, unknown> & { label: string; tags: string[] })[]) {
      opcoesPorRotulo.set(normalizar(o.label), o);
    }
  }

  const fundidas = new Set<string>();
  base.variants = variantes.flatMap((v) => {
    const rotulo = ramos.get(v.id)!;
    const opcao = opcoesPorRotulo.get(normalizar(rotulo));
    if (!opcao) {
      avisos.push(`Resultado do ramo "${rotulo}" ficou separado: nenhuma opção tem esse texto`);
      return [];
    }
    const tag = slug(rotulo).slice(0, 40) || "ramo";
    if (!opcao.tags.includes(tag) && opcao.tags.length < 5) opcao.tags.push(tag);
    fundidas.add(v.id);
    return [{ id: newId(), when: { type: "tag", tag, minCount: 1 }, ...(v.fallback as Record<string, unknown>) }];
  });
  if (!fundidas.size) return steps;

  // Se a base também era de um ramo, ela vira o resultado de quem não caiu em nenhuma variante.
  base.hidden = false;
  base.name = base.name.replace(/\s*\[SEM EQUIVALENTE: ramo de "[^"]*"\]/, "") || "Resultado";
  const itemBase = relatorio.find((r) => r.stepId === base.id)!;
  itemBase.marcacoes = itemBase.marcacoes.filter((m) => !m.startsWith("[SEM EQUIVALENTE: ramo"));
  itemBase.situacao = itemBase.marcacoes.some((m) => m.startsWith("[SEM EQUIVALENTE")) ? "sem_suporte" : itemBase.marcacoes.length ? "adaptada" : "igual";
  itemBase.motivo = `Resultado com ${fundidas.size} variante(s) por tag`;
  for (let i = relatorio.length - 1; i >= 0; i--) if (fundidas.has(relatorio[i].stepId)) relatorio.splice(i, 1);
  return steps.filter((s) => !fundidas.has(s.id));
}

/**
 * Telas da captura em etapas dos tipos de sempre (Pergunta, Informação…). As regras tela → etapa e
 * `juntarResultados` dependem desses tipos. Quem cria quiz usa `mapearCaptura`, que converte em blocos no fim.
 */
export function mapearTelas(captura: Captura, opcoes: OpcoesMapeamento = {}): Mapeamento {
  if (!captura.telas.length) throw new Error("Captura sem telas: nada para mapear");
  const avisos = [...captura.avisos];
  const { ordem, avisos: avisosOrdem } = linearizar(captura);
  avisos.push(...avisosOrdem);

  const saidas = new Map<string, Captura["grafo"]["arestas"]>();
  for (const a of captura.grafo.arestas) saidas.set(a.de, [...(saidas.get(a.de) ?? []), a]);
  const checkouts = new Set(captura.grafo.nos.filter((n) => n.tipo === "checkout").map((n) => n.id));
  const ctx: Contexto = { captura, saidas, checkouts, midias: opcoes.midias ?? new Map(), avisos };
  const ramos = new Map<string, string | null>();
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
    const step = { id: newId(), ...resultado.step } as StepBruto;
    const [midia] = midiasDaTela(tela, ctx);
    if (midia && TIPOS_COM_MIDIA.has(step.type) && !step.media) step.media = midia;
    if (midia && step.type === "result") (step.fallback as Record<string, unknown>).media = midia;
    const marcas = [...marcacoesDeMidia(tela, ctx, indice), ...resultado.marcas];
    const motivos = [resultado.motivo];
    const ramo = opcoes.ramos === "ignorar" ? null : pos.ramo;
    if (ramo !== null) {
      marcas.push(`[SEM EQUIVALENTE: ramo de "${cortar(ramo || "outra resposta", 30)}"]`);
      motivos.push("Só aparece em parte dos caminhos");
    }
    ramos.set(step.id, ramo);
    const completa: StepMontado = { ...step, name: montarNome(limpar(tela.titulo) || step.title || titulo, marcas), hidden: ramo !== null };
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

  const finais = juntarResultados(steps, relatorio, ramos, avisos);
  const documento = QuizDocument.parse({ schemaVersion: SCHEMA_VERSION, theme: montarTema(captura, avisos), steps: finais });
  return { documento, relatorio, avisos };
}

/**
 * Captura em etapas de blocos: tudo nasce em blocos. A conversão vem no fim, depois de juntar os resultados.
 * O relatório guarda o tipo original em `tipo`; o stepId e os ids das opções continuam os mesmos.
 */
export function mapearCaptura(captura: Captura, opcoes: OpcoesMapeamento = {}): Mapeamento {
  const mapa = mapearTelas(captura, opcoes);
  const documento = QuizDocument.parse({ ...mapa.documento, steps: mapa.documento.steps.map((s) => convertToBlocks(s)?.step ?? s) });
  return { ...mapa, documento };
}
