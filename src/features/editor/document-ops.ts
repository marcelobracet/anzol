import { z } from "zod";
import type { Block, BlockType, ColumnBlock } from "@/features/steps/blocks/schema";
import type { BlockStyle } from "@/features/steps/blocks/style";
import { QuizDocument, type Theme } from "@/features/quiz/document/schema";
import type { Step, StepType } from "@/features/steps/schema";
import type { StepReview } from "@/features/steps/shared/primitives";
import { templateBlocks } from "@/features/steps/blocks/templates";
import { convertToBlocks } from "@/features/steps/blocks/convert";
import { newId } from "@/features/steps/shared/primitives";

// Tipos com renderer no runtime. Os demais entram junto com as entregas deles.
export const ADDABLE_STEP_TYPES = [
  "question",
  "info",
  "socialProof",
  "loading",
  "leadForm",
  "result",
  "blocks",
  "vsl",
  "offerTimer",
] as const satisfies StepType[];
export type AddableStepType = (typeof ADDABLE_STEP_TYPES)[number];
// Precisam de uma oferta existente para apontar.
export const OFFER_STEP_TYPES: ReadonlySet<StepType> = new Set(["vsl", "offerTimer"]);

export const STEP_TYPE_LABELS: Record<StepType, string> = {
  question: "Pergunta",
  info: "Informação",
  socialProof: "Prova social",
  loading: "Carregamento",
  leadForm: "Captura de lead",
  result: "Resultado",
  vsl: "VSL",
  offerTimer: "Oferta com prazo",
  blocks: "Blocos",
};

export function defaultStep(type: AddableStepType, offerId = ""): Step {
  // Os tipos podem nascer incompletos (ex.: sem itens); o editor mostra o que falta.
  const base = { id: newId(), hidden: false };
  switch (type) {
    case "question":
      return {
        ...base,
        type,
        name: "Pergunta",
        title: "Escreva a pergunta",
        optionStyle: "card",
        selection: { mode: "single", autoAdvance: true },
        layout: "list",
        options: ["Opção A", "Opção B"].map((label) => ({ id: newId(), label, score: 0, tags: [] })),
      };
    case "info":
      return { ...base, type, name: "Informação", title: "Escreva o título", ctaLabel: "Continuar" };
    case "loading":
      return {
        ...base,
        type,
        name: "Carregamento",
        title: "Analisando suas respostas…",
        messages: [{ text: "Calculando seu resultado", durationMs: 2000 }],
      };
    case "result":
      return {
        ...base,
        type,
        name: "Resultado",
        variants: [],
        fallback: { title: "Seu resultado" },
        ctaLabel: "Continuar",
      };
    case "blocks":
      return { ...base, type, name: "Blocos", ctaLabel: "Continuar", blocks: templateBlocks("cards") };
    case "socialProof":
      // Nasce sem depoimentos: o editor marca a lista até o primeiro upload.
      return { ...base, type, name: "Prova social", title: "Quem já fez, aprova", layout: "carousel", items: [], ctaLabel: "Continuar" };
    case "leadForm":
      return {
        ...base,
        type,
        name: "Captura de lead",
        title: "Para onde enviamos seu resultado?",
        fields: {
          name: { enabled: true, required: true, label: "Nome" },
          email: { enabled: true, required: true, label: "E-mail" },
          phone: { enabled: false, required: false, label: "WhatsApp" },
        },
        ctaLabel: "Ver meu resultado",
      };
    case "vsl":
      // Nasce sem vídeo (a página mostra um espaço reservado) e em pé, para o celular.
      return {
        ...base,
        type,
        name: "VSL",
        aspect: "9:16",
        bannerStyle: { icon: "none", animation: "pulse" },
        pauseScreen: { opacity: 55, blur: false },
        unmuteButton: { variant: "youtube", size: "lg", animation: "pulse", overlayOpacity: 30 },
        progressBar: { enabled: true, k: 3 },
        cta: { label: "Quero garantir minha vaga", showAt: 0, offerId, sticky: true, animation: "pulse" },
        toast: { enabled: false, leadSeconds: 0, windowHours: 48 },
        liveViewers: { enabled: false, base: 120, spread: 15 },
      };
    case "offerTimer":
      return {
        ...base,
        type,
        name: "Oferta com prazo",
        offerId,
        title: "Sua oferta especial termina em",
        expiredText: "A oferta especial terminou.",
        ctaLabel: "Quero aproveitar",
      };
  }
}

const indexOf = (doc: QuizDocument, id: string) => doc.steps.findIndex((s) => s.id === id);

