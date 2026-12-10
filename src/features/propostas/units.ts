import type { Offer, QuizDocument } from "@/features/quiz/document/schema";
import type { Step } from "@/features/steps/schema";
import type { PropostaItem } from "./types";

/** Comparação estrutural, sem depender da ordem das chaves (e sem ligar para chave `undefined`). */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const ka = Object.keys(ra).filter((k) => ra[k] !== undefined);
  const kb = Object.keys(rb).filter((k) => rb[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => deepEqual(ra[k], rb[k]));
}

const clone = <T>(value: T): T => structuredClone(value);

function stepLabel(step: Step): string {
  const title = (step as { title?: unknown }).title;
  return typeof title === "string" && title.trim() ? title : step.name;
}

function changedFields(a: object, b: object): string[] {
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(ra), ...Object.keys(rb)]);
  return [...keys].filter((k) => !deepEqual(ra[k], rb[k])).sort();
}

/** Ordem relativa das etapas de `from` que também existem em `other`. */
function commonOrder(from: QuizDocument, other: QuizDocument): string[] {
  const ids = new Set(other.steps.map((s) => s.id));
  return from.steps.filter((s) => ids.has(s.id)).map((s) => s.id);
}

const offerLabel = (o: Offer) => `Oferta ${o.productId ?? o.id}`;

/**
 * Diferença entre dois documentos como itens de proposta (todos pendentes). Compara por id, nunca por posição.
 * `tracking` não entra: o MCP não o altera.
 */
export function diffItens(antes: QuizDocument, depois: QuizDocument): PropostaItem[] {
  const itens: PropostaItem[] = [];
  const stepsBefore = new Map(antes.steps.map((s) => [s.id, s]));
  const stepsAfter = new Map(depois.steps.map((s) => [s.id, s]));

  depois.steps.forEach((step, index) => {
    const old = stepsBefore.get(step.id);
    const base = { id: `etapa:${step.id}`, tipo: "etapa" as const, alvo: step.id, rotulo: stepLabel(step), status: "pendente" as const };
    if (!old) {
      itens.push({ ...base, acao: "adicionar", antes: null, depois: clone(step), apos: index === 0 ? null : depois.steps[index - 1].id });
    } else if (!deepEqual(old, step)) {
      itens.push({ ...base, acao: "editar", antes: clone(old), depois: clone(step), campos: changedFields(old, step) });
    }
  });
  for (const step of antes.steps) {
    if (!stepsAfter.has(step.id)) {
      itens.push({ id: `etapa:${step.id}`, tipo: "etapa", alvo: step.id, acao: "remover", rotulo: stepLabel(step), antes: clone(step), depois: null, status: "pendente" });
    }
  }

  const orderBefore = commonOrder(antes, depois);
  const orderAfter = commonOrder(depois, antes);
  if (!deepEqual(orderBefore, orderAfter)) {
    itens.push({ id: "ordem:etapas", tipo: "ordem", alvo: "etapas", acao: "editar", rotulo: "Ordem das etapas", antes: orderBefore, depois: orderAfter, status: "pendente" });
  }

  if (!deepEqual(antes.theme, depois.theme)) {
    itens.push({ id: "tema", tipo: "tema", alvo: "tema", acao: "editar", rotulo: "Tema", antes: clone(antes.theme), depois: clone(depois.theme), campos: changedFields(antes.theme, depois.theme), status: "pendente" });
  }
  if (!deepEqual(antes.settings, depois.settings)) {
    itens.push({ id: "navegacao", tipo: "navegacao", alvo: "navegacao", acao: "editar", rotulo: "Navegação", antes: clone(antes.settings), depois: clone(depois.settings), campos: changedFields(antes.settings, depois.settings), status: "pendente" });
  }

  const offersBefore = new Map(antes.offers.map((o) => [o.id, o]));
  const offersAfter = new Map(depois.offers.map((o) => [o.id, o]));
  for (const offer of depois.offers) {
    const old = offersBefore.get(offer.id);
    const base = { id: `oferta:${offer.id}`, tipo: "oferta" as const, alvo: offer.id, rotulo: offerLabel(offer), status: "pendente" as const };
    if (!old) itens.push({ ...base, acao: "adicionar", antes: null, depois: clone(offer) });
    else if (!deepEqual(old, offer)) itens.push({ ...base, acao: "editar", antes: clone(old), depois: clone(offer), campos: changedFields(old, offer) });
  }
  for (const offer of antes.offers) {
    if (!offersAfter.has(offer.id)) {
      itens.push({ id: `oferta:${offer.id}`, tipo: "oferta", alvo: offer.id, acao: "remover", rotulo: offerLabel(offer), antes: clone(offer), depois: null, status: "pendente" });
    }
  }
  return itens;
}

/** Estado atual, no documento, da unidade que o item descreve (null = não existe). */
function currentState(doc: QuizDocument, item: PropostaItem): unknown {
  switch (item.tipo) {
    case "etapa":
      return doc.steps.find((s) => s.id === item.alvo) ?? null;
    case "oferta":
      return doc.offers.find((o) => o.id === item.alvo) ?? null;
    case "tema":
      return doc.theme;
    case "navegacao":
      return doc.settings;
    case "ordem":
      return null; // tratado à parte
  }
}

/**
 * Motivo pelo qual o item não se aplica mais ao rascunho `atual`, ou null. É conflito quando a unidade mudou no
 * Studio depois da proposta (contrato: sem merge de campo).
 */
export function conflitoDoItem(atual: QuizDocument, item: PropostaItem): string | null {
  if (item.tipo === "ordem") {
    const ids = new Set(item.antes as string[]);
    const noAtual = atual.steps.filter((s) => ids.has(s.id)).map((s) => s.id);
    return deepEqual(noAtual, item.antes) ? null : "A ordem das etapas mudou no Studio depois da proposta";
  }
  const now = currentState(atual, item);
  if (item.acao === "adicionar") return now === null ? null : "Já existe uma unidade com esse id no rascunho";
  if (now === null) return "Foi removida no Studio depois da proposta";
  return deepEqual(now, item.antes) ? null : "Mudou no Studio depois da proposta";
}

/**
 * Aplica os itens aceitos sobre `atual` (que pode ser mais novo que a base). O chamador já separou os que
 * conflitam. O resultado ainda precisa passar por `parseDocument`.
 */
export function aplicarItens(atual: QuizDocument, proposto: QuizDocument, aceitos: PropostaItem[]): QuizDocument {
  const doc = clone(atual);
  let steps = [...doc.steps];
  for (const item of aceitos.filter((i) => i.tipo === "etapa")) {
    if (item.acao === "remover") {
      steps = steps.filter((s) => s.id !== item.alvo);
    } else if (item.acao === "editar") {
      steps = steps.map((s) => (s.id === item.alvo ? clone(item.depois as Step) : s));
    } else {
      steps.splice(positionAfter(steps, proposto, item.alvo), 0, clone(item.depois as Step));
    }
  }

  const ordem = aceitos.find((i) => i.tipo === "ordem");
  doc.steps = ordem ? reorder(steps, ordem.depois as string[]) : steps;

  for (const item of aceitos) {
    if (item.tipo === "tema") doc.theme = clone(item.depois as QuizDocument["theme"]);
    if (item.tipo === "navegacao") doc.settings = clone(item.depois as QuizDocument["settings"]);
    if (item.tipo === "oferta") {
      if (item.acao === "remover") doc.offers = doc.offers.filter((o) => o.id !== item.alvo);
      else if (item.acao === "editar") doc.offers = doc.offers.map((o) => (o.id === item.alvo ? clone(item.depois as Offer) : o));
      else doc.offers = [...doc.offers, clone(item.depois as Offer)];
    }
  }
  return doc;
}

/** Índice para inserir a etapa nova: logo depois da vizinha que ela tinha na proposta (a primeira que ainda existir). */
function positionAfter(steps: Step[], proposto: QuizDocument, stepId: string): number {
  const at = proposto.steps.findIndex((s) => s.id === stepId);
  for (let i = at - 1; i >= 0; i--) {
    const found = steps.findIndex((s) => s.id === proposto.steps[i].id);
    if (found !== -1) return found + 1;
  }
  return 0;
}

/** Põe as etapas listadas na ordem pedida, nas mesmas posições que ocupavam (as outras ficam onde estão). */
function reorder(steps: Step[], order: string[]): Step[] {
  const wanted = new Map(order.map((id, i) => [id, i]));
  const slots = steps.map((s, i) => (wanted.has(s.id) ? i : -1)).filter((i) => i !== -1);
  const sorted = steps.filter((s) => wanted.has(s.id)).sort((a, b) => wanted.get(a.id)! - wanted.get(b.id)!);
  const result = [...steps];
  slots.forEach((slot, i) => {
    result[slot] = sorted[i];
  });
  return result;
}

/** Frase curta para o histórico: "2 etapas editadas, tema". */
export function resumoDaMudanca(antes: QuizDocument, depois: QuizDocument): string {
  const itens = diffItens(antes, depois);
  if (itens.length === 0) return "Sem mudança";
  const steps = (acao: string) => itens.filter((i) => i.tipo === "etapa" && i.acao === acao).length;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const parts: string[] = [];
  if (steps("adicionar")) parts.push(plural(steps("adicionar"), "etapa adicionada", "etapas adicionadas"));
  if (steps("editar")) parts.push(plural(steps("editar"), "etapa editada", "etapas editadas"));
  if (steps("remover")) parts.push(plural(steps("remover"), "etapa removida", "etapas removidas"));
  if (itens.some((i) => i.tipo === "ordem")) parts.push("ordem");
  if (itens.some((i) => i.tipo === "tema")) parts.push("tema");
  if (itens.some((i) => i.tipo === "navegacao")) parts.push("navegação");
  const offers = itens.filter((i) => i.tipo === "oferta").length;
  if (offers) parts.push(plural(offers, "oferta", "ofertas"));
  return parts.join(", ");
}