function insertAt(doc: QuizDocument, index: number, step: Step): QuizDocument {
  return { ...doc, steps: [...doc.steps.slice(0, index), step, ...doc.steps.slice(index)] };
}

// null quando o tipo precisa de oferta e o quiz ainda não tem nenhuma.
export function addStep(doc: QuizDocument, type: AddableStepType, afterId?: string): { doc: QuizDocument; id: string } | null {
  const offerId = doc.offers[0]?.id;
  if (OFFER_STEP_TYPES.has(type) && !offerId) return null;
  const step = defaultStep(type, offerId);
  const after = afterId ? indexOf(doc, afterId) : -1;
  const index = after === -1 ? doc.steps.length : after + 1;
  return { doc: insertAt(doc, index, step), id: step.id };
}

/**
 * Tudo em blocos: converte cada etapa de tipo antigo (mesmo id e ids das opções). Pura.
 * `converted` conta as etapas que mudaram; `notes` junta os avisos de formatação de cada uma.
 */
export function convertAllToBlocks(doc: QuizDocument): { doc: QuizDocument; converted: number; notes: string[] } {
  let converted = 0;
  const notes: string[] = [];
  const steps = doc.steps.map((s) => {
    if (s.type === "blocks") return s;
    const result = convertToBlocks(s);
    if (!result) return s;
    converted += 1;
    notes.push(...result.notes.map((n) => `${s.name}: ${n}`));
    return result.step;
  });
  return { doc: converted ? { ...doc, steps } : doc, converted, notes };
}

/**
 * Menu "Nova etapa" do Studio: tudo nasce em blocos. O tipo escolhido é só o ponto de partida
 * (Pergunta vira Título + Opções, etc.). O MCP continua criando pelo tipo, como hoje.
 */
export function addBlocksStep(doc: QuizDocument, type: AddableStepType, afterId?: string): { doc: QuizDocument; id: string } | null {
  const added = addStep(doc, type, afterId);
  if (!added) return null;
  return { ...added, doc: { ...added.doc, steps: added.doc.steps.map((s) => (s.id === added.id ? (convertToBlocks(s)?.step ?? s) : s)) } };
}

// Escopo do topo (avisos, voltar, progresso): troca a lista de etapas de cada elemento.
function mapTopScopes(doc: QuizDocument, change: (ids: string[]) => string[]): QuizDocument {
  const top = doc.settings.top;
  if (!top) return doc;
  const next = top.map((t) => (t.scope && t.scope.mode !== "all" ? { ...t, scope: { ...t.scope, stepIds: change(t.scope.stepIds) } } : t));
  return { ...doc, settings: { ...doc.settings, top: next } };
}

export function removeStep(doc: QuizDocument, id: string): QuizDocument {
  if (doc.steps.length <= 1) return doc;
  return mapTopScopes({ ...doc, steps: doc.steps.filter((s) => s.id !== id) }, (ids) => ids.filter((x) => x !== id));
}

// Ids internos (opções, variantes, itens) precisam ser novos para o documento seguir íntegro.
// Bloco copiado: id novo para ele e para as listas que têm id (opções, variantes, fotos, porcentagens).
export function freshBlock<T extends Block | ColumnBlock>(b: T): T;
export function freshBlock(b: Block): Block {
  const fresh = <T extends { id: string }>(list: T[]) => list.map((item) => ({ ...item, id: newId() }));
  switch (b.type) {
    case "options":
      return { ...b, id: newId(), options: fresh(b.options) };
    case "result":
      return { ...b, id: newId(), variants: fresh(b.variants) };
    case "testimonials":
      return { ...b, id: newId(), items: fresh(b.items) };
    case "percentages":
      return { ...b, id: newId(), items: fresh(b.items) };
    case "columns":
      return { ...b, id: newId(), columns: b.columns.map((column) => column.map((inner) => freshBlock(inner) as ColumnBlock)) };
    default:
      return { ...b, id: newId() };
  }
}

function withFreshIds(step: Step): Step {
  // A cópia é uma etapa nova: começa sem marca de revisão.
  const copy = { ...structuredClone(step), id: newId(), name: `${step.name} (cópia)`, review: undefined };
  switch (copy.type) {
    case "question":
      return { ...copy, options: copy.options.map((o) => ({ ...o, id: newId() })) };
    case "result":
      return { ...copy, variants: copy.variants.map((v) => ({ ...v, id: newId() })) };
    case "socialProof":
      return { ...copy, items: copy.items.map((i) => ({ ...i, id: newId() })) };
    case "blocks":
      return {
        ...copy,
        blocks: copy.blocks.map(freshBlock),
      };
    default:
      return copy;
  }
}

export function duplicateStep(doc: QuizDocument, id: string) {
  const index = indexOf(doc, id);
  if (index === -1) return { doc, id };
  const copy = withFreshIds(doc.steps[index]);
  // A cópia entra nas mesmas listas do topo que a original.
  const withTop = mapTopScopes(insertAt(doc, index + 1, copy), (ids) => (ids.includes(id) ? [...ids, copy.id].slice(0, 60) : ids));
  return { doc: withTop, id: copy.id };
}

export function moveStep(doc: QuizDocument, fromId: string, toId: string): QuizDocument {
  const from = indexOf(doc, fromId);
  const to = indexOf(doc, toId);
  if (from === -1 || to === -1 || from === to) return doc;
  const rest = doc.steps.filter((_, i) => i !== from);
  return { ...doc, steps: [...rest.slice(0, to), doc.steps[from], ...rest.slice(to)] };
}

export function replaceStep(doc: QuizDocument, step: Step): QuizDocument {
  return { ...doc, steps: doc.steps.map((s) => (s.id === step.id ? step : s)) };
}

export function setStepReview(doc: QuizDocument, id: string, review: StepReview | undefined): QuizDocument {
  return { ...doc, steps: doc.steps.map((s) => (s.id === id ? { ...s, review } : s)) };
}

// Quantas etapas estão em cada estado (para o resumo acima da lista).
export function reviewSummary(steps: Step[]): { ok: number; attention: number; none: number } {
  return steps.reduce((n, s) => ({ ...n, [s.review?.state ?? "none"]: n[s.review?.state ?? "none"] + 1 }), { ok: 0, attention: 0, none: 0 });
}

export function toggleHidden(doc: QuizDocument, id: string): QuizDocument {
  return { ...doc, steps: doc.steps.map((s) => (s.id === id ? { ...s, hidden: !s.hidden } : s)) };
}

export function updateTheme(doc: QuizDocument, theme: Theme): QuizDocument {
  return { ...doc, theme };
}

export function updateSettings(doc: QuizDocument, settings: QuizDocument["settings"]): QuizDocument {
  return { ...doc, settings };
}

export type EditorIssue = { path: PropertyKey[]; message: string };

// Problemas de validação agrupados por step (caminho relativo ao step); o resto fica em _doc.
export function issuesByStep(doc: QuizDocument): Record<string, EditorIssue[]> {
  const result = QuizDocument.safeParse(doc);
  if (result.success) return {};
  return result.error.issues.reduce<Record<string, EditorIssue[]>>((groups, issue: z.core.$ZodIssue) => {
    const [root, index, ...rest] = issue.path;
    const stepId = root === "steps" && typeof index === "number" ? doc.steps[index]?.id : undefined;
    const key = stepId && rest.length > 0 ? stepId : "_doc";
    const path = key === "_doc" ? issue.path : rest;
    return { ...groups, [key]: [...(groups[key] ?? []), { path, message: issue.message }] };
  }, {});
}

export function errorAt(issues: EditorIssue[] | undefined, ...path: PropertyKey[]): string | undefined {
  const key = path.map(String).join(".");
  return issues?.find((issue) => issue.path.map(String).join(".") === key)?.message;
}

// Quantos blocos deste tipo existem no quiz (para avisar antes de "Usar em todos").
export function countBlocks(doc: QuizDocument, type: BlockType): number {
  return doc.steps.reduce((n, s) => n + (s.type === "blocks" ? s.blocks.filter((b) => b.type === type).length : 0), 0);
}

/**
 * "Usar em todos deste tipo": o estilo vai para `theme.blockStyles[type]` e cada bloco do tipo perde o estilo próprio.
 * A posição livre (fixa) é de cada bloco e fica.
 */
export function applyStyleToAll(doc: QuizDocument, type: BlockType, style: BlockStyle): QuizDocument {
  const { position, ...rest } = style;
  const forType: BlockStyle = position && position.mode !== "fixa" ? { ...rest, position } : rest;
  const keepPosition = (b: Block): Block => {
    const own = ("style" in b ? b.style : undefined) as BlockStyle | undefined;
    const fixed = own?.position?.mode === "fixa" ? { position: own.position } : undefined;
    const without = { ...b } as Block & { style?: unknown };
    delete without.style;
    return (fixed ? { ...without, style: fixed } : without) as Block;
  };
  return {
    ...doc,
    theme: { ...doc.theme, blockStyles: { ...doc.theme.blockStyles, [type]: forType } },
    steps: doc.steps.map((s) => (s.type === "blocks" ? { ...s, blocks: s.blocks.map((b) => (b.type === type ? keepPosition(b) : b)) } : s)),
  };
}
